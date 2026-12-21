package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"gopkg.in/yaml.v3"
)

const repoURL = "https://github.com/Gehan-malshan/Match-Mate-Dating-Web.git"

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: go run ./validation <kubernetes-source-directory>")
		os.Exit(2)
	}
	root := os.Args[1]
	checked := 0
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() || !(strings.HasSuffix(path, ".yaml") || strings.HasSuffix(path, ".yml")) {
			return nil
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()
		decoder := yaml.NewDecoder(file)
		for document := 1; ; document++ {
			var object map[string]any
			if err := decoder.Decode(&object); err == io.EOF {
				break
			} else if err != nil {
				return fmt.Errorf("%s document %d: %w", path, document, err)
			}
			if len(object) == 0 {
				continue
			}
			if err := validateSourceObject(path, object); err != nil {
				return fmt.Errorf("%s document %d: %w", path, document, err)
			}
			checked++
		}
		return nil
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if checked == 0 {
		fmt.Fprintln(os.Stderr, "no Kubernetes YAML objects found")
		os.Exit(1)
	}
	fmt.Printf("validated %d Kubernetes source documents\n", checked)
}

func validateSourceObject(path string, object map[string]any) error {
	path = filepath.ToSlash(path)
	// Only the reviewed monitoring chart has non-manifest YAML inputs.
	// A Kubernetes object in either file still goes through ordinary policy.
	if stringAt(object, "kind") == "" && strings.HasSuffix(path, "/platform/observability/Chart.yaml") {
		deps := listAt(object, "dependencies")
		if stringAt(object, "apiVersion") != "v2" || stringAt(object, "name") != "matchmate-observability" || len(deps) != 1 {
			return fmt.Errorf("unexpected monitoring Helm chart")
		}
		dep, ok := deps[0].(map[string]any)
		if !ok || stringAt(dep, "name") != "kube-prometheus-stack" || stringAt(dep, "repository") != "https://prometheus-community.github.io/helm-charts" || !regexp.MustCompile(`^\d+\.\d+\.\d+$`).MatchString(stringAt(dep, "version")) {
			return fmt.Errorf("monitoring chart must pin the approved dependency")
		}
		return nil
	}
	if stringAt(object, "kind") == "" && strings.HasSuffix(path, "/platform/observability/values.yaml") {
		stack := mapAt(object, "kube-prometheus-stack")
		grafana := mapAt(stack, "grafana")
		if mapAt(grafana, "rbac")["namespaced"] != true {
			return fmt.Errorf("Grafana discovery must use namespace-scoped RBAC")
		}
		for _, sidecar := range []string{"dashboards", "datasources"} {
			if stringAt(mapAt(mapAt(grafana, "sidecar"), sidecar), "searchNamespace") != "matchmate-observability" {
				return fmt.Errorf("Grafana discovery must stay in its monitoring namespace")
			}
		}
		if len(object) != 1 || stringAt(mapAt(grafana, "admin"), "existingSecret") != "matchmate-grafana-admin" || grafana["adminPassword"] != nil {
			return fmt.Errorf("monitoring must reference its bootstrapped admin Secret")
		}
		for _, component := range []string{"grafana", "prometheus", "alertmanager"} {
			if stringAt(mapAt(mapAt(stack, component), "service"), "type") != "ClusterIP" {
				return fmt.Errorf("monitoring services must remain private ClusterIP")
			}
		}
		return nil
	}
	return validateObject(object)
}

