package main

import (
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestSourcePolicyRejectsDangerousManifests(t *testing.T) {
	tests := []struct {
		name string
		yaml string
		want string
	}{
		{"plaintext secret", "apiVersion: v1\nkind: Secret\nmetadata:\n  name: password\n", "plaintext Kubernetes Secret"},
		{"wildcard project", "apiVersion: argoproj.io/v1alpha1\nkind: AppProject\nmetadata:\n  name: unsafe\nspec:\n  sourceRepos: ['*']\n  destinations:\n    - namespace: '*'\n      server: https://kubernetes.default.svc\n", "source repository must be explicit"},
		{"default app project", "apiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata:\n  name: unsafe\nspec:\n  project: default\n", "dedicated AppProject"},
		{"mutable ECR tag", "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: unsafe\nspec:\n  template:\n    spec:\n      containers:\n        - name: app\n          image: 123.dkr.ecr.ap-south-1.amazonaws.com/app:latest\n", "mutable ECR tag"},
		{"cross-service database secret", "apiVersion: secrets-store.csi.x-k8s.io/v1\nkind: SecretProviderClass\nmetadata:\n  name: event-database-app\n  namespace: matchmate-event\nspec:\n  provider: aws\n  parameters:\n    usePodIdentity: 'true'\n    objects: |\n      - objectName: matchmate/staging/account/database/app\n        objectType: secretsmanager\n        objectAlias: database\n", "owner credential"},
		{"token automount", "apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: event-app\n  namespace: matchmate-event\n", "disable Kubernetes API token"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var object map[string]any
			if err := yaml.Unmarshal([]byte(test.yaml), &object); err != nil {
				t.Fatal(err)
			}
			if err := validateObject(object); err == nil || !strings.Contains(err.Error(), test.want) {
				t.Fatalf("expected %q, got %v", test.want, err)
			}
		})
	}
}
