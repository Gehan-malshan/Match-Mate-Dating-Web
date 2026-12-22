# Only protected-main code can obtain this short-lived trigger role.
resource "aws_ssm_document" "queue_main_release" {
  name            = "MatchMate-QueueMainRelease"
  document_type   = "Command"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Queue only the trusted MatchMate main Jenkins job"
    mainSteps = [{
      action = "aws:runShellScript"
      name   = "QueueMainRelease"
      inputs = {
        timeoutSeconds = "120"
        runCommand = [
          "set -eu",
          "java -jar /usr/local/lib/matchmate/jenkins-cli.jar -s http://127.0.0.1:18088/ -auth @/root/matchmate-jenkins-cli.auth build matchmate-ecr-publish"
        ]
      }
    }]
  })
}

resource "aws_ssm_parameter" "jenkins_instance_id" {
  count = var.enable_jenkins_controller || var.park_website ? 1 : 0
  name  = "/matchmate/staging/jenkins/instance-id"
  type  = "String"
  value = var.park_website ? "offline" : module.jenkins_controller[0].instance_id
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

resource "aws_iam_role" "github_jenkins_trigger" {
  name = "matchmate-staging-github-jenkins-trigger"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = { StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        "token.actions.githubusercontent.com:sub" = "repo:Gehan-malshan@203972479/Match-Mate-Dating-Web@1347733455:ref:refs/heads/main"
      } }
    }]
  })
}

resource "aws_iam_role_policy" "github_jenkins_trigger" {
  count = var.enable_jenkins_controller || var.park_website ? 1 : 0
  name  = "trigger-private-main-pipeline"
  role  = aws_iam_role.github_jenkins_trigger.id
  policy = var.park_website ? jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "ssm:GetParameter"
      Resource = aws_ssm_parameter.jenkins_instance_id[0].arn
    }]
    }) : jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "ssm:SendCommand"
      Resource = [
        aws_ssm_document.queue_main_release.arn,
        "arn:aws:ec2:${var.aws_region}:821058455182:instance/${module.jenkins_controller[0].instance_id}"
      ]
      }, {
      Effect   = "Allow"
      Action   = "ssm:GetParameter"
      Resource = aws_ssm_parameter.jenkins_instance_id[0].arn
      }, {
      Effect   = "Allow"
      Action   = "ssm:GetCommandInvocation"
      Resource = "*"
    }]
  })
}

resource "aws_iam_role_policy" "jenkins_web_publish" {
  count = var.enable_edge && var.enable_jenkins_controller ? 1 : 0
  name  = "publish-private-staging-web"
  role  = module.jenkins_controller[0].iam_role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:GetBucketLocation", "s3:ListBucket"]
      Resource = "arn:aws:s3:::${module.edge[0].website_bucket}"
      }, {
      Effect   = "Allow"
      Action   = "s3:PutObject"
      Resource = "arn:aws:s3:::${module.edge[0].website_bucket}/*"
    }]
  })
}
