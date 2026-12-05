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

# Off by default: setting up the controller consumes EC2, EBS, and public IPv4
# credits. Supply a reviewed AMI ID and explicitly enable it for a plan/apply.
module "jenkins_controller" {
  count  = var.enable_jenkins_controller ? 1 : 0
  source = "../../modules/jenkins-controller"

  name             = "matchmate-staging-jenkins-controller"
  vpc_id           = module.network.vpc_id
  public_subnet_id = module.network.public_subnet_ids[0]
  ami_id           = var.jenkins_controller_ami_id
}
