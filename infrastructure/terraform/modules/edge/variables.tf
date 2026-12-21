variable "name" { type = string }
variable "vpc_id" { type = string }
variable "private_subnet_ids" { type = list(string) }
variable "worker_security_group_id" { type = string }
variable "worker_autoscaling_group" { type = string }
