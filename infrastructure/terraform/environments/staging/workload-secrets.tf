locals {
  workload_database_services = toset([
    "account", "event", "booking", "payment", "matchmaking", "notification", "moderation",
  ])
  workload_database_identities = {
    for identity in setproduct(local.workload_database_services, toset(["app", "migrate"])) :
    "${identity[0]}-${identity[1]}" => {
      service = identity[0]
      kind    = identity[1]
    }
  }
}

# These data sources read secret metadata only. Secret values never enter Terraform state.
data "aws_secretsmanager_secret" "workload_database" {
  for_each = var.enable_eks && var.enable_postgres ? local.workload_database_identities : {}
  name     = "matchmate/staging/${each.value.service}/database/${each.value.kind}"
}

data "aws_iam_policy_document" "workload_pod_assume" {
  for_each = local.workload_database_identities
  statement {
    actions = ["sts:AssumeRole", "sts:TagSession"]
    principals {
      type        = "Service"
      identifiers = ["pods.eks.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:RequestTag/kubernetes-namespace"
      values   = ["matchmate-${each.value.service}"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:RequestTag/kubernetes-service-account"
      values   = ["${each.value.service}-${each.value.kind}"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:RequestTag/eks-cluster-name"
      values   = ["matchmate-staging"]
    }
  }
}

data "aws_iam_policy_document" "workload_database_read" {
  for_each = data.aws_secretsmanager_secret.workload_database
  statement {
    sid       = "ReadOwnDatabaseCredential"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = [each.value.arn]
  }
}

resource "aws_iam_role" "workload_database" {
  for_each           = data.aws_secretsmanager_secret.workload_database
  name               = "matchmate-staging-${each.key}-db"
  assume_role_policy = data.aws_iam_policy_document.workload_pod_assume[each.key].json
}

resource "aws_iam_role_policy" "workload_database_read" {
  for_each = data.aws_secretsmanager_secret.workload_database
  name     = "read-own-database-secret"
  role     = aws_iam_role.workload_database[each.key].id
  policy   = data.aws_iam_policy_document.workload_database_read[each.key].json
}

resource "aws_eks_pod_identity_association" "workload_database" {
  for_each        = data.aws_secretsmanager_secret.workload_database
  cluster_name    = module.eks[0].cluster_name
  namespace       = "matchmate-${local.workload_database_identities[each.key].service}"
  service_account = "${local.workload_database_identities[each.key].service}-${local.workload_database_identities[each.key].kind}"
  role_arn        = aws_iam_role.workload_database[each.key].arn

  depends_on = [aws_iam_role_policy.workload_database_read]
}

resource "aws_eks_addon" "secrets_store_provider" {
  count                       = var.enable_eks ? 1 : 0
  cluster_name                = module.eks[0].cluster_name
  addon_name                  = "aws-secrets-store-csi-driver-provider"
  addon_version               = "v3.2.0-eksbuild.1"
  resolve_conflicts_on_create = "OVERWRITE"
}
