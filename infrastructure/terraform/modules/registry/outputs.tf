output "repository_urls" {
  description = "Private ECR URLs for the image publishing pipeline."
  value = {
    for name, repository in aws_ecr_repository.service :
    name => repository.repository_url
  }
}
