// Command runtime-secrets initializes internal staging credentials.
package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/secretsmanager"
)

const prefix = "matchmate/staging/"
const vhost = "matchmate-staging"
const brokerHost = "rabbitmq.matchmate-messaging.svc.cluster.local:5672"

type brokerAccess struct {
	service, key, configure, write, read string
}

const events = `^matchmate\.events$`
const none = `^$`

var brokerApps = []brokerAccess{
	{"account", "RABBITMQ_URL", events, events, none},
	{"event", "RABBITMQ_URL", events, events, none},
	{"booking", "BOOKING_RABBITMQ_URL", `^(matchmate\.events|booking\.payment\.v1)$`, `^(matchmate\.events|booking\.payment\.v1)$`, `^(matchmate\.events|booking\.payment\.v1)$`},
	{"payment", "PAYMENT_RABBITMQ_URL", events, events, none},
	{"notification", "NOTIFICATION_RABBITMQ_URL", `^(matchmate\.(events|notification\.dlx)|notification\.business\.v1(\.dlq)?)$`, `^(matchmate\.notification\.dlx|notification\.business\.v1(\.dlq)?)$`, `^(matchmate\.(events|notification\.dlx)|notification\.business\.v1(\.dlq)?)$`},
	{"moderation", "RABBITMQ_URL", events, events, none},
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := run(ctx); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion("ap-south-1"),
		config.WithSharedConfigProfile("matchmate-terraform-staging"))
	if err != nil {
		return errors.New("could not load the staging AWS profile")
	}
	sm := secretsmanager.NewFromConfig(cfg)
	operator, err := readSecret(ctx, sm, prefix+"rabbitmq/auth", false)
	if err != nil {
		return err
	}
	if operator["username"] == "" || operator["password"] == "" {
		return errors.New("broker operator secret is incomplete")
	}
	b := brokerAdmin{client: &http.Client{
		Timeout: 10 * time.Second, Transport: &http.Transport{},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}, username: operator["username"], password: operator["password"]}
	if err := b.put(ctx, "/vhosts/"+vhost, map[string]string{}); err != nil {
		return err
	}

	order := []string{"account", "event", "booking", "payment", "matchmaking", "notification", "moderation"}
	values := make(map[string]map[string]string, len(order))
	for _, name := range order {
		values[name], err = readSecret(ctx, sm, prefix+name+"/runtime", true)
		if err != nil {
			return err
		}
	}
	account := values["account"]
	if account == nil {
		for _, name := range order[1:] {
			if values[name] != nil {
				return errors.New("Account runtime is missing while other values exist. Restore original shared keys before retrying")
			}
		}
		account, err = newAccount()
		if err != nil {
			return err
		}
	}
	moderation := account["MODERATION_SERVICE_TOKEN"]
	internal, mail := account["INTERNAL_SERVICE_TOKEN"], account["SECURITY_MAIL_TOKEN"]
	if moderation == "" || internal == "" || mail == "" || account["JWT_PRIVATE_KEY_PEM"] == "" || account["ADMIN_MFA_ENCRYPTION_KEY"] == "" {
		return errors.New("existing Account runtime is missing required internal settings")
	}
	base := map[string]map[string]string{
		"account": account, "booking": {"MODERATION_SERVICE_TOKEN": moderation},
		"matchmaking": {"MODERATION_SERVICE_TOKEN": moderation}, "moderation": {"MODERATION_SERVICE_TOKEN": moderation},
		"notification": {"MODERATION_SERVICE_TOKEN": moderation, "INTERNAL_SERVICE_TOKEN": internal, "SECURITY_MAIL_TOKEN": mail},
		"payment":      {}, "event": {},
	}
	for _, name := range order {
		for key, value := range base[name] {
			if values[name] != nil && values[name][key] != value {
				return fmt.Errorf("%s runtime mismatches an internal key; reconcile the existing value before retrying", name)
			}
		}
	}
	for _, app := range brokerApps {
		if values[app.service] == nil {
			base[app.service][app.key] = newBrokerURL(app.service)
		} else if _, err := brokerPassword(app.service, values[app.service][app.key]); err != nil {
			return err
		}
	}
	for _, name := range order {
		if values[name] == nil {
			if err := putSecret(ctx, sm, prefix+name+"/runtime", base[name]); err != nil {
				return err
			}
			values[name] = base[name]
		}
		fmt.Printf("%s runtime internal values present\n", name)
	}
	for _, app := range brokerApps {
		password, err := brokerPassword(app.service, values[app.service][app.key])
		if err != nil {
			return err
		}
		username := "matchmate_" + app.service
		if err := b.put(ctx, "/users/"+username, map[string]any{"password": password, "tags": ""}); err != nil {
			return err
		}
		if err := b.put(ctx, "/permissions/"+vhost+"/"+username, map[string]string{
			"configure": app.configure, "write": app.write, "read": app.read,
		}); err != nil {
			return err
		}
		fmt.Printf("%s broker user and permissions reconciled\n", app.service)
	}
	return nil
}

