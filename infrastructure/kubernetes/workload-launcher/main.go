package main

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

//go:embed certs/ap-south-1-bundle.pem
var rdsCA []byte

type credential struct {
	Host     string `json:"host"`
	Port     int    `json:"port"`
	Database string `json:"database"`
	Username string `json:"username"`
	Password string `json:"password"`
	SSLMode  string `json:"sslmode"`
}

const certName = "rds-ca.pem"

func main() {
	if len(os.Args) < 3 {
		fatal(errors.New("usage: workload-launcher install <directory> | exec <program> [arguments...]"))
	}
	var err error
	switch os.Args[1] {
	case "install":
		if len(os.Args) != 3 {
			err = errors.New("install requires one destination directory")
		} else {
			err = install(os.Args[2])
		}
	case "exec":
		err = launch(os.Args[2:])
	default:
		err = errors.New("unknown command")
	}
	if err != nil {
		fatal(err)
	}
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, "workload-launcher:", err)
	os.Exit(1)
}

func install(dir string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	source, err := os.Open(self)
	if err != nil {
		return err
	}
	defer source.Close()
	target, err := os.OpenFile(filepath.Join(dir, "workload-launcher"), os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0500)
	if err != nil {
		return err
	}
	if _, err = io.Copy(target, source); err != nil {
		target.Close()
		return err
	}
	if err = target.Close(); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, certName), rdsCA, 0400)
}

func launch(argv []string) error {
	secretPath := os.Getenv("MATCHMATE_DATABASE_SECRET_FILE")
	envName := os.Getenv("MATCHMATE_DATABASE_ENV")
	if secretPath == "" || envName == "" {
		return errors.New("database secret file and destination environment variable are required")
	}
	if !allowedEnv(envName) {
		return errors.New("unsupported database environment variable")
	}
	data, err := os.ReadFile(secretPath)
	if err != nil {
		return fmt.Errorf("read mounted database credential: %w", err)
	}
	dsn, err := connectionURL(data, "/runtime/"+certName)
	if err != nil {
		return err
	}
	if err := os.Setenv(envName, dsn); err != nil {
		return err
	}
	if err := loadRuntime(os.Getenv("MATCHMATE_RUNTIME_SECRET_FILE"), os.Getenv("MATCHMATE_RUNTIME_SERVICE")); err != nil {
		return err
	}
	return replaceProcess(argv)
}

func allowedEnv(name string) bool {
	switch name {
	case "DATABASE_URL", "BOOKING_DATABASE_URL", "PAYMENT_DATABASE_URL", "NOTIFICATION_DATABASE_URL":
		return true
	}
	return false
}

func connectionURL(data []byte, caPath string) (string, error) {
	var c credential
	if err := json.Unmarshal(data, &c); err != nil {
		return "", errors.New("mounted database credential is not valid JSON")
	}
	if c.Host == "" || c.Port < 1 || c.Port > 65535 || c.Database == "" || c.Username == "" || c.Password == "" || c.SSLMode != "verify-full" || !strings.HasSuffix(c.Host, ".ap-south-1.rds.amazonaws.com") {
		return "", errors.New("mounted database credential is incomplete or does not require verified RDS TLS")
	}
	u := &url.URL{Scheme: "postgres", User: url.UserPassword(c.Username, c.Password), Host: net.JoinHostPort(c.Host, fmt.Sprint(c.Port)), Path: "/" + c.Database}
	query := url.Values{"sslmode": {"verify-full"}, "sslrootcert": {caPath}}
	u.RawQuery = query.Encode()
	return u.String(), nil
}
