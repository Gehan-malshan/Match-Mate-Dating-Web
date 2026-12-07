package main

import (
	"net/url"
	"strings"
	"testing"
)

func TestConnectionURLUsesVerifiedTLSAndEscapesPassword(t *testing.T) {
	dsn, err := connectionURL([]byte(`{"host":"db.abc.ap-south-1.rds.amazonaws.com","port":5432,"database":"matchmate_account","username":"account_app","password":"p@ss:/?#","sslmode":"verify-full"}`), "/runtime/rds-ca.pem")
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	password, _ := u.User.Password()
	if password != "p@ss:/?#" || u.Query().Get("sslmode") != "verify-full" || u.Query().Get("sslrootcert") != "/runtime/rds-ca.pem" {
		t.Fatal("connection URL lost credentials or TLS verification")
	}
}

func TestRejectsUnsafeCredentialWithoutLeakingPassword(t *testing.T) {
	_, err := connectionURL([]byte(`{"host":"localhost","port":5432,"database":"db","username":"u","password":"secret-value","sslmode":"disable"}`), "/runtime/rds-ca.pem")
	if err == nil || strings.Contains(err.Error(), "secret-value") {
		t.Fatal("unsafe credential accepted or password leaked")
	}
}
