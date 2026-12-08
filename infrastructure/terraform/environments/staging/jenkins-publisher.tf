# The staging controller and its Docker agent share one trusted host.
resource "aws_iam_role_policy" "jenkins_ecr_publish" {
  count = var.enable_jenkins_controller ? 1 : 0
  name  = "matchmate-staging-ecr-publish"
  role  = module.jenkins_controller[0].iam_role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ecr:GetAuthorizationToken"]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:CompleteLayerUpload",
          "ecr:DescribeImages",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart",
        ]
        Resource = module.registry.repository_arns
      },
    ]
  })
}
