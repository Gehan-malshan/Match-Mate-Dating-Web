variable "name" {
  type        = string
  description = "Unique staging cluster and worker prefix."
}

variable "kubernetes_version" {
  type        = string
  description = "EKS Kubernetes minor version in standard support."
}

variable "private_subnet_ids" {
  type        = list(string)
  description = "Private subnets in two availability zones."

  validation {
    condition     = length(var.private_subnet_ids) == 2
    error_message = "Provide two private subnet IDs."
  }
}

variable "public_access_cidrs" {
  type        = list(string)
  description = "Operator /32 CIDRs allowed to reach the public Kubernetes API endpoint."
}

variable "operator_principal_arn" {
  type        = string
  description = "Non-root IAM principal receiving bootstrap cluster-admin access."
}

variable "node_instance_types" {
  type        = list(string)
  description = "On-demand managed worker type."
}
variable "nat_gateway_ids" {
  description = "Private egress gateways that must exist before worker bootstrap."
  type        = list(string)
  default     = []
}

variable "spot_single_worker" {
  description = "Run a non-HA, single-zone managed Spot worker with one desired node."
  type        = bool
  default     = false
}
