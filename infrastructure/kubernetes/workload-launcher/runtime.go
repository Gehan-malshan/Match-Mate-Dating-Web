package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
)

var runtimeRequired = map[string][]string{
	"account":      {"RABBITMQ_URL", "JWT_PRIVATE_KEY_PEM", "ADMIN_MFA_ENCRYPTION_KEY", "INTERNAL_SERVICE_TOKEN", "SECURITY_MAIL_TOKEN", "MODERATION_SERVICE_TOKEN"},
	"booking":      {"BOOKING_RABBITMQ_URL", "MODERATION_SERVICE_TOKEN"},
	"event":        {"RABBITMQ_URL"},
	"matchmaking":  {"MODERATION_SERVICE_TOKEN"},
	"moderation":   {"RABBITMQ_URL", "MODERATION_SERVICE_TOKEN"},
	"notification": {"NOTIFICATION_RABBITMQ_URL", "INTERNAL_SERVICE_TOKEN", "SECURITY_MAIL_TOKEN", "MODERATION_SERVICE_TOKEN", "SMTP_USERNAME", "SMTP_PASSWORD"},
	"payment":      {"PAYMENT_RABBITMQ_URL", "PAYHERE_MERCHANT_ID", "PAYHERE_MERCHANT_SECRET"},
}

func loadRuntime(path, service string) error {
	if path == "" && service == "" {
		return nil // Database-only migration.
	}
	if path == "" || service == "" {
		return errors.New("runtime secret file and service must be configured together")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return errors.New("could not read mounted runtime secret")
	}
	values, err := runtimeValues(raw, service)
	if err != nil {
		return err
	}
	for name, value := range values {
		if err := os.Setenv(name, value); err != nil {
			return errors.New("could not set mounted runtime setting")
		}
	}
	return nil
}

func runtimeValues(raw []byte, service string) (map[string]string, error) {
	required, ok := runtimeRequired[service]
	if !ok {
		return nil, errors.New("unsupported runtime service")
	}
	var values map[string]string
	if err := json.Unmarshal(raw, &values); err != nil || values == nil {
		return nil, errors.New("mounted runtime secret must be a JSON object of strings")
	}
	allowed := make(map[string]bool, len(required))
	for _, key := range required {
		allowed[key] = true
		if strings.TrimSpace(values[key]) == "" {
			return nil, fmt.Errorf("mounted runtime secret is missing %s", key)
		}
	}
	if service == "account" {
		const clientID = "GOOGLE_OAUTH_CLIENT_ID"
		const clientSecret = "GOOGLE_OAUTH_CLIENT_SECRET"
		allowed[clientID], allowed[clientSecret] = true, true
		_, hasID := values[clientID]
		_, hasSecret := values[clientSecret]
		if hasID != hasSecret {
			return nil, errors.New("Google OAuth runtime credentials must be set together")
		}
	}
	for key, value := range values {
		if !allowed[key] || strings.TrimSpace(value) == "" || strings.ContainsRune(value, 0) {
			return nil, errors.New("mounted runtime secret contains an unexpected key or invalid value")
		}
	}
	return values, nil
}
