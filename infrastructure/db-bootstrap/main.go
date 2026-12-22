package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/aws/aws-sdk-go-v2/service/secretsmanager/types"
	"github.com/jackc/pgx/v5"
)

var services = []string{"account", "event", "booking", "payment", "matchmaking", "notification", "moderation"}

type credential struct {
	Host     string `json:"host"`
	Port     int    `json:"port"`
	Database string `json:"dbname"`
	Username string `json:"username"`
	Password string `json:"password"`
	SSLMode  string `json:"sslmode"`
}

type masterCredential struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func main() {
	if err := run(context.Background()); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	if os.Getenv("MATCHMATE_DB_BOOTSTRAP") != "staging" {
		return errors.New("set MATCHMATE_DB_BOOTSTRAP=staging to run")
	}
	host, arn, region := os.Getenv("DB_HOST"), os.Getenv("RDS_MASTER_SECRET_ARN"), os.Getenv("AWS_REGION")
	port, err := strconv.Atoi(os.Getenv("DB_TUNNEL_PORT"))
	if region == "" || err != nil || port < 1 || port > 65535 {
		return errors.New("AWS_REGION and valid DB_TUNNEL_PORT are required")
	}
	awsCfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(region))
	if err != nil {
		return fmt.Errorf("load AWS credentials: %w", err)
	}
	sm := secretsmanager.NewFromConfig(awsCfg)
	if os.Getenv("MATCHMATE_SEED_PRACTICE") == "1" {
		if region != "ap-south-1" || !strings.HasPrefix(arn, "arn:aws:secretsmanager:ap-south-1:821058455182:secret:rds!") || !strings.HasPrefix(host, "matchmate-staging-postgres.") {
			return errors.New("practice setup requires the isolated staging instance")
		}
		return seedPractice(ctx, sm, port)
	}
	if os.Getenv("MATCHMATE_VERIFY_ONLY") == "1" {
		return verifyMigrations(ctx, sm, port)
	}
	if host == "" || arn == "" {
		return errors.New("DB_HOST and RDS_MASTER_SECRET_ARN are required for bootstrap")
	}
	secret, err := sm.GetSecretValue(ctx, &secretsmanager.GetSecretValueInput{SecretId: aws.String(arn)})
	if err != nil {
		return fmt.Errorf("retrieve RDS master secret: %w", err)
	}
	var master masterCredential
	if err := json.Unmarshal([]byte(aws.ToString(secret.SecretString)), &master); err != nil || master.Username == "" || master.Password == "" {
		return errors.New("RDS master secret is missing username or password")
	}
	admin, err := connect(ctx, "127.0.0.1", port, "postgres", master.Username, master.Password)
	if err != nil {
		return fmt.Errorf("connect to RDS through SSM tunnel: %w", err)
	}
	defer admin.Close(ctx)
	for _, service := range services {
		if err := bootstrapService(ctx, sm, admin, host, port, service); err != nil {
			return fmt.Errorf("bootstrap %s: %w", service, err)
		}
		log.Printf("%s database and roles ready", service)
	}
	if err := verifyIsolation(ctx, admin); err != nil {
		return err
	}
	if os.Getenv("MATCHMATE_VERIFY_MIGRATIONS") == "1" {
		return verifyMigrations(ctx, sm, port)
	}
	return nil
}

func verifyMigrations(ctx context.Context, sm *secretsmanager.Client, port int) error {
	expected := map[string]int64{"account": 3, "event": 6, "booking": 6, "payment": 1, "matchmaking": 2, "notification": 5, "moderation": 1}
	for _, service := range services {
		name := "matchmate/staging/" + service + "/database/app"
		got, err := sm.GetSecretValue(ctx, &secretsmanager.GetSecretValueInput{SecretId: aws.String(name)})
		if err != nil {
			return err
		}
		var app credential
		if err := json.Unmarshal([]byte(aws.ToString(got.SecretString)), &app); err != nil {
			return err
		}
		conn, err := connect(ctx, "127.0.0.1", port, app.Database, app.Username, app.Password)
		if err != nil {
			return fmt.Errorf("application login for %s: %w", service, err)
		}
		var version int64
		var canCreateSchema, canCreateDatabase bool
		err = conn.QueryRow(ctx, "SELECT coalesce(max(version),0)::bigint FROM schema_migration").Scan(&version)
		if err == nil {
			err = conn.QueryRow(ctx, "SELECT has_schema_privilege(current_user,'public','CREATE'), has_database_privilege(current_user,current_database(),'CREATE')").Scan(&canCreateSchema, &canCreateDatabase)
		}
		_ = conn.Close(ctx)
		if err != nil {
			return fmt.Errorf("verify %s schema: %w", service, err)
		}
		if version != expected[service] || canCreateSchema || canCreateDatabase {
			return fmt.Errorf("%s schema version or application DDL privilege is unexpected", service)
		}
		log.Printf("%s schema version %d and application permissions verified", service, version)
	}
	return nil
}

func verifyIsolation(ctx context.Context, admin *pgx.Conn) error {
	for _, owner := range services {
		role := "mm_" + owner + "_app"
		for _, target := range services {
			var allowed bool
			if err := admin.QueryRow(ctx, "SELECT has_database_privilege($1,$2,'CONNECT')", role, "matchmate_"+target).Scan(&allowed); err != nil {
				return err
			}
			if allowed != (owner == target) {
				return fmt.Errorf("database CONNECT privilege isolation failed: %s to %s", owner, target)
			}
		}
	}
	log.Print("all seven application roles are isolated by database CONNECT privilege")
	return nil
}

