resource "aws_secretsmanager_secret" "workload_runtime" {
  for_each                = var.enable_postgres ? local.workload_database_services : toset([])
  name                    = "matchmate/staging/${each.key}/runtime"
  description             = "Runtime settings for the ${each.key} application identity. Values managed outside Terraform."
  recovery_window_in_days = 30

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_iam_role_policy" "workload_runtime_read" {
  for_each = var.enable_eks ? aws_secretsmanager_secret.workload_runtime : {}
  name     = "read-own-runtime-secret"
  role     = aws_iam_role.workload_database["${each.key}-app"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
      Resource = each.value.arn
    }]
  })
}
