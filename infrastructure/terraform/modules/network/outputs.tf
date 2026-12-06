output "vpc_id" {
  description = "ID of the staging VPC."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "IDs of the two public subnets."
  value       = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  description = "IDs of the two private subnets."
  value       = aws_subnet.private[*].id
}

output "database_subnet_ids" {
  description = "IDs of isolated database subnets."
  value       = aws_subnet.database[*].id
}

output "availability_zones" {
  description = "Selected availability zones, ordered by subnet index."
  value       = local.azs
}

output "nat_gateway_ids" {
  description = "NAT gateway IDs, empty when private egress is disabled."
  value       = aws_nat_gateway.this[*].id
}
