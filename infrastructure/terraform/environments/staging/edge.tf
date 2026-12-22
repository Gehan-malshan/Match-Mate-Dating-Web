variable "park_website" {
  description = "Keep CloudFront and the private S3 site online without the backend API."
  type        = bool
  default     = false
}

module "edge" {
  count                    = var.enable_edge ? 1 : 0
  serve_traffic            = !var.park_website
  provision_origin         = var.enable_eks
  source                   = "../../modules/edge"
  name                     = "matchmate-staging"
  vpc_id                   = module.network.vpc_id
  private_subnet_ids       = module.network.private_subnet_ids
  worker_security_group_id = try(module.eks[0].cluster_security_group_id, null)
  worker_autoscaling_group = try(module.eks[0].worker_autoscaling_group, null)
}

output "website_url" {
  value = try(module.edge[0].website_url, null)
}

output "website_bucket" {
  value = try(module.edge[0].website_bucket, null)
}

output "website_distribution_id" {
  value = try(module.edge[0].distribution_id, null)
}
