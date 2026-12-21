package main

import (
	"io"
	"os"
	"path/filepath"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestStagingSlices(t *testing.T) {
	ports := map[string]int{"account": 8081, "event": 8082, "booking": 8085, "payment": 8084,
		"matchmaking": 8083, "notification": 8086, "moderation": 8087, "graphql-gateway": 8080}
	for owner, port := range ports {
		t.Run(owner, func(t *testing.T) {
			ns := "matchmate-" + owner
			objects := loadSlice(t, filepath.Join("..", "workloads", "staging", owner))
			api := owner + "-api"
			if owner == "graphql-gateway" {
				api = "graphql-api"
			}
			svc := mapAt(objects["Service/"+api], "spec")
			servicePorts := listAt(svc, "ports")
			wantType := "ClusterIP"
			if owner == "graphql-gateway" {
				wantType = "NodePort"
				if stringAt(svc, "externalTrafficPolicy") != "Local" || len(servicePorts) != 1 || servicePorts[0].(map[string]any)["nodePort"] != 30080 {
					t.Fatal("gateway must preserve the private ALB source on NodePort 30080")
				}
				policy := mapAt(objects["NetworkPolicy/"+api], "spec")
				ingress := listAt(policy, "ingress")
				if len(ingress) != 1 {
					t.Fatal("gateway must have exactly one private ALB ingress rule")
				}
				from := listAt(ingress[0].(map[string]any), "from")
				if len(from) != 1 || stringAt(mapAt(from[0].(map[string]any), "ipBlock"), "cidr") != "10.40.10.0/23" {
					t.Fatal("gateway ingress must be limited to the private ALB subnet addresses")
				}
			}
			if stringAt(svc, "type") != wantType || len(servicePorts) != 1 || servicePorts[0].(map[string]any)["port"] != port {
				t.Fatal("private API Service has an unexpected port or type")
			}
			if objects["Namespace/"+ns] == nil || objects["ConfigMap/"+owner+"-runtime"] == nil || objects["Deployment/"+api] == nil {
				t.Fatal("slice namespace, config or API is missing")
			}
			if owner != "graphql-gateway" && objects["Job/"+owner+"-migrate"] == nil {
				t.Fatal("owner migration Job is missing")
			}
			for _, object := range objects {
				kind := stringAt(object, "kind")
				if kind != "Deployment" && kind != "Job" {
					continue
				}
				name := stringAt(mapAt(object, "metadata"), "name")
				if objects["NetworkPolicy/"+name] == nil {
					t.Fatalf("%s has no policy", name)
				}
				pod := mapAt(mapAt(mapAt(object, "spec"), "template"), "spec")
				suffix := "app"
				if kind == "Job" {
					suffix = "migrate"
				}
				if stringAt(pod, "serviceAccountName") != owner+"-"+suffix || pod["automountServiceAccountToken"] != false {
					t.Fatalf("%s uses an unexpected identity", name)
				}
				classes := map[string]bool{}
				for _, v := range listAt(pod, "volumes") {
					if csi := mapAt(v.(map[string]any), "csi"); csi != nil {
						class := stringAt(mapAt(csi, "volumeAttributes"), "secretProviderClass")
						if !classes[class] && objects["SecretProviderClass/"+class] == nil {
							t.Fatalf("%s references an unknown CSI class", name)
						}
						classes[class] = true
					}
				}
				switch {
				case owner == "graphql-gateway":
					if len(classes) != 0 || kind == "Job" {
						t.Fatal("gateway has a database or runtime credential")
					}
				case kind == "Job":
					if len(classes) != 1 || !classes[owner+"-database-migrate"] {
						t.Fatalf("%s must mount only its migration credential", name)
					}
				default:
					if len(classes) != 2 || !classes[owner+"-database-app"] || !classes[owner+"-runtime"] {
						t.Fatalf("%s must mount only its own application and runtime credentials", name)
					}
				}
			}
		})
	}
}

func loadSlice(t *testing.T, dir string) map[string]map[string]any {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dir, "*.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	objects := map[string]map[string]any{}
	for _, path := range files {
		f, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		dec := yaml.NewDecoder(f)
		for {
			var obj map[string]any
			if err := dec.Decode(&obj); err == io.EOF {
				break
			} else if err != nil {
				_ = f.Close()
				t.Fatal(err)
			}
			key := stringAt(obj, "kind") + "/" + stringAt(mapAt(obj, "metadata"), "name")
			if objects[key] != nil {
				t.Errorf("duplicate resource %s", key)
			}
			objects[key] = obj
		}
		_ = f.Close()
	}
	return objects
}
