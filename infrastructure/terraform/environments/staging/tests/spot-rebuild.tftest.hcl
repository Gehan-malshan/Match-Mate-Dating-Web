mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/test" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["ap-south-1a", "ap-south-1b"] }
  }
  mock_data "aws_partition" {
    defaults = { partition = "aws" }
  }
}

run "parked_edge" {
  command = plan
  module { source = "../../modules/edge" }
  variables {
    name                     = "matchmate-staging"
    vpc_id                   = "vpc-00000000000000001"
    private_subnet_ids       = ["subnet-00000000000000001", "subnet-00000000000000002"]
    worker_security_group_id = null
    worker_autoscaling_group = null
    provision_origin         = false
    serve_traffic            = false
  }
  assert {
    condition     = aws_cloudfront_distribution.web.enabled && length(aws_cloudfront_distribution.web.ordered_cache_behavior) == 1 && length(aws_lb.origin) == 0 && length(aws_cloudfront_vpc_origin.api) == 0 && length(aws_autoscaling_attachment.gateway) == 0
    error_message = "Keep the website and asset route available while removing the private API origin."
  }
}

run "single_nat" {
  command = plan
  module { source = "../../modules/network" }
  variables {
    name                  = "matchmate-test"
    vpc_cidr              = "10.40.0.0/16"
    public_subnet_cidrs   = ["10.40.0.0/24", "10.40.1.0/24"]
    private_subnet_cidrs  = ["10.40.10.0/24", "10.40.11.0/24"]
    database_subnet_cidrs = ["10.40.20.0/24", "10.40.21.0/24"]
    enable_private_egress = true
    nat_gateway_count     = 1
  }
  assert {
    condition     = length(aws_nat_gateway.this) == 1 && length(aws_eip.nat) == 1
    error_message = "The non-HA network must create only one NAT gateway and EIP."
  }
  assert {
    condition     = length(aws_route.private_internet) == 2 && length(aws_subnet.database) == 2
    error_message = "Both private subnets need egress and RDS still needs two isolated subnets."
  }
}

run "single_spot_worker" {
  command = plan
  module { source = "../../modules/eks" }
  variables {
    name                   = "matchmate-test"
    kubernetes_version     = "1.36"
    private_subnet_ids     = ["subnet-00000000000000001", "subnet-00000000000000002"]
    public_access_cidrs    = ["192.0.2.1/32"]
    operator_principal_arn = "arn:aws:iam::123456789012:user/test"
    node_instance_types    = ["m7i-flex.large"]
    nat_gateway_ids        = ["nat-00000000000000001"]
    spot_single_worker     = true
  }
  assert {
    condition     = aws_eks_node_group.this.capacity_type == "SPOT" && aws_eks_node_group.this.scaling_config[0].desired_size == 1
    error_message = "The rebuild must use one desired Spot worker."
  }
  assert {
    condition     = length(aws_eks_node_group.this.subnet_ids) == 1 && length(aws_eks_cluster.this.vpc_config[0].subnet_ids) == 2
    error_message = "Workers stay in one EBS zone while the control plane retains two subnets."
  }
  assert {
    condition     = jsondecode(aws_eks_addon.vpc_cni.configuration_values).env.ENABLE_PREFIX_DELEGATION == "true" && strcontains(base64decode(aws_launch_template.node.user_data), "maxPods: 58")
    error_message = "The single worker must support enough pod addresses for the platform and services."
  }
}
