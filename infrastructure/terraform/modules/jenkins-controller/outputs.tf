output "instance_id" {
  description = "Controller instance ID for Session Manager access."
  value       = aws_instance.controller.id
}

output "security_group_id" {
  description = "Controller security group ID."
  value       = aws_security_group.controller.id
}

output "iam_role_name" {
  description = "SSM-only controller role name."
  value       = aws_iam_role.controller.name
}
