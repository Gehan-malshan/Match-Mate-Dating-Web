output "endpoint" {
  description = "Private hostname and port."
  value       = aws_db_instance.this.endpoint
}

output "instance_identifier" {
  description = "RDS instance identifier."
  value       = aws_db_instance.this.identifier
}

output "master_secret_arn" {
  description = "ARN of RDS-managed master password in Secrets Manager."
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "security_group_id" {
  description = "Database security group ID."
  value       = aws_security_group.this.id
}