func newAccount() (map[string]string, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, errors.New("could not generate the staging signing key")
	}
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return nil, errors.New("could not encode the staging signing key")
	}
	mfa := make([]byte, 32)
	rand.Read(mfa)
	return map[string]string{
		"JWT_PRIVATE_KEY_PEM":      string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"ADMIN_MFA_ENCRYPTION_KEY": base64.StdEncoding.EncodeToString(mfa),
		"MODERATION_SERVICE_TOKEN": randomToken(),
		"INTERNAL_SERVICE_TOKEN":   randomToken(),
		"SECURITY_MAIL_TOKEN":      randomToken(),
	}, nil
}

func randomToken() string {
	data := make([]byte, 32)
	rand.Read(data)
	return hex.EncodeToString(data)
}

func newBrokerURL(service string) string {
	u := url.URL{Scheme: "amqp", Host: brokerHost, Path: "/" + vhost,
		User: url.UserPassword("matchmate_"+service, randomToken())}
	return u.String()
}

func brokerPassword(service, raw string) (string, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "amqp" || u.Host != brokerHost || u.Path != "/"+vhost ||
		u.User == nil || u.User.Username() != "matchmate_"+service {
		return "", fmt.Errorf("%s runtime broker URL does not match its identity", service)
	}
	password, ok := u.User.Password()
	if !ok || password == "" {
		return "", fmt.Errorf("%s runtime broker credential is missing", service)
	}
	return password, nil
}

func readSecret(ctx context.Context, sm *secretsmanager.Client, name string, allowEmpty bool) (map[string]string, error) {
	meta, err := sm.DescribeSecret(ctx, &secretsmanager.DescribeSecretInput{SecretId: aws.String(name)})
	if err != nil {
		return nil, fmt.Errorf("could not describe %s", name)
	}
	for _, stages := range meta.VersionIdsToStages {
		for _, stage := range stages {
			if stage != "AWSCURRENT" {
				continue
			}
			out, err := sm.GetSecretValue(ctx, &secretsmanager.GetSecretValueInput{SecretId: aws.String(name)})
			var values map[string]string
			if err != nil || out.SecretString == nil || json.Unmarshal([]byte(*out.SecretString), &values) != nil || values == nil {
				return nil, fmt.Errorf("could not load current JSON for %s", name)
			}
			return values, nil
		}
	}
	if allowEmpty && len(meta.VersionIdsToStages) == 0 {
		return nil, nil
	}
	return nil, fmt.Errorf("no current version for %s", name)
}

func putSecret(ctx context.Context, sm *secretsmanager.Client, name string, values map[string]string) error {
	raw, err := json.Marshal(values)
	if err != nil {
		return errors.New("could not encode runtime values")
	}
	token := sha256.Sum256([]byte(name + "/initial-runtime"))
	_, err = sm.PutSecretValue(ctx, &secretsmanager.PutSecretValueInput{
		SecretId: aws.String(name), SecretString: aws.String(string(raw)),
		ClientRequestToken: aws.String(hex.EncodeToString(token[:])),
	})
	if err != nil {
		return fmt.Errorf("could not initialize %s", name)
	}
	return nil
}

type brokerAdmin struct {
	client             *http.Client
	username, password string
}

func (b brokerAdmin) put(ctx context.Context, path string, data any) error {
	body, err := json.Marshal(data)
	if err != nil || !strings.HasPrefix(path, "/") {
		return errors.New("could not encode broker request")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, "http://127.0.0.1:15672/api"+path, bytes.NewReader(body))
	if err != nil {
		return errors.New("could not construct broker request")
	}
	req.SetBasicAuth(b.username, b.password)
	req.Header.Set("Content-Type", "application/json")
	resp, err := b.client.Do(req)
	if err != nil {
		return errors.New("broker management tunnel is unavailable")
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("broker management %s returned HTTP %d", path, resp.StatusCode)
	}
	return nil
}
