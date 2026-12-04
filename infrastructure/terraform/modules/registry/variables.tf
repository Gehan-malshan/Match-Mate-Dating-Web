variable "prefix" {
  description = "Private ECR repository path prefix, such as matchmate/staging."
  type        = string
}

variable "repository_names" {
  description = "Deployable service image names."
  type        = set(string)

  validation {
    condition     = length(var.repository_names) > 0 && alltrue([for name in var.repository_names : can(regex("^[a-z0-9][a-z0-9._-]*$", name))])
    error_message = "Provide at least one lowercase service name containing only letters, digits, periods, underscores, or hyphens."
  }
}
