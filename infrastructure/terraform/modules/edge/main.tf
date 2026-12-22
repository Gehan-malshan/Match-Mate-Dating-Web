data "aws_caller_identity" "current" {}
data "aws_cloudfront_cache_policy" "disabled" { name = "Managed-CachingDisabled" }
data "aws_cloudfront_cache_policy" "optimized" { name = "Managed-CachingOptimized" }
data "aws_cloudfront_origin_request_policy" "api" { name = "Managed-AllViewerExceptHostHeader" }

resource "aws_s3_bucket" "web" {
  bucket = "${var.name}-web-${data.aws_caller_identity.current.account_id}"
}
resource "aws_s3_bucket_public_access_block" "web" {
  bucket                  = aws_s3_bucket.web.id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "web" {
  bucket = aws_s3_bucket.web.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  bucket = aws_s3_bucket.web.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "${var.name}-web"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}
resource "aws_security_group" "origin" {
  count       = var.provision_origin ? 1 : 0
  name_prefix = "${var.name}-private-origin-"
  description = "Private ALB reached only by CloudFront VPC origins"
  vpc_id      = var.vpc_id
}
resource "aws_vpc_security_group_egress_rule" "origin_to_gateway" {
  count                        = var.provision_origin ? 1 : 0
  security_group_id            = aws_security_group.origin[0].id
  referenced_security_group_id = var.worker_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 30080
  to_port                      = 30080
}
resource "aws_vpc_security_group_ingress_rule" "gateway_from_origin" {
  count                        = var.provision_origin ? 1 : 0
  security_group_id            = var.worker_security_group_id
  referenced_security_group_id = aws_security_group.origin[0].id
  ip_protocol                  = "tcp"
  from_port                    = 30080
  to_port                      = 30080
}
resource "aws_lb" "origin" {
  count              = var.provision_origin ? 1 : 0
  name               = "${var.name}-origin"
  internal           = true
  load_balancer_type = "application"
  security_groups    = [aws_security_group.origin[0].id]
  subnets            = var.private_subnet_ids
}
resource "aws_lb_target_group" "gateway" {
  count                = var.provision_origin ? 1 : 0
  name                 = "${var.name}-graphql"
  vpc_id               = var.vpc_id
  protocol             = "HTTP"
  port                 = 30080
  target_type          = "instance"
  deregistration_delay = 30
  health_check {
    path                = "/health/live"
    matcher             = "200-399"
    healthy_threshold   = 2
    unhealthy_threshold = 3
    interval            = 15
  }
}
resource "aws_autoscaling_attachment" "gateway" {
  count                  = var.provision_origin ? 1 : 0
  autoscaling_group_name = var.worker_autoscaling_group
  lb_target_group_arn    = aws_lb_target_group.gateway[0].arn
}
resource "aws_lb_listener" "http" {
  count             = var.provision_origin ? 1 : 0
  load_balancer_arn = aws_lb.origin[0].arn
  port              = 80
  protocol          = "HTTP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.gateway[0].arn
  }
}
resource "aws_cloudfront_vpc_origin" "api" {
  count = var.provision_origin ? 1 : 0
  vpc_origin_endpoint_config {
    name                   = "${var.name}-api"
    arn                    = aws_lb.origin[0].arn
    http_port              = 80
    https_port             = 443
    origin_protocol_policy = "http-only"
    origin_ssl_protocols {
      items    = ["TLSv1.2"]
      quantity = 1
    }
  }
  depends_on = [aws_lb_listener.http]
}
data "aws_security_group" "cloudfront" {
  count = var.provision_origin ? 1 : 0
  filter {
    name   = "vpc-id"
    values = [var.vpc_id]
  }
  filter {
    name   = "group-name"
    values = ["CloudFront-VPCOrigins-Service-SG*"]
  }
  depends_on = [aws_cloudfront_vpc_origin.api]
}
resource "aws_vpc_security_group_ingress_rule" "origin_from_cloudfront" {
  count                        = var.provision_origin ? 1 : 0
  security_group_id            = aws_security_group.origin[0].id
  referenced_security_group_id = data.aws_security_group.cloudfront[0].id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}
resource "aws_cloudfront_function" "spa" {
  name    = "${var.name}-spa"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-JS
    function handler(event) {
      var request = event.request;
      var path = request.uri;
      if (path !== '/graphql' && path.indexOf('/auth/') !== 0 &&
          path.indexOf('/media/') !== 0 && path.indexOf('/api/') !== 0 &&
          path.indexOf('/assets/') !== 0 && path.split('/').pop().indexOf('.') < 0) {
        request.uri = '/index.html';
      }
      return request;
    }
  JS
}
resource "aws_cloudfront_distribution" "web" {
  enabled             = var.serve_traffic
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  comment             = "MatchMate non-HA staging"
  price_class         = "PriceClass_200"

  origin {
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_id                = "web"
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }
  dynamic "origin" {
    for_each = var.serve_traffic ? [1] : []
    content {
      domain_name = aws_lb.origin[0].dns_name
      origin_id   = "api"
      vpc_origin_config { vpc_origin_id = aws_cloudfront_vpc_origin.api[0].id }
    }
  }
  default_cache_behavior {
    target_origin_id       = "web"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = data.aws_cloudfront_cache_policy.disabled.id
    compress               = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa.arn
    }
  }
  ordered_cache_behavior {
    path_pattern           = "/assets/*"
    target_origin_id       = "web"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id
    compress               = true
  }
  dynamic "ordered_cache_behavior" {
    for_each = var.serve_traffic ? ["/graphql", "/auth/*", "/media/*"] : []
    content {
      path_pattern             = ordered_cache_behavior.value
      target_origin_id         = "api"
      viewer_protocol_policy   = "https-only"
      allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
      cached_methods           = ["GET", "HEAD"]
      cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
      origin_request_policy_id = data.aws_cloudfront_origin_request_policy.api.id
      compress                 = true
    }
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate { cloudfront_default_certificate = true }
}
resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "CloudFrontOnly"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.web.arn}/*"
      Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.web.arn } }
      }, {
      Sid       = "RequireTLS"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.web.arn, "${aws_s3_bucket.web.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}
