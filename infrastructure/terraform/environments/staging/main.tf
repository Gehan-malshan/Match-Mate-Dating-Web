locals {
  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

module "network" {
  source = "../../modules/network"

  name                 = "matchmate-staging"
  vpc_cidr             = "10.40.0.0/16"
  public_subnet_cidrs  = ["10.40.0.0/24", "10.40.1.0/24"]
  private_subnet_cidrs = ["10.40.10.0/24", "10.40.11.0/24"]
}

module "registry" {
  source = "../../modules/registry"

  prefix = "matchmate/staging"

  repository_names = toset([
    "account-service",
    "event-service",
    "booking-service",
    "payment-service",
    "matchmaking-service",
    "notification-service",
    "moderation-service",
    "graphql-gateway",
  ])
}