func bootstrapService(ctx context.Context, sm *secretsmanager.Client, admin *pgx.Conn, host string, tunnelPort int, service string) error {
	dbName := "matchmate_" + service
	appRole := "mm_" + service + "_app"
	migrateRole := "mm_" + service + "_migrate"
	app, err := ensureCredential(ctx, sm, host, dbName, appRole, service, "app")
	if err != nil {
		return err
	}
	migrate, err := ensureCredential(ctx, sm, host, dbName, migrateRole, service, "migrate")
	if err != nil {
		return err
	}
	for _, cred := range []credential{app, migrate} {
		if err := ensureRole(ctx, admin, cred.Username, cred.Password); err != nil {
			return err
		}
	}
	var exists bool
	if err := admin.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname=$1)", dbName).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		var administrator string
		if err := admin.QueryRow(ctx, "SELECT current_user").Scan(&administrator); err != nil {
			return err
		}
		if _, err := admin.Exec(ctx, "GRANT "+pgx.Identifier{migrateRole}.Sanitize()+" TO "+pgx.Identifier{administrator}.Sanitize()); err != nil {
			return err
		}
		_, err = admin.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{dbName}.Sanitize()+" OWNER "+pgx.Identifier{migrateRole}.Sanitize())
		if err != nil {
			return err
		}
	}
	for _, sql := range []string{
		"REVOKE CONNECT ON DATABASE " + pgx.Identifier{dbName}.Sanitize() + " FROM PUBLIC",
		"GRANT CONNECT ON DATABASE " + pgx.Identifier{dbName}.Sanitize() + " TO " + pgx.Identifier{appRole}.Sanitize(),
		"GRANT CONNECT ON DATABASE " + pgx.Identifier{dbName}.Sanitize() + " TO " + pgx.Identifier{migrateRole}.Sanitize(),
	} {
		if _, err := admin.Exec(ctx, sql); err != nil {
			return err
		}
	}
	owner, err := connect(ctx, "127.0.0.1", tunnelPort, dbName, migrateRole, migrate.Password)
	if err != nil {
		return err
	}
	defer owner.Close(ctx)
	appConnection, err := connect(ctx, "127.0.0.1", tunnelPort, dbName, appRole, app.Password)
	if err != nil {
		return fmt.Errorf("application login failed: %w", err)
	}
	defer appConnection.Close(ctx)
	for _, sql := range []string{
		"GRANT USAGE ON SCHEMA public TO " + pgx.Identifier{appRole}.Sanitize(),
		"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO " + pgx.Identifier{appRole}.Sanitize(),
		"GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO " + pgx.Identifier{appRole}.Sanitize(),
		"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO " + pgx.Identifier{appRole}.Sanitize(),
		"ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO " + pgx.Identifier{appRole}.Sanitize(),
	} {
		if _, err := owner.Exec(ctx, sql); err != nil {
			return err
		}
	}
	return nil
}

func ensureCredential(ctx context.Context, sm *secretsmanager.Client, host, dbName, role, service, kind string) (credential, error) {
	name := "matchmate/staging/" + service + "/database/" + kind
	var value credential
	got, err := sm.GetSecretValue(ctx, &secretsmanager.GetSecretValueInput{SecretId: aws.String(name)})
	if err == nil {
		if err := json.Unmarshal([]byte(aws.ToString(got.SecretString)), &value); err != nil || value.Password == "" || value.Username != role || value.Database != dbName {
			return credential{}, fmt.Errorf("existing %s secret has invalid shape", name)
		}
		return value, nil
	}
	var missing *types.ResourceNotFoundException
	if !errors.As(err, &missing) {
		return credential{}, fmt.Errorf("read %s secret: %w", name, err)
	}
	password := make([]byte, 36)
	if _, err := rand.Read(password); err != nil {
		return credential{}, err
	}
	value = credential{Host: host, Port: 5432, Database: dbName, Username: role, Password: base64.RawURLEncoding.EncodeToString(password), SSLMode: "verify-full"}
	encoded, err := json.Marshal(value)
	if err != nil {
		return credential{}, err
	}
	_, err = sm.CreateSecret(ctx, &secretsmanager.CreateSecretInput{
		Name:         aws.String(name),
		SecretString: aws.String(string(encoded)),
		Tags: []types.Tag{
			{Key: aws.String("Project"), Value: aws.String("MatchMate")},
			{Key: aws.String("Environment"), Value: aws.String("staging")},
			{Key: aws.String("Service"), Value: aws.String(service)},
			{Key: aws.String("Purpose"), Value: aws.String("database-" + kind)},
		},
	})
	if err != nil {
		return credential{}, fmt.Errorf("create %s secret: %w", name, err)
	}
	return value, nil
}

func ensureRole(ctx context.Context, admin *pgx.Conn, role, password string) error {
	if strings.ContainsAny(role, " \t\n") {
		return errors.New("invalid role name")
	}
	var exists bool
	if err := admin.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)", role).Scan(&exists); err != nil {
		return err
	}
	var quoted string
	if err := admin.QueryRow(ctx, "SELECT quote_literal($1)", password).Scan(&quoted); err != nil {
		return err
	}
	verb := "CREATE ROLE "
	if exists {
		verb = "ALTER ROLE "
	}
	_, err := admin.Exec(ctx, verb+pgx.Identifier{role}.Sanitize()+" LOGIN PASSWORD "+quoted)
	return err
}

func connect(ctx context.Context, host string, port int, database, user, password string) (*pgx.Conn, error) {
	cfg, err := pgx.ParseConfig(fmt.Sprintf("host=%s port=%d dbname=%s sslmode=require", host, port, database))
	if err != nil {
		return nil, err
	}
	cfg.User, cfg.Password = user, password
	return pgx.ConnectConfig(ctx, cfg)
}
