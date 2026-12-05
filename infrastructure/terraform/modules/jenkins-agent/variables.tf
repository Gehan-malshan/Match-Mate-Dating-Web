variable "name" {
  description = "Name used for the staging Jenkins agent resources."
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

variable "ami_id" {
  description = "Pinned, reviewed Ubuntu 24.04 amd64 EBS AMI ID."
  type        = string

  validation {
    condition     = can(regex("^ami-[0-9a-f]{8,17}$", var.ami_id))
    error_message = "ami_id must be a reviewed EC2 AMI ID."
  }
}

variable "instance_type" {
  description = "Free Plan eligible lab size; full pipeline capacity must be measured before use."
  type        = string
  default     = "t3.small"

  validation {
    condition     = var.instance_type == "t3.small"
    error_message = "The staging lab agent is limited to t3.small until cost and capacity are reviewed."
  }
}

variable "root_volume_gib" {
  description = "Encrypted gp3 root and workspace volume in GiB."
  type        = number
  default     = 30

  validation {
    condition     = var.root_volume_gib >= 20 && var.root_volume_gib <= 30
    error_message = "The staging lab agent root volume must be between 20 and 30 GiB."
  }
}
