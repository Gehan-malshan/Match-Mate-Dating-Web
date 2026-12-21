package application

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/gehan-malshan/matchmate/account-service/internal/auth"
	"github.com/gehan-malshan/matchmate/account-service/internal/domain"
	"github.com/gehan-malshan/matchmate/account-service/internal/safety"
	"github.com/gehan-malshan/matchmate/account-service/internal/store"
)

type fakeRepo struct {
	store.Repository
	credential         store.Credential
	registered         domain.RegisterInput
	passwordHash       string
	session            domain.Session
	account            domain.Account
	resetHash          []byte
	resetPasswordHash  string
	resetUsed          bool
	mfaCode            string
	deactivated        bool
	credentialLookupID string
}

func (f *fakeRepo) Register(_ context.Context, in domain.RegisterInput, hash string, _ domain.Event) (domain.Me, error) {
	f.registered = in
	f.passwordHash = hash
	return domain.Me{Account: domain.Account{ID: "a1", Email: in.Email, Status: domain.AccountActive, Verification: domain.VerificationPending, Roles: []string{"member"}, TokenVersion: 1}, Profile: domain.Profile{AccountID: "a1", Nickname: in.Nickname, DateOfBirth: in.DateOfBirth, Visibility: domain.VisibilityPrivate, Approval: domain.ApprovalPending, Version: 1}}, nil
}
func (f *fakeRepo) CredentialsByEmail(context.Context, string) (store.Credential, error) {
	return f.credential, nil
}
func (f *fakeRepo) CredentialsByUsername(context.Context, string) (store.Credential, error) {
	return f.credential, nil
}
func (f *fakeRepo) CredentialsByAccountID(_ context.Context, id string) (store.Credential, error) {
	f.credentialLookupID = id
	return f.credential, nil
}
func (f *fakeRepo) AccountByEmail(context.Context, string) (domain.Account, error) {
	return f.account, nil
}
func (f *fakeRepo) CreateSession(_ context.Context, s domain.Session) error {
	f.session = s
	return nil
}
func (f *fakeRepo) RotateSession(_ context.Context, _ []byte, s domain.Session, _ time.Time) (domain.Account, error) {
	f.session = s
	return f.account, nil
}
func (f *fakeRepo) AccountByID(context.Context, string) (domain.Account, error) {
	return f.account, nil
}
func (f *fakeRepo) AllowRate(context.Context, []byte, time.Time, int) (bool, error) { return true, nil }
func (f *fakeRepo) CreatePasswordReset(_ context.Context, _ string, hash []byte, _ time.Time) error {
	f.resetHash = hash
	return nil
}
func (f *fakeRepo) ConsumePasswordReset(_ context.Context, hash []byte, passwordHash string, _ time.Time) error {
	if f.resetUsed || string(hash) != string(f.resetHash) {
		return store.ErrInvalidToken
	}
	f.resetUsed = true
	f.resetPasswordHash = passwordHash
	return nil
}
func (f *fakeRepo) VerifyAdminTOTP(_ context.Context, _ string, code string, _ time.Time, _ []byte) error {
	f.mfaCode = code
	if code != "123456" {
		return store.ErrInvalidToken
	}
	return nil
}
func (f *fakeRepo) Deactivate(context.Context, string, domain.Event) error {
	f.deactivated = true
	return nil
}

