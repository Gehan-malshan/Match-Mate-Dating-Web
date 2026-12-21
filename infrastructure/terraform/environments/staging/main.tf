locals {
  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

module "network" {
  source = "../../modules/network"

  name                  = "matchmate-staging"
  vpc_cidr              = "10.40.0.0/16"
  public_subnet_cidrs   = ["10.40.0.0/24", "10.40.1.0/24"]
  private_subnet_cidrs  = ["10.40.10.0/24", "10.40.11.0/24"]
  database_subnet_cidrs = var.enable_postgres ? ["10.40.20.0/24", "10.40.21.0/24"] : []
  enable_private_egress = var.enable_eks
  nat_gateway_count     = var.spot_rebuild ? 1 : 2
}

module "postgres" {
  count  = var.enable_postgres ? 1 : 0
  source = "../../modules/postgres"

  name                     = "matchmate-staging-postgres"
  vpc_id                   = module.network.vpc_id
  database_subnet_ids      = module.network.database_subnet_ids
  enable_eks_client        = var.enable_eks
  client_security_group_id = try(module.eks[0].cluster_security_group_id, null)
  instance_class           = var.postgres_instance_class
  engine_version           = var.postgres_engine_version
  allocated_storage_gib    = var.postgres_allocated_storage_gib

  depends_on = [module.network]
}

module "eks" {
  count  = var.enable_eks ? 1 : 0
  source = "../../modules/eks"

  name                   = "matchmate-staging"
  kubernetes_version     = var.eks_kubernetes_version
  private_subnet_ids     = module.network.private_subnet_ids
  public_access_cidrs    = var.eks_public_access_cidrs
  operator_principal_arn = var.eks_operator_principal_arn
  node_instance_types    = [var.eks_node_instance_type]
  spot_single_worker     = var.spot_rebuild
  nat_gateway_ids        = module.network.nat_gateway_ids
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
    "workload-launcher",
  ])
}

# Off by default: setting up the controller consumes EC2, EBS, and public IPv4
# credits. Supply a reviewed AMI ID and explicitly enable it for a plan/apply.
module "jenkins_controller" {
  count  = var.enable_jenkins_controller ? 1 : 0
  source = "../../modules/jenkins-controller"

  name                    = "matchmate-staging-jenkins-controller"
  vpc_id                  = module.network.vpc_id
  public_subnet_id        = module.network.public_subnet_ids[0]
  ami_id                  = var.jenkins_controller_ami_id
  instance_type           = var.jenkins_controller_instance_type
  use_spot                = var.spot_rebuild
  root_volume_gib         = var.spot_rebuild ? 60 : 30
  agent_security_group_id = try(module.jenkins_agent[0].security_group_id, null)
}

# Off by default: a second EC2 instance, EBS volume, and public IPv4 consume
# additional Free Plan credits. The agent needs the controller to be enabled.
module "jenkins_agent" {
  count  = var.enable_jenkins_agent ? 1 : 0
  source = "../../modules/jenkins-agent"

  name             = "matchmate-staging-jenkins-agent"
  vpc_id           = module.network.vpc_id
  public_subnet_id = module.network.public_subnet_ids[0]
  ami_id           = var.jenkins_agent_ami_id
}

# The controller initiates SSH to the agent's private address. There is no
# public SSH rule and no Jenkins port 8080 ingress on the controller.
resource "aws_vpc_security_group_ingress_rule" "jenkins_controller_to_agent" {
  count = var.enable_jenkins_agent ? 1 : 0

  security_group_id            = module.jenkins_agent[0].security_group_id
  referenced_security_group_id = module.jenkins_controller[0].security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 22
  to_port                      = 22
  description                  = "Private SSH from Jenkins controller only"
}
