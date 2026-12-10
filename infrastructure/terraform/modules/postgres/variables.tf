variable "name" {
  description = "RDS instance identifier and naming prefix."
  type        = string
}

variable "vpc_id" {
  description = "VPC containing EKS workers and database subnets."
  type        = string
}

variable "database_subnet_ids" {
  description = "Exactly two isolated subnets in different availability zones."
  type        = list(string)

  validation {
    condition     = length(var.database_subnet_ids) == 2
    error_message = "RDS DB subnet group requires two database subnets in distinct availability zones."
  }
}

variable "client_security_group_id" {
  description = "EKS worker security group allowed to connect to PostgreSQL when EKS client access is configured."
  type        = string
  default     = null
}

variable "enable_eks_client" {
  description = "Create the PostgreSQL ingress rule for the EKS worker security group."
  type        = bool
  default     = false
}

variable "instance_class" {
  description = "RDS micro class allowed by the Free Plan."
  type        = string
}

variable "engine_version" {
  description = "Pinned PostgreSQL version."
  type        = string
}

variable "allocated_storage_gib" {
  description = "Initial gp2 storage in GiB."
  type        = number
}