func testService(t *testing.T, repo store.Repository) *Service {
	t.Helper()
	tokens, err := auth.NewManager("", "test", "issuer", "audience", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	s := New(repo, tokens, time.Minute, time.Hour, time.Hour, 18, "privacy-2026-08", true)
	s.now = func() time.Time { return time.Date(2026, 8, 28, 12, 0, 0, 0, time.UTC) }
	return s
}
func TestAdminMemberIdentityInputIsBounded(t *testing.T) {
	s := testService(t, &fakeRepo{})
	if _, err := s.AdminMemberIdentities(context.Background(), []string{"not-a-uuid"}); err == nil {
		t.Fatal("expected invalid account ID")
	}
	ids := make([]string, 51)
	if _, err := s.AdminMemberIdentities(context.Background(), ids); err == nil {
		t.Fatal("expected batch limit")
	}
}
func TestRegisterCreatesPrivatePendingProfileAndHash(t *testing.T) {
	repo := &fakeRepo{}
	s := testService(t, repo)
	result, err := s.Register(context.Background(), domain.RegisterInput{Username: " Member_One ", Password: "correct horse battery staple", Nickname: "Member", DateOfBirth: "1995-01-01", ConsentVersion: "privacy-2026-08"}, "correlation")
	if err != nil {
		t.Fatal(err)
	}
	if repo.registered.Username != "member_one" || repo.registered.Email != "" {
		t.Fatalf("username not normalized or email requested: %+v", repo.registered)
	}
	if !strings.HasPrefix(repo.passwordHash, "$argon2id$") {
		t.Fatal("password was not Argon2id hashed")
	}
	if result.Me.Profile.Visibility != domain.VisibilityPrivate || result.Me.Profile.Approval != domain.ApprovalPending {
		t.Fatal("registration exposed the profile")
	}
	if result.VerificationToken != "" {
		t.Fatal("username registration must not issue email verification token")
	}
}
func TestUsernameLoginWithoutEmailOrMFA(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	repo := &fakeRepo{credential: store.Credential{Account: domain.Account{ID: "a1", Username: "member_one", Status: domain.AccountActive, Verification: domain.VerificationNotRequired, Roles: []string{"member"}}, PasswordHash: hash, TokenVersion: 1}}
	s := testService(t, repo)
	if _, err := s.Login(context.Background(), "member_one", "wrong password"); err == nil {
		t.Fatal("accepted wrong password")
	}
	if _, err := s.Login(context.Background(), " MEMBER_ONE ", "correct horse battery staple"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Register(context.Background(), domain.RegisterInput{Username: "admin", Password: "correct horse battery staple", Nickname: "Admin", DateOfBirth: "1995-01-01", ConsentVersion: "privacy-2026-08"}, "correlation"); err == nil {
		t.Fatal("public admin registration accepted")
	}
}
func TestPrivatelyProvisionedAdminUsesPasswordWithoutTOTP(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	a := domain.Account{ID: "admin-id", Username: "admin", Status: domain.AccountActive, Verification: domain.VerificationVerified, Roles: []string{"admin"}, TokenVersion: 1}
	repo := &fakeRepo{credential: store.Credential{Account: a, PasswordHash: hash, TokenVersion: 1}}
	s := testService(t, repo)
	pair, err := s.Login(context.Background(), "admin", "correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if len(pair.Roles) != 1 || pair.Roles[0] != "admin" {
		t.Fatalf("admin role was not issued: %+v", pair.Roles)
	}
	if repo.session.MFAVerified {
		t.Fatal("password-only session must not claim MFA")
	}
}
func TestLoginRequiresVerificationThenCreatesRotatingSession(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	repo := &fakeRepo{credential: store.Credential{Account: domain.Account{ID: "a1", Status: domain.AccountActive, Verification: domain.VerificationPending, Roles: []string{"member"}}, PasswordHash: hash, TokenVersion: 1}}
	s := testService(t, repo)
	if _, err := s.Login(context.Background(), "member@example.com", "correct horse battery staple"); err == nil {
		t.Fatal("unverified account logged in")
	}
	repo.credential.Account.Verification = domain.VerificationVerified
	pair, err := s.Login(context.Background(), "member@example.com", "correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if pair.AccessToken == "" || pair.RefreshToken == "" || len(repo.session.TokenHash) == 0 {
		t.Fatal("session tokens were not created")
	}
	if string(repo.session.TokenHash) == pair.RefreshToken {
		t.Fatal("refresh token stored in plaintext")
	}
}

type safetyStub struct {
	decision safety.Decision
	err      error
}

func (s *safetyStub) Check(context.Context, string, string) (safety.Decision, error) {
	return s.decision, s.err
}
func TestSuspensionBlocksLoginAndAppealReversalRestoresIt(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	a := domain.Account{ID: "a1", Email: "member@example.test", Status: domain.AccountActive, Verification: domain.VerificationVerified, Roles: []string{"member"}, TokenVersion: 1}
	repo := &fakeRepo{account: a, credential: store.Credential{Account: a, PasswordHash: hash, TokenVersion: 1}}
	svc := testService(t, repo)
	guard := &safetyStub{decision: safety.Decision{Suspended: true}}
	svc.now = func() time.Time { return time.Now().UTC() }
	svc.SetSafety(guard)
	pair, err := svc.Login(context.Background(), a.Email, "correct horse battery staple")
	if err != nil {
		t.Fatalf("suspended member could not obtain appeal session: %v", err)
	}
	claims, err := svc.tokens.Parse(pair.AccessToken)
	if err != nil || len(claims.Roles) != 1 || claims.Roles[0] != "appeal" {
		t.Fatalf("suspended member obtained non-appeal privileges: %+v %v", claims, err)
	}
	if len(pair.Roles) != 1 || pair.Roles[0] != "appeal" {
		t.Fatalf("login response exposed wrong roles: %+v", pair.Roles)
	}
	refreshed, err := svc.Refresh(context.Background(), pair.RefreshToken)
	if err != nil || len(refreshed.Roles) != 1 || refreshed.Roles[0] != "appeal" {
		t.Fatalf("refresh did not preserve appeal restriction: %+v %v", refreshed.Roles, err)
	}
	if _, err := svc.LoginWithGoogle(context.Background(), a.Email); err == nil {
		t.Fatal("Google bypassed suspension")
	}
	guard.decision.Suspended = false
	refreshed, err = svc.Refresh(context.Background(), refreshed.RefreshToken)
	if err != nil || len(refreshed.Roles) != 1 || refreshed.Roles[0] != "member" {
		t.Fatalf("refresh did not restore member role after reversal: %+v %v", refreshed.Roles, err)
	}
	pair, err = svc.Login(context.Background(), a.Email, "correct horse battery staple")
	if err != nil {
		t.Fatalf("reversed action still blocks login: %v", err)
	}
	claims, err = svc.tokens.Parse(pair.AccessToken)
	if err != nil || len(claims.Roles) != 1 || claims.Roles[0] != "member" {
		t.Fatalf("reversal did not restore member role: %+v %v", claims, err)
	}
}

func TestLoginWithGoogleRequiresExistingVerifiedActiveAccount(t *testing.T) {
	repo := &fakeRepo{account: domain.Account{ID: "a1", Email: "member@example.test", Status: domain.AccountActive, Verification: domain.VerificationVerified, Roles: []string{"member"}, TokenVersion: 1}}
	s := testService(t, repo)
	pair, err := s.LoginWithGoogle(context.Background(), " MEMBER@EXAMPLE.TEST ")
	if err != nil || pair.AccessToken == "" || repo.session.AccountID != "a1" {
		t.Fatalf("google login pair=%+v session=%+v err=%v", pair, repo.session, err)
	}
	repo.account.Verification = domain.VerificationPending
	if _, err = s.LoginWithGoogle(context.Background(), "member@example.test"); err == nil {
		t.Fatal("unverified account logged in with Google")
	}
}

func TestRecoveryIsSingleUseAndDoesNotExposeAccountExistence(t *testing.T) {
	repo := &fakeRepo{account: domain.Account{ID: "a1", Email: "member@example.test", Status: domain.AccountActive, Verification: domain.VerificationVerified}}
	s := testService(t, repo)
	var raw string
	s.SetSecurityMailer(func(_ context.Context, email, purpose, token string) error {
		if email != "member@example.test" || purpose != "reset" {
			t.Fatal("unexpected delivery")
		}
		raw = token
		return nil
	})
	if err := s.RequestPasswordReset(context.Background(), "member@example.test"); err != nil {
		t.Fatal(err)
	}
	if raw == "" || string(repo.resetHash) == raw {
		t.Fatal("reset token was not separated from hash")
	}
	if err := s.ResetPassword(context.Background(), raw, "new secure password here"); err != nil {
		t.Fatal(err)
	}
	if err := s.ResetPassword(context.Background(), raw, "new secure password here"); err == nil {
		t.Fatal("reset replay accepted")
	}
	valid, err := auth.VerifyPassword("new secure password here", repo.resetPasswordHash)
	if err != nil || !valid {
		t.Fatal("new password not hashed")
	}
	repo.account = domain.Account{}
}

func TestAdminRequiresMFAAndGoogleCannotBypass(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	account := domain.Account{ID: "a1", Email: "admin@example.test", Status: domain.AccountActive, Verification: domain.VerificationVerified, Roles: []string{"admin"}, TokenVersion: 1}
	repo := &fakeRepo{account: account, credential: store.Credential{Account: account, PasswordHash: hash, TokenVersion: 1}}
	s := testService(t, repo)
	s.SetAdminMFAKey(make([]byte, 32))
	if _, err := s.Login(context.Background(), account.Email, "correct horse battery staple"); err == nil {
		t.Fatal("admin logged in without MFA")
	}
	if _, err := s.Login(context.Background(), account.Email, "correct horse battery staple", "123456"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.LoginWithGoogle(context.Background(), account.Email); err == nil {
		t.Fatal("Google bypassed admin MFA")
	}
}
func TestDeletionRequiresPasswordAndRejectsAdmin(t *testing.T) {
	hash, _ := auth.HashPassword("correct horse battery staple")
	repo := &fakeRepo{account: domain.Account{ID: "a1", Username: "member_one", Status: domain.AccountActive, Roles: []string{"member"}}, credential: store.Credential{PasswordHash: hash}}
	s := testService(t, repo)
	if err := s.DeleteAccount(context.Background(), "a1", "wrong", "correlation"); err == nil || repo.deactivated {
		t.Fatal("deletion accepted wrong password")
	}
	if err := s.DeleteAccount(context.Background(), "a1", "correct horse battery staple", "correlation"); err != nil || !repo.deactivated {
		t.Fatal("verified deletion failed")
	}
	if repo.credentialLookupID != "a1" {
		t.Fatal("deletion did not look up credentials by account ID")
	}
	repo.deactivated = false
	repo.account.Roles = []string{"admin"}
	if err := s.DeleteAccount(context.Background(), "a1", "correct horse battery staple", "correlation"); err == nil || repo.deactivated {
		t.Fatal("admin self-deletion accepted")
	}
}
