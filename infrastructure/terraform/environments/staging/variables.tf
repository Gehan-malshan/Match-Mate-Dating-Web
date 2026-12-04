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
