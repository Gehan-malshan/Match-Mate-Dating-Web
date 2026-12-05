variable "name" {
  description = "Name used for the staging Jenkins controller resources."
  type        = string
}

variable "vpc_id" {
  description = "Existing staging VPC ID."
  type        = string
}

variable "public_subnet_id" {
  description = "Existing public subnet with an internet-gateway route."
  type        = string
}

variable "agent_security_group_id" {
  description = "Optional build-agent security group allowed as a private SSH egress destination."
  type        = string
  default     = null
}

variable "ami_id" {
  description = "Reviewed Ubuntu 24.04 amd64 EBS AMI ID for the deployment region. Pin this in ignored terraform.tfvars."
  type        = string

  validation {
    condition     = can(regex("^ami-[0-9a-f]{8,17}$", var.ami_id))
    error_message = "ami_id must be a reviewed EC2 AMI ID."
  }
}

variable "instance_type" {
  description = "Reviewed Free Plan eligible controller size; m7i-flex.large also hosts the local lab agent."
  type        = string
  default     = "t3.small"

  validation {
    condition     = contains(["t3.small", "m7i-flex.large"], var.instance_type)
    error_message = "Controller size must be a reviewed t3.small or m7i-flex.large."
  }
}

variable "root_volume_gib" {
  description = "Encrypted gp3 root volume size in GiB."
  type        = number
  default     = 30

  validation {
    condition     = var.root_volume_gib >= 20 && var.root_volume_gib <= 30
    error_message = "Phase 1 root volume must be between 20 and 30 GiB."
  }
}
