locals {
  runtime_state_bucket_arn = "arn:aws:s3:::aws-order-platform-tfstate-992382645171-ap-south-1"
  runtime_reader_roles = {
    plan   = aws_iam_role.github_runtime_plan.name
    deploy = aws_iam_role.github_runtime_deploy.name
  }

  runtime_read_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "LocateStateBucket"
        Effect   = "Allow"
        Action   = ["s3:GetBucketLocation", "s3:ListBucket"]
        Resource = local.runtime_state_bucket_arn
      },
      {
        Sid    = "ReadOnlyRequiredCurrentState"
        Effect = "Allow"
        Action = "s3:GetObject"
        Resource = [
          "${local.runtime_state_bucket_arn}/foundation/terraform.tfstate",
          "${local.runtime_state_bucket_arn}/data/terraform.tfstate",
          "${local.runtime_state_bucket_arn}/runtime/terraform.tfstate"
        ]
      },
      {
        Sid      = "LockOnlyRuntimeState"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${local.runtime_state_bucket_arn}/runtime/terraform.tfstate.tflock"
      },
      {
        Sid    = "InspectRegionalRuntime"
        Effect = "Allow"
        Action = [
          "ec2:DescribeAddresses",
          "ec2:DescribeAvailabilityZones",
          "ec2:DescribeNetworkInterfaces",
          "ec2:DescribeSecurityGroups",
          "ec2:DescribeSubnets",
          "ec2:DescribeVpcs",
          "ecs:DescribeClusters",
          "ecs:DescribeServices",
          "ecs:DescribeTaskDefinition",
          "ecs:DescribeTasks",
          "ecs:ListTasks",
          "ecs:ListTagsForResource",
          "elasticloadbalancing:DescribeListenerAttributes",
          "elasticloadbalancing:DescribeListenerCertificates",
          "elasticloadbalancing:DescribeListeners",
          "elasticloadbalancing:DescribeLoadBalancerAttributes",
          "elasticloadbalancing:DescribeLoadBalancers",
          "elasticloadbalancing:DescribeRules",
          "elasticloadbalancing:DescribeTags",
          "elasticloadbalancing:DescribeTargetGroupAttributes",
          "elasticloadbalancing:DescribeTargetGroups",
          "elasticloadbalancing:DescribeTargetHealth",
          "logs:DescribeLogGroups",
          "rds:DescribeDBInstances",
          "rds:DescribeDBInstanceAutomatedBackups",
          "rds:DescribeDBEngineVersions",
          "rds:DescribeDBParameterGroups",
          "rds:DescribeDBSnapshots",
          "rds:DescribeDBSubnetGroups",
          "rds:ListTagsForResource"
        ]
        Resource = "*"
        Condition = {
          StringEquals = { "aws:RequestedRegion" = "ap-south-1" }
        }
      },
      {
        Sid      = "InspectPublishedImage"
        Effect   = "Allow"
        Action   = ["ecr:DescribeImages", "ecr:BatchGetImage"]
        Resource = "arn:aws:ecr:ap-south-1:992382645171:repository/order-platform-phase4-api"
      },
      {
        Sid      = "InspectOriginCertificate"
        Effect   = "Allow"
        Action   = "acm:DescribeCertificate"
        Resource = "arn:aws:acm:ap-south-1:992382645171:certificate/53875af6-8342-48b1-aa80-e9f61a38f8e7"
      },
      {
        Sid      = "InspectRuntimeDatabaseSecretMetadata"
        Effect   = "Allow"
        Action   = "secretsmanager:DescribeSecret"
        Resource = "arn:aws:secretsmanager:ap-south-1:992382645171:secret:rds!db-*"
      },
      {
        Sid    = "InspectRuntimeLogTags"
        Effect = "Allow"
        Action = ["logs:ListTagsForResource", "logs:ListTagsLogGroup"]
        Resource = flatten([
          for name in ["api", "worker", "publisher", "migrations"] : [
            "arn:aws:logs:ap-south-1:992382645171:log-group:/aws/order-platform/phase9/${name}",
            "arn:aws:logs:ap-south-1:992382645171:log-group:/aws/order-platform/phase9/${name}:*"
          ]
        ])
      }
    ]
  })
}

resource "aws_iam_policy" "runtime_read" {
  name        = "order-platform-runtime-read"
  description = "Inspect Mumbai runtime and read exact state objects with runtime-only locking"
  policy      = local.runtime_read_policy
}

resource "aws_iam_role_policy_attachment" "runtime_read" {
  for_each   = local.runtime_reader_roles
  role       = each.value
  policy_arn = aws_iam_policy.runtime_read.arn
}
