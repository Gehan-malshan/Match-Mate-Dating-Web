variable "aws_region" {
  description = "AWS region selected and costed for the staging lab."
  type        = string
}

variable "project_name" {
  description = "Project tag applied to future resources."
  type        = string
  default     = "MatchMate"
}

variable "environment" {
  description = "Environment tag applied to future resources."
  type        = string
  default     = "staging"
}

variable "enable_jenkins_controller" {
  description = "Explicitly opt in to the Phase 1 EC2 controller and its ongoing resource usage."
  type        = bool
  default     = false
}

variable "jenkins_controller_ami_id" {
  description = "Reviewed Ubuntu 24.04 amd64 EBS AMI ID in ap-south-1; set in ignored terraform.tfvars."
  type        = string
  default     = ""
}

variable "jenkins_controller_instance_type" {
  description = "Reviewed EC2 size for the staging Jenkins controller; select m7i-flex.large for the single-host lab."
  type        = string
  default     = "t3.small"
}

variable "enable_jenkins_agent" {
  description = "Explicitly opt in to a separate staging build agent and its EC2/EBS/public IPv4 usage. Requires the controller."
  type        = bool
  default     = false
}

variable "jenkins_agent_ami_id" {
  description = "Reviewed Ubuntu 24.04 amd64 EBS AMI ID in ap-south-1; set in ignored terraform.tfvars when enabling the agent."
  type        = string
  default     = ""
}

variable "enable_eks" {
  description = "Opt in to the staging EKS cluster, private workers, and two NAT gateways."
  type        = bool
  default     = false
}

variable "enable_postgres" {
  description = "Opt in to a private Single-AZ PostgreSQL DB instance allowed by AWS Free Plan. The database can be retained while EKS is disabled."
  type        = bool
  default     = false
}

variable "postgres_instance_class" {
  description = "Orderable ARM Graviton RDS micro class allowed by AWS Free Plan in ap-south-1."
  type        = string
  default     = "db.t4g.micro"
}

variable "postgres_engine_version" {
  description = "Reviewed PostgreSQL engine version."
  type        = string
  default     = "17.12"
}

variable "postgres_allocated_storage_gib" {
  description = "Encrypted gp2 storage in GiB."
  type        = number
  default     = 20
}

variable "eks_kubernetes_version" {
  description = "EKS version in standard support in ap-south-1; review before apply."
  type        = string
  default     = "1.36"
}

variable "eks_node_instance_type" {
  description = "On-demand worker instance type; review capacity and cost before apply."
  type        = string
  default     = "m7i-flex.large"
}

variable "eks_public_access_cidrs" {
  description = "Explicit operator IPv4 /32 CIDRs for the public Kubernetes API endpoint. Required when EKS is enabled."
  type        = list(string)
  default     = []

  validation {
    condition     = !var.enable_eks || (length(var.eks_public_access_cidrs) > 0 && alltrue([for c in var.eks_public_access_cidrs : can(cidrhost(c, 0)) && endswith(c, "/32")]))
    error_message = "When EKS is enabled, provide at least one operator IPv4 /32 CIDR."
  }
}

variable "eks_operator_principal_arn" {
  description = "Non-root IAM user or role granted staging cluster-admin bootstrap access. Required when EKS is enabled."
  type        = string
  default     = ""

  validation {
    condition     = !var.enable_eks || can(regex("^arn:aws:iam::[0-9]{12}:(user|role)/", var.eks_operator_principal_arn))
    error_message = "When EKS is enabled, provide a non-root IAM user or role ARN."
  }
}

variable "spot_rebuild" {
  description = "Owner-approved non-HA rebuild using Spot EC2 and one NAT gateway."
  type        = bool
  default     = false
}

variable "enable_edge" {
  description = "Deploy private ALB and same-origin CloudFront/S3 website after EKS is ready."
  type        = bool
  default     = false
  validation {
    condition     = !var.enable_edge || var.park_website || var.enable_eks
    error_message = "The private edge requires EKS."
  }
}
