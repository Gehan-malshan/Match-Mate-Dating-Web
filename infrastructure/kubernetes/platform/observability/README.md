# Staging observability source

The non-HA metrics stack uses the pinned kube-prometheus-stack 96.9.1 Helm dependency and its Chart.lock. Argo CD reads this wrapper chart from the MatchMate repository. Values configure one Prometheus, Grafana and Alertmanager, bounded resources, 24-hour metric retention and encrypted Retain EBS volumes. Grafana and all other monitoring services remain ClusterIP. No external email alert receiver is configured.

Run infrastructure/scripts/bootstrap-observability.ps1 before the first sync. It stores a random dashboard password in AWS Secrets Manager and creates the referenced Kubernetes Secret without printing the value. No password belongs in values.yaml.

The metrics stack covers Kubernetes resources, node metrics and cluster dashboards. Service-specific application counters and end-to-end tracing require application instrumentation and are not established by installing this chart. Managed EKS scheduler, controller-manager, etcd and kube-proxy scrape targets are disabled because their endpoints are not exposed in this environment.

CoreDNS chart resources are disabled to avoid creating scrape Services in kube-system outside this AppProject's namespace. Kubelet discovery is maintained by the operator inside matchmate-observability. This deployment does not claim CoreDNS request metrics.

Grafana's dashboard and datasource sidecars search only matchmate-observability and use namespace-scoped RBAC. They must not list other namespaces' Secrets. During the initial transition from chart defaults, verify the new local RoleBinding and explicitly remove only the obsolete Grafana ClusterRoleBinding and ClusterRole. Automatic pruning stays off. The source-policy tests prevent returning to cluster-wide discovery.

The source validator permits only the approved chart dependency with a concrete version. Its values must reference the bootstrapped admin Secret and keep the three monitoring services private. A Kubernetes Secret object cannot bypass policy by being named Chart.yaml or values.yaml. The monitoring AppProject explicitly lists its permitted kinds.

Before rollout, build/lint/render the chart and review the rendered kinds. Argo CD uses server-side apply for CRD sizes and a manual first sync. Access dashboards through a private kubectl port-forward. Test backup and interruption recovery before relying on retained storage.
