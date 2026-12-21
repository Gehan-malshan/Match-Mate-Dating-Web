package config

import "testing"

func TestDeploymentGateConfiguration(t *testing.T) {
	t.Setenv("GRAPHQL_REGISTRATION_ENABLED", "true")
	t.Setenv("GRAPHQL_EMAIL_DELIVERY_ENABLED", "true")
	t.Setenv("GRAPHQL_ONLINE_PAYMENTS_ENABLED", "true")
	if cfg := Load(); cfg.RegistrationDisabled || cfg.EmailDeliveryDisabled || cfg.OnlinePaymentsDisabled {
		t.Fatal("enabled mode must preserve ordinary operations")
	}
	for _, value := range []string{"false", "invalid"} {
		t.Setenv("GRAPHQL_REGISTRATION_ENABLED", value)
		t.Setenv("GRAPHQL_EMAIL_DELIVERY_ENABLED", value)
		t.Setenv("GRAPHQL_ONLINE_PAYMENTS_ENABLED", value)
		if cfg := Load(); !cfg.RegistrationDisabled || !cfg.EmailDeliveryDisabled || !cfg.OnlinePaymentsDisabled {
			t.Fatal("disabled or invalid gates must close operations")
		}
	}
}
