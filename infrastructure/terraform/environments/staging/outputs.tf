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

output "jenkins_controller_security_group_id" {
  description = "Controller security group for the controlled database bootstrap tunnel."
  value       = try(module.jenkins_controller[0].security_group_id, null)
}

output "jenkins_agent_instance_id" {
  description = "Agent instance ID for Session Manager access, or null while disabled."
  value       = try(module.jenkins_agent[0].instance_id, null)
}

output "eks_cluster_name" {
  description = "Staging EKS cluster name, or null while disabled."
  value       = try(module.eks[0].cluster_name, null)
}

output "eks_node_role_arn" {
  description = "Managed node role ARN, or null while disabled."
  value       = try(module.eks[0].node_role_arn, null)
}

output "postgres_endpoint" {
  description = "Private RDS PostgreSQL endpoint, or null while disabled."
  value       = try(module.postgres[0].endpoint, null)
}

output "postgres_master_secret_arn" {
  description = "RDS-managed master secret ARN; never contains the secret value."
  value       = try(module.postgres[0].master_secret_arn, null)
}
