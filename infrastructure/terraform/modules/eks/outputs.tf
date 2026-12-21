output "cluster_name" {
  value       = aws_eks_cluster.this.name
  description = "EKS cluster name."
}

output "worker_autoscaling_group" {
  description = "Managed node ASG for automatic private ALB target registration."
  value       = aws_eks_node_group.this.resources[0].autoscaling_groups[0].name
}

output "node_role_arn" {
  value       = aws_iam_role.node.arn
  description = "Private managed-worker IAM role ARN."
}

output "cluster_security_group_id" {
  description = "Security group attached to EKS private workers."
  value       = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id
}
