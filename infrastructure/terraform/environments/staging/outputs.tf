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
