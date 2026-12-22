package main

import (
	"context"
	"github.com/jackc/pgx/v5"
	"os"
	"path/filepath"
	"testing"
)

func TestPracticeCatalog(t *testing.T) {
	set, err := fixtures()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for i, e := range set.Events {
		if seen[e.Name] || e.Capacity <= (len(set.Profiles)+len(set.Events)-1)/len(set.Events) {
			t.Fatalf("invalid capacity or repeated name for %d", i)
		}
		seen[e.Name] = true
	}
}

// Only use a disposable local cluster. Temporary schemas are rolled back.
func TestPracticePostgres(t *testing.T) {
	port := os.Getenv("PRACTICE_TEST_PORT")
	if port == "" {
		t.Skip("PRACTICE_TEST_PORT not configured")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, "postgres://postgres@127.0.0.1:"+port+"/postgres?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	set, err := fixtures()
	if err != nil {
		t.Fatal(err)
	}
	var owner string
	for _, service := range []string{"account", "event", "booking"} {
		tx, err := conn.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		if _, err = tx.Exec(ctx, "CREATE SCHEMA practice_test; SET LOCAL search_path TO practice_test"); err != nil {
			t.Fatal(err)
		}
		paths, err := filepath.Glob("../../services/" + service + "-service/migrations/*.up.sql")
		if err != nil || len(paths) == 0 {
			t.Fatal("missing migrations")
		}
		for _, p := range paths {
			sql, e := os.ReadFile(p)
			if e != nil {
				t.Fatal(e)
			}
			if _, e = tx.Exec(ctx, string(sql)); e != nil {
				t.Fatalf("%s: %v", p, e)
			}
		}
		if service == "account" {
			_, err = tx.Exec(ctx, `INSERT INTO account(account_id,username,status,verification_state,created_at,updated_at) VALUES('00000000-0000-4000-8000-000000000001','admin','ACTIVE','NOT_REQUIRED',now(),now()); INSERT INTO role_assignment(account_id,role,granted_at) SELECT account_id,'admin',now() FROM account`)
			if err != nil {
				t.Fatal(err)
			}
		}
		for range 2 {
			if err = seedService(ctx, tx, service, set, &owner); err != nil {
				t.Fatal(service, err)
			}
		}
		query := map[string]string{
			"account": "SELECT count(*)=20 AND (SELECT count(*) FROM credential)=0 FROM profile JOIN account USING(account_id) WHERE visibility='COMMUNITY' AND approval_state='APPROVED' AND status='ACTIVE' AND verification_state='VERIFIED' AND normalized_email LIKE '%@practice.invalid'",
			"event":   "SELECT count(*)=6 FROM event WHERE status='REGISTRATION_OPEN' AND price=0 AND payment_options='AT_VENUE' AND now() BETWEEN registration_opens_at AND registration_closes_at",
			"booking": "SELECT sum(confirmed_count)=20 AND bool_and(confirmed_count < configured_capacity AND confirmed_count=(SELECT count(*) FROM booking b WHERE b.event_id=c.event_id AND state='CONFIRMED')) FROM capacity_allocation c",
		}[service]
		var ok bool
		if err = tx.QueryRow(ctx, query).Scan(&ok); err != nil || !ok {
			t.Fatal(service, err)
		}
		if err = tx.Rollback(ctx); err != nil {
			t.Fatal(err)
		}
	}
}
