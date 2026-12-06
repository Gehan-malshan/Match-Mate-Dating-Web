output "cluster_name" {
  value       = aws_eks_cluster.this.name
  description = "EKS cluster name."
}

output "node_role_arn" {
  value       = aws_iam_role.node.arn
  description = "Private managed-worker IAM role ARN."
}

output "cluster_security_group_id" {
  description = "Security group attached to EKS private workers."
  value       = aws_eks_cluster.this.vpc_config[0].cluster_security_group_id
}
