variable "name" {
  description = "Prefix for network resource names."
  type        = string
}

variable "vpc_cidr" {
  description = "IPv4 CIDR for the staging VPC."
  type        = string
}

variable "public_subnet_cidrs" {
  description = "Public subnet CIDRs, one for each availability zone."
  type        = list(string)

  validation {
    condition     = length(var.public_subnet_cidrs) == 2
    error_message = "Provide exactly two public subnet CIDRs."
  }
}

variable "private_subnet_cidrs" {
  description = "Private subnet CIDRs, one for each availability zone."
  type        = list(string)

  validation {
    condition     = length(var.private_subnet_cidrs) == 2
    error_message = "Provide exactly two private subnet CIDRs."
  }
}

variable "database_subnet_cidrs" {
  description = "Isolated database subnet CIDRs, one per availability zone."
  type        = list(string)
  default     = []

  validation {
    condition     = length(var.database_subnet_cidrs) == 0 || length(var.database_subnet_cidrs) == 2
    error_message = "Provide zero or exactly two database subnet CIDRs."
  }
}

variable "enable_private_egress" {
  description = "Create one NAT gateway and default private route per availability zone."
  type        = bool
  default     = false
}

variable "nat_gateway_count" {
  description = "One gateway for non-HA staging, or two for same-zone egress."
  type        = number
  default     = 2
  validation {
    condition     = contains([1, 2], var.nat_gateway_count)
    error_message = "Use one or two NAT gateways."
  }
}
