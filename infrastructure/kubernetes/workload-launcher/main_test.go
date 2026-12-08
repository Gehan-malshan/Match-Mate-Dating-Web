package main

import (
	"crypto/x509"
	"encoding/pem"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestConnectionURLUsesVerifiedTLSAndEscapesPassword(t *testing.T) {
	dsn, err := connectionURL([]byte(`{"host":"db.abc.ap-south-1.rds.amazonaws.com","port":5432,"dbname":"matchmate_account","username":"account_app","password":"p@ss:/?#","sslmode":"verify-full"}`), "/runtime/rds-ca.pem")
	if err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	password, _ := u.User.Password()
	if password != "p@ss:/?#" || u.Path != "/matchmate_account" || u.Query().Get("sslmode") != "verify-full" || u.Query().Get("sslrootcert") != "/runtime/rds-ca.pem" {
		t.Fatal("connection URL lost credentials or TLS verification")
	}
}

func TestBundledRDSCertificateParsesAndIsCurrent(t *testing.T) {
	remaining := rdsCA
	count := 0
	for len(remaining) > 0 {
		block, rest := pem.Decode(remaining)
		if block == nil {
			if strings.TrimSpace(string(remaining)) != "" {
				t.Fatal("RDS CA bundle contains non-PEM data")
			}
			break
		}
		if block.Type != "CERTIFICATE" {
			t.Fatal("RDS CA bundle contains a non-certificate block")
		}
		cert, err := x509.ParseCertificate(block.Bytes)
		if err != nil || time.Now().After(cert.NotAfter) {
			t.Fatal("RDS CA bundle contains an invalid or expired certificate")
		}
		count++
		remaining = rest
	}
	if count == 0 {
		t.Fatal("RDS CA bundle is empty")
	}
}

func TestRejectsUnsafeCredentialWithoutLeakingPassword(t *testing.T) {
	_, err := connectionURL([]byte(`{"host":"localhost","port":5432,"dbname":"db","username":"u","password":"secret-value","sslmode":"disable"}`), "/runtime/rds-ca.pem")
	if err == nil || strings.Contains(err.Error(), "secret-value") {
		t.Fatal("unsafe credential accepted or password leaked")
	}
}
