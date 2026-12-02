output "instance_id" {
  value = aws_instance.ollama.id
}

output "private_ip" {
  value = aws_instance.ollama.private_ip
}

output "ollama_url" {
  description = "What the API's OLLAMA_URL is set to."
  value       = "http://${aws_instance.ollama.private_ip}:11434"
}

output "security_group_id" {
  value = aws_security_group.ollama.id
}
