# Deployment metadata

staging.json contains nonsecret Terraform output values used by the trusted Jenkins frontend publisher. Refresh it through a reviewed change when recreating the website. The backend ConfigMap must allow the same HTTPS website origin. Secrets remain in AWS Secrets Manager.
