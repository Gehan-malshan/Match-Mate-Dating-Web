package main

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func validEnvironment(t *testing.T) {
	t.Helper()
	values := map[string]string{
		"ACCOUNT_BOOTSTRAP_ADMIN": "true", "BOOTSTRAP_ADMIN_EMAIL": "owner@example.test",
		"BOOTSTRAP_ADMIN_PASSWORD": strings.Repeat("fixture-password-", 3),
		"BOOTSTRAP_ADMIN_NICKNAME": "Owner", "BOOTSTRAP_ADMIN_DATE_OF_BIRTH": "1990-01-01",
		"BOOTSTRAP_ADMIN_TOTP_SECRET": strings.Repeat("A", 32),
		"BOOTSTRAP_OPERATOR_ARN":      "arn:aws:iam::123456789012:user/operator",
		"ADMIN_MFA_ENCRYPTION_KEY":    base64.StdEncoding.EncodeToString(make([]byte, 32)),
		"DATABASE_URL":                "postgres://unused.example.test/account",
	}
	for key, value := range values {
		t.Setenv(key, value)
	}
}

func TestBootstrapRequiresExplicitOperatorInputs(t *testing.T) {
	validEnvironment(t)
	if _, err := loadSettings(); err != nil {
		t.Fatal(err)
	}
	for key, value := range map[string]string{
		"ACCOUNT_BOOTSTRAP_ADMIN":       "false",
		"BOOTSTRAP_ADMIN_EMAIL":         "invalid",
		"BOOTSTRAP_ADMIN_PASSWORD":      "public-short",
		"BOOTSTRAP_ADMIN_DATE_OF_BIRTH": "2990-01-01",
		"BOOTSTRAP_ADMIN_TOTP_SECRET":   "invalid",
		"BOOTSTRAP_OPERATOR_ARN":        "arn:aws:iam::123456789012:root",
	} {
		t.Run(key, func(t *testing.T) {
			before := os.Getenv(key)
			t.Setenv(key, value)
			if _, err := loadSettings(); err == nil {
				t.Fatalf("accepted invalid %s", key)
			}
			t.Setenv(key, before)
		})
	}
}

func TestPostgresBootstrapIsAtomicIdempotentAndPrivate(t *testing.T) {
	dsn := os.Getenv("ACCOUNT_BOOTSTRAP_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set a disposable loopback PostgreSQL database")
	}
	u, err := url.Parse(dsn)
	if err != nil || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost") {
		t.Fatal("bootstrap tests require a disposable loopback database")
	}
	validEnvironment(t)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	schema := "bootstrap_" + hex.EncodeToString([]byte(uuid.NewString()))[:16]
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = conn.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer conn.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")
	if _, err = conn.Exec(ctx, "SET search_path TO "+quoted); err != nil {
		t.Fatal(err)
	}
	for _, migration := range []string{"000001_init.up.sql", "000002_security.up.sql"} {
		raw, readErr := os.ReadFile(filepath.Join("..", "..", "migrations", migration))
		if readErr != nil {
			t.Fatal(readErr)
		}
		if _, err = conn.Exec(ctx, string(raw)); err != nil {
			t.Fatal(err)
		}
	}
	query := u.Query()
	query.Set("search_path", schema)
	u.RawQuery = query.Encode()
	cfg, err := loadSettings()
	if err != nil {
		t.Fatal(err)
	}
	cfg.database = u.String()
	var wg sync.WaitGroup
	failures := make(chan error, 3)
	for i := 0; i < 3; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); failures <- bootstrap(ctx, cfg) }()
	}
	wg.Wait()
	close(failures)
	for err := range failures {
		if err != nil {
			t.Fatal(err)
		}
	}
	var accounts, audits, confirmed, visible int
	if err = conn.QueryRow(ctx, "SELECT (SELECT count(*) FROM account),(SELECT count(*) FROM audit_log),(SELECT count(*) FROM admin_totp WHERE confirmed_at IS NOT NULL),(SELECT count(*) FROM profile WHERE visibility!='PRIVATE')").Scan(&accounts, &audits, &confirmed, &visible); err != nil {
		t.Fatal(err)
	}
	if accounts != 1 || audits != 1 || confirmed != 0 || visible != 0 {
		t.Fatalf("unexpected bootstrap state %d %d %d %d", accounts, audits, confirmed, visible)
	}
	wrong := cfg
	wrong.password = strings.Repeat("different-fixture-", 3)
	if err = bootstrap(ctx, wrong); err == nil {
		t.Fatal("bootstrap overwrote an existing administrator")
	}
	wrong = cfg
	wrong.email = "different@example.test"
	if err = bootstrap(ctx, wrong); err == nil {
		t.Fatal("bootstrap created a second administrator")
	}
	var metadata string
	if err = conn.QueryRow(ctx, "SELECT new_state::text FROM audit_log").Scan(&metadata); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(metadata, cfg.email) || strings.Contains(metadata, cfg.password) || strings.Contains(metadata, cfg.totpSecret) {
		t.Fatal("audit leaked private bootstrap input")
	}
}
