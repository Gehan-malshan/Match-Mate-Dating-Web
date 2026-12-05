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
