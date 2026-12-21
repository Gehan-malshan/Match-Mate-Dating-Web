data "aws_iam_policy_document" "ec2_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

data "aws_caller_identity" "current" {}

# Verify the pinned image belongs to Canonical and matches the small x86 lab
# instance before Terraform can propose an EC2 launch.
data "aws_ami" "ubuntu" {
  owners = ["099720109477"]

  filter {
    name   = "image-id"
    values = [var.ami_id]
  }

  filter {
    name   = "architecture"
    values = ["x86_64"]
  }

  filter {
    name   = "root-device-type"
    values = ["ebs"]
  }

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
}

resource "aws_iam_role" "controller" {
  name               = "${var.name}-role"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume_role.json
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.controller.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "controller" {
  name = "${var.name}-profile"
  role = aws_iam_role.controller.name
}

resource "aws_security_group" "controller" {
  name_prefix = "${var.name}-"
  description = "Jenkins controller: no inbound traffic; outbound package and SSM access"
  vpc_id      = var.vpc_id

  # No inbound rules. The controller initiates SSH to the agent.

  egress {
    description = "HTTPS for SSM, package repositories, and Jenkins updates"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "HTTP for Ubuntu package mirrors"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  dynamic "egress" {
    for_each = var.agent_security_group_id == null ? [] : [var.agent_security_group_id]

    content {
      description     = "Private SSH to Jenkins build agent"
      from_port       = 22
      to_port         = 22
      protocol        = "tcp"
      security_groups = [egress.value]
    }
  }

  tags = {
    Name = "${var.name}-sg"
  }
}

resource "aws_instance" "controller" {
  ami                                  = data.aws_ami.ubuntu.id
  instance_type                        = var.instance_type
  subnet_id                            = var.public_subnet_id
  vpc_security_group_ids               = [aws_security_group.controller.id]
  iam_instance_profile                 = aws_iam_instance_profile.controller.name
  associate_public_ip_address          = true
  instance_initiated_shutdown_behavior = "stop"

  dynamic "instance_market_options" {
    for_each = var.use_spot ? [true] : []
    content {
      market_type = "spot"
      spot_options {
        spot_instance_type             = "persistent"
        instance_interruption_behavior = "stop"
      }
    }
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "disabled"
  }

  # CPU credits apply to T3 only; M7i-flex does not use this EC2 setting.
  dynamic "credit_specification" {
    for_each = startswith(var.instance_type, "t3.") ? [1] : []
    content {
      cpu_credits = "standard"
    }
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gib
    encrypted             = true
    delete_on_termination = !var.use_spot
  }

  lifecycle {
    # EC2 releases the auto-assigned public address when the instance stops.
    # Ignore that read-back drift so an unrelated plan preserves Jenkins home.
    ignore_changes = [associate_public_ip_address]

    precondition {
      condition     = !endswith(data.aws_caller_identity.current.arn, ":root")
      error_message = "Do not plan or create the Jenkins controller with the AWS account root identity."
    }
  }

  tags = {
    Name = var.name
  }

  # SSM must be authorized by the time the instance starts.
  depends_on = [aws_iam_role_policy_attachment.ssm]
}
