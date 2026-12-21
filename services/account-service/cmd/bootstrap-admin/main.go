package main

import (
	"context"
	"encoding/base32"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gehan-malshan/matchmate/account-service/internal/auth"
	"github.com/gehan-malshan/matchmate/account-service/internal/domain"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type settings struct {
	email, password, nickname, birthDate, totpSecret, operator, database string
	mfaKey                                                               []byte
}

func loadSettings() (settings, error) {
	var cfg settings
	if os.Getenv("ACCOUNT_BOOTSTRAP_ADMIN") != "true" {
		return cfg, errors.New("BOOTSTRAP_NOT_ENABLED")
	}
	var err error
	cfg.email, err = domain.NormalizeEmail(os.Getenv("BOOTSTRAP_ADMIN_EMAIL"))
	if err != nil {
		return cfg, errors.New("BOOTSTRAP_EMAIL_INVALID")
	}
	cfg.password = os.Getenv("BOOTSTRAP_ADMIN_PASSWORD")
	cfg.nickname = strings.TrimSpace(os.Getenv("BOOTSTRAP_ADMIN_NICKNAME"))
	cfg.birthDate = os.Getenv("BOOTSTRAP_ADMIN_DATE_OF_BIRTH")
	cfg.totpSecret = os.Getenv("BOOTSTRAP_ADMIN_TOTP_SECRET")
	cfg.operator = os.Getenv("BOOTSTRAP_OPERATOR_ARN")
	cfg.database = os.Getenv("DATABASE_URL")
	if len(cfg.password) < 24 || len(cfg.password) > 256 || utf8.RuneCountInString(cfg.nickname) < 2 || utf8.RuneCountInString(cfg.nickname) > 40 {
		return cfg, errors.New("BOOTSTRAP_INPUT_INVALID")
	}
	dob, err := time.Parse("2006-01-02", cfg.birthDate)
	if err != nil || dob.AddDate(18, 0, 0).After(time.Now().UTC()) {
		return cfg, errors.New("BOOTSTRAP_BIRTH_DATE_INVALID")
	}
	seed, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(cfg.totpSecret)
	if err != nil || len(seed) != 20 {
		return cfg, errors.New("BOOTSTRAP_MFA_SEED_INVALID")
	}
	cfg.mfaKey, err = auth.DecodeMFAKey(os.Getenv("ADMIN_MFA_ENCRYPTION_KEY"))
	if err != nil {
		return cfg, errors.New("BOOTSTRAP_MFA_KEY_INVALID")
	}
	if cfg.database == "" || !strings.HasPrefix(cfg.operator, "arn:aws:") || strings.HasSuffix(cfg.operator, ":root") {
		return cfg, errors.New("BOOTSTRAP_OPERATOR_INVALID")
	}
	return cfg, nil
}

func bootstrap(ctx context.Context, cfg settings) error {
	conn, err := pgx.Connect(ctx, cfg.database)
	if err != nil {
		return errors.New("BOOTSTRAP_DATABASE_UNAVAILABLE")
	}
	defer conn.Close(ctx)
	tx, err := conn.Begin(ctx)
	if err != nil {
		return errors.New("BOOTSTRAP_DATABASE_UNAVAILABLE")
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(48702001)`); err != nil {
		return errors.New("BOOTSTRAP_LOCK_FAILED")
	}
	var existingEmail, existingHash string
	var existingSeed []byte
	err = tx.QueryRow(ctx, `SELECT a.normalized_email,c.password_hash,m.secret_ciphertext FROM account a JOIN credential c USING(account_id) JOIN role_assignment ra USING(account_id) LEFT JOIN admin_totp m USING(account_id) WHERE ra.role='admin' AND ra.revoked_at IS NULL LIMIT 1 FOR UPDATE OF a`).Scan(&existingEmail, &existingHash, &existingSeed)
	if err == nil {
		matches, verifyErr := auth.VerifyPassword(cfg.password, existingHash)
		seed, seedErr := auth.DecryptMFASecret(cfg.mfaKey, existingSeed)
		if verifyErr != nil || !matches || existingEmail != cfg.email || seedErr != nil || seed != cfg.totpSecret {
			return errors.New("BOOTSTRAP_EXISTING_ADMIN_REFUSED")
		}
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return errors.New("BOOTSTRAP_LOOKUP_FAILED")
	}
	hash, err := auth.HashPassword(cfg.password)
	if err != nil {
		return errors.New("BOOTSTRAP_HASH_FAILED")
	}
	encryptedSeed, err := auth.EncryptMFASecret(cfg.mfaKey, cfg.totpSecret)
	if err != nil {
		return errors.New("BOOTSTRAP_MFA_ENCRYPTION_FAILED")
	}
	id, correlation := uuid.NewString(), uuid.NewString()
	now := time.Now().UTC()
	statements := []struct {
		query string
		args  []any
	}{
		{`INSERT INTO account(account_id,normalized_email,status,verification_state,created_at,updated_at) VALUES($1,$2,'ACTIVE','VERIFIED',$3,$3)`, []any{id, cfg.email, now}},
		{`INSERT INTO credential(account_id,password_hash,changed_at) VALUES($1,$2,$3)`, []any{id, hash, now}},
		{`INSERT INTO role_assignment(account_id,role,granted_at) VALUES($1,'admin',$2)`, []any{id, now}},
		{`INSERT INTO profile(account_id,nickname,date_of_birth,visibility,approval_state,updated_at) VALUES($1,$2,$3,'PRIVATE','PENDING',$4)`, []any{id, cfg.nickname, cfg.birthDate, now}},
		{`INSERT INTO admin_totp(account_id,secret_ciphertext,created_at) VALUES($1,$2,$3)`, []any{id, encryptedSeed, now}},
		{`INSERT INTO audit_log(audit_id,actor_id,target_id,action,reason,prior_state,new_state,correlation_id,occurred_at) VALUES($1,$2,$3,'ADMIN_BOOTSTRAPPED','Initial owner-authorized administrator; MFA confirmation required','{}','{"role":"admin","verificationMethod":"OPERATOR_BOOTSTRAP","mfaConfirmationRequired":true}',$4,$5)`, []any{uuid.NewString(), cfg.operator, id, correlation, now}},
	}
	for _, statement := range statements {
		if _, err = tx.Exec(ctx, statement.query, statement.args...); err != nil {
			return errors.New("BOOTSTRAP_WRITE_FAILED")
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return errors.New("BOOTSTRAP_COMMIT_FAILED")
	}
	return nil
}

func main() {
	cfg, err := loadSettings()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	if err = bootstrap(ctx, cfg); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println("Initial administrator is present. Complete authenticator enrollment before sign-in.")
}
