package main

import (
	"strings"
	"testing"
)

func TestRuntimeValues(t *testing.T) {
	for _, tc := range []struct {
		name, service, json string
		ok                  bool
	}{
		{"valid", "booking", `{"BOOKING_RABBITMQ_URL":"amqp://example","MODERATION_SERVICE_TOKEN":"fixture"}`, true},
		{"missing", "booking", `{"BOOKING_RABBITMQ_URL":"amqp://example"}`, false},
		{"cross service", "event", `{"RABBITMQ_URL":"amqp://example","MODERATION_SERVICE_TOKEN":"fixture"}`, false},
		{"database override", "event", `{"RABBITMQ_URL":"amqp://example","DATABASE_URL":"fixture"}`, false},
		{"environment override", "event", `{"RABBITMQ_URL":"amqp://example","APP_ENV":"fixture"}`, false},
		{"malformed", "event", `{"RABBITMQ_URL": ["fixture"]}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := runtimeValues([]byte(tc.json), tc.service)
			if (err == nil) != tc.ok {
				t.Fatalf("unexpected validation result: %v", err)
			}
			if err != nil && strings.Contains(err.Error(), "fixture") {
				t.Fatal("validation exposed a secret value")
			}
		})
	}
}
