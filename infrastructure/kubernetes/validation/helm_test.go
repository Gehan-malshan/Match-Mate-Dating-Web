package main

import (
	"gopkg.in/yaml.v3"
	"os"
	"path/filepath"
	"testing"
)

func TestApprovedMonitoringInputsRemainPrivate(t *testing.T) {
	for _, name := range []string{"Chart.yaml", "values.yaml"} {
		path := filepath.Join("..", "platform", "observability", name)
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		var object map[string]any
		if err := yaml.Unmarshal(raw, &object); err != nil {
			t.Fatal(err)
		}
		if err := validateSourceObject(path, object); err != nil {
			t.Fatal(err)
		}
		if name == "values.yaml" {
			grafana := mapAt(mapAt(object, "kube-prometheus-stack"), "grafana")
			rbac := mapAt(grafana, "rbac")
			rbac["namespaced"] = false
			if err := validateSourceObject(path, object); err == nil {
				t.Fatal("cluster-wide Grafana discovery was accepted")
			}
			rbac["namespaced"] = true
			dashboards := mapAt(mapAt(grafana, "sidecar"), "dashboards")
			dashboards["searchNamespace"] = "ALL"
			if err := validateSourceObject(path, object); err == nil {
				t.Fatal("cross-namespace Grafana discovery was accepted")
			}
			dashboards["searchNamespace"] = "matchmate-observability"
			service := mapAt(mapAt(mapAt(object, "kube-prometheus-stack"), "grafana"), "service")
			service["type"] = "LoadBalancer"
			if err := validateSourceObject(path, object); err == nil {
				t.Fatal("public monitoring endpoint was accepted")
			}
		}
	}
}

func TestHelmInputCannotHidePlaintextSecret(t *testing.T) {
	object := map[string]any{"apiVersion": "v1", "kind": "Secret", "metadata": map[string]any{"name": "unsafe"}}
	for _, name := range []string{"Chart.yaml", "values.yaml"} {
		if err := validateSourceObject("../platform/observability/"+name, object); err == nil {
			t.Fatal("plaintext Secret was accepted as Helm input")
		}
	}
}
