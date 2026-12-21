# Applied, non-secret staging choices. Keep these values in Git so a fresh
# checkout cannot plan deletion of the deployed Jenkins/EKS resources merely
# because its operator-local terraform.tfvars is absent.
aws_region                       = "ap-south-1"
project_name                     = "MatchMate"
environment                      = "staging"
enable_jenkins_controller        = true
jenkins_controller_ami_id        = "ami-09f2a499503f06242"
jenkins_controller_instance_type = "m7i-flex.large"
spot_rebuild                     = true
enable_edge                      = true
enable_jenkins_agent             = false
enable_eks                       = true
enable_postgres                  = true
eks_kubernetes_version           = "1.36"
eks_node_instance_type           = "m7i-flex.large"

# Keep eks_operator_principal_arn and eks_public_access_cidrs in an ignored
# terraform.tfvars or an approved secret/configuration store. Missing values
# deliberately make a fresh-checkout plan fail before any infrastructure change.
