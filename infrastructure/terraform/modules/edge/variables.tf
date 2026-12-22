variable "name" { type = string }
variable "vpc_id" { type = string }
variable "private_subnet_ids" { type = list(string) }
variable "worker_security_group_id" { type = string }
variable "worker_autoscaling_group" { type = string }
variable "provision_origin" {
  type    = bool
  default = true
}
variable "serve_traffic" {
  type    = bool
  default = true
  validation {
    condition     = !var.serve_traffic || var.provision_origin
    error_message = "A serving distribution requires its private origin."
  }
}
