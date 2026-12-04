# ECR scanning is a singleton setting for this AWS account and region.
# Limit scan-on-push to MatchMate staging repositories; other repositories
# retain the Basic/manual behavior unless separately configured.
resource "aws_ecr_registry_scanning_configuration" "matchmate" {
  scan_type = "BASIC"

  rule {
    scan_frequency = "SCAN_ON_PUSH"

    repository_filter {
      filter      = "matchmate/staging/*"
      filter_type = "WILDCARD"
    }
  }
}