func validateObject(object map[string]any) error {
	if stringAt(object, "apiVersion") == "" || stringAt(object, "kind") == "" || stringAt(mapAt(object, "metadata"), "name") == "" {
		return fmt.Errorf("apiVersion, kind, and metadata.name are required")
	}
	if stringAt(object, "kind") == "Secret" {
		return fmt.Errorf("plaintext Kubernetes Secret manifests are forbidden; use approved secret delivery")
	}
	if err := checkImages(object); err != nil {
		return err
	}
	spec := mapAt(object, "spec")
	switch stringAt(object, "kind") {
	case "SecretProviderClass":
		metadata := mapAt(object, "metadata")
		name := stringAt(metadata, "name")
		namespace := stringAt(metadata, "namespace")
		service := strings.TrimPrefix(namespace, "matchmate-")
		switch service {
		case "account", "event", "booking", "payment", "matchmaking", "notification", "moderation":
		default:
			return fmt.Errorf("SecretProviderClass requires a known workload owner")
		}
		if namespace != "matchmate-"+service {
			return fmt.Errorf("SecretProviderClass must be scoped to its service namespace")
		}
		var suffix, alias string
		switch name {
		case service + "-database-app":
			suffix, alias = "/database/app", "database"
		case service + "-database-migrate":
			suffix, alias = "/database/migrate", "database"
		case service + "-runtime":
			suffix, alias = "/runtime", "runtime"
		default:
			return fmt.Errorf("SecretProviderClass must use an owner-scoped name")
		}
		if _, copied := spec["secretObjects"]; copied {
			return fmt.Errorf("database credentials must not be synced into Kubernetes Secrets")
		}
		parameters := mapAt(spec, "parameters")
		if stringAt(spec, "provider") != "aws" || stringAt(parameters, "usePodIdentity") != "true" {
			return fmt.Errorf("database SecretProviderClass requires AWS Pod Identity")
		}
		var objects []map[string]any
		if err := yaml.Unmarshal([]byte(stringAt(parameters, "objects")), &objects); err != nil || len(objects) != 1 {
			return fmt.Errorf("database SecretProviderClass requires one owner-scoped secret")
		}
		if objects[0]["objectName"] != "matchmate/staging/"+service+suffix || objects[0]["objectType"] != "secretsmanager" || objects[0]["objectAlias"] != alias {
			return fmt.Errorf("SecretProviderClass must mount only its owner credential")
		}
	case "ServiceAccount":
		if strings.HasPrefix(stringAt(mapAt(object, "metadata"), "namespace"), "matchmate-") && object["automountServiceAccountToken"] != false {
			return fmt.Errorf("workload ServiceAccounts must disable Kubernetes API token automount")
		}
	case "Application":
		if stringAt(spec, "project") == "" || stringAt(spec, "project") == "default" {
			return fmt.Errorf("Application must use a dedicated AppProject")
		}
		source := mapAt(spec, "source")
		if source == nil || stringAt(source, "repoURL") != repoURL || stringAt(source, "path") == "" {
			return fmt.Errorf("Application must use the approved repository and a populated path")
		}
		if revision := stringAt(source, "targetRevision"); revision == "" || revision == "HEAD" || revision == "latest" {
			return fmt.Errorf("Application uses missing or ambiguous targetRevision %q", revision)
		}
		if stringAt(mapAt(spec, "destination"), "server") != "https://kubernetes.default.svc" || stringAt(mapAt(spec, "destination"), "namespace") == "" {
			return fmt.Errorf("Application must target the in-cluster Kubernetes API")
		}
		if automated := mapAt(mapAt(spec, "syncPolicy"), "automated"); automated != nil && automated["prune"] == true {
			return fmt.Errorf("automatic pruning needs a separately reviewed policy change")
		}
	case "AppProject":
		if len(listAt(spec, "sourceRepos")) == 0 || len(listAt(spec, "destinations")) == 0 {
			return fmt.Errorf("AppProject requires explicit source repositories and destinations")
		}
		for _, value := range listAt(spec, "sourceRepos") {
			if value != repoURL {
				return fmt.Errorf("AppProject source repository must be explicit")
			}
		}
		for _, value := range listAt(spec, "destinations") {
			destination, ok := value.(map[string]any)
			if !ok || stringAt(destination, "namespace") == "" || stringAt(destination, "namespace") == "*" || stringAt(destination, "server") != "https://kubernetes.default.svc" {
				return fmt.Errorf("AppProject destination must be explicit")
			}
		}
		for _, value := range listAt(spec, "clusterResourceWhitelist") {
			entry, ok := value.(map[string]any)
			if !ok || stringAt(entry, "group") == "*" || stringAt(entry, "kind") == "*" {
				return fmt.Errorf("AppProject cluster permissions must not be wildcarded")
			}
		}
	}
	return nil
}

func checkImages(value any) error {
	switch item := value.(type) {
	case map[string]any:
		for key, child := range item {
			if key == "image" {
				if image, ok := child.(string); ok && (strings.HasSuffix(image, ":latest") || (strings.Contains(image, "dkr.ecr.") && !validImageDigest(image))) {
					return fmt.Errorf("container image must not use latest or a mutable ECR tag: %q", image)
				}
			}
			if err := checkImages(child); err != nil {
				return err
			}
		}
	case []any:
		for _, child := range item {
			if err := checkImages(child); err != nil {
				return err
			}
		}
	}
	return nil
}

func validImageDigest(image string) bool {
	_, digest, ok := strings.Cut(image, "@sha256:")
	if !ok || len(digest) != 64 || digest == strings.Repeat("0", 64) {
		return false
	}
	for _, digit := range digest {
		if !strings.ContainsRune("0123456789abcdef", digit) {
			return false
		}
	}
	return true
}

func mapAt(object map[string]any, key string) map[string]any {
	value, _ := object[key].(map[string]any)
	return value
}

func stringAt(object map[string]any, key string) string {
	value, _ := object[key].(string)
	return value
}

func listAt(object map[string]any, key string) []any {
	value, _ := object[key].([]any)
	return value
}
