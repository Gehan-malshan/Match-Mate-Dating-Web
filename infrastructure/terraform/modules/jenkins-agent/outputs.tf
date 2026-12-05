output "instance_id" {
  description = "Agent instance ID for Session Manager access."
  value       = aws_instance.agent.id
}

output "security_group_id" {
  description = "Agent security group ID for private controller ingress."
  value       = aws_security_group.agent.id
}

output "iam_role_name" {
  description = "SSM-only agent role name."
  value       = aws_iam_role.agent.name
}
