output "vpc_id" {
  description = "ID of the staging VPC."
  value       = module.network.vpc_id
}

output "public_subnet_ids" {
  description = "IDs of the public subnets."
  value       = module.network.public_subnet_ids
}

output "private_subnet_ids" {
  description = "IDs of the private subnets."
  value       = module.network.private_subnet_ids
}

output "repository_urls" {
  description = "Staging ECR repository URLs."
  value       = module.registry.repository_urls
}

output "jenkins_controller_instance_id" {
  description = "Instance ID for SSM access, or null while the controller is disabled."
  value       = try(module.jenkins_controller[0].instance_id, null)
}

output "jenkins_agent_instance_id" {
  description = "Agent instance ID for Session Manager access, or null while disabled."
  value       = try(module.jenkins_agent[0].instance_id, null)
}
