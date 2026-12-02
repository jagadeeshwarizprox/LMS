output "vpc_id" {
  value = aws_vpc.this.id
}

output "vpc_cidr" {
  value = aws_vpc.this.cidr_block
}

output "public_subnet_ids" {
  value = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  value = aws_subnet.private[*].id
}

# Where application workloads (API task, Ollama, EFS mount targets) go:
# private subnets when there is a NAT gateway, public subnets otherwise.
output "app_subnet_ids" {
  value = var.enable_nat_gateway ? aws_subnet.private[*].id : aws_subnet.public[*].id
}

output "app_assign_public_ip" {
  description = "Whether workloads need a public IP to reach the internet (no NAT)."
  value       = !var.enable_nat_gateway
}

output "nat_public_ip" {
  description = "Outbound IP of everything behind the NAT gateway. Allow-list this in MongoDB Atlas. Empty when NAT is off."
  value       = var.enable_nat_gateway ? aws_eip.nat[0].public_ip : ""
}
