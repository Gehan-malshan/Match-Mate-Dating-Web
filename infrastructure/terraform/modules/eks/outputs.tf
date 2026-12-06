output "cluster_name" {
  value       = aws_eks_cluster.this.name
  description = "EKS cluster name."
}

output "node_role_arn" {
  value       = aws_iam_role.node.arn
  description = "Private managed-worker IAM role ARN."
}
