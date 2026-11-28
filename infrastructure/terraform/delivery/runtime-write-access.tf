locals {
  runtime_cluster_arn = "arn:aws:ecs:ap-south-1:992382645171:cluster/order-platform-phase4-cluster"
  runtime_service_arns = [
    for name in ["api", "worker", "publisher"] :
    "arn:aws:ecs:ap-south-1:992382645171:service/order-platform-phase4-cluster/order-platform-phase9-${name}"
  ]
  runtime_task_definition_arns = [
    for name in ["api", "worker", "publisher", "migrations"] :
    "arn:aws:ecs:ap-south-1:992382645171:task-definition/order-platform-phase9-${name}:*"
  ]
  runtime_log_arns = flatten([
    for name in ["api", "worker", "publisher", "migrations"] : [
      "arn:aws:logs:ap-south-1:992382645171:log-group:/aws/order-platform/phase9/${name}",
      "arn:aws:logs:ap-south-1:992382645171:log-group:/aws/order-platform/phase9/${name}:*"
    ]
  ])
  runtime_load_balancer_arns = [
    "arn:aws:elasticloadbalancing:ap-south-1:992382645171:loadbalancer/app/order-platform-phase9-api/*",
    "arn:aws:elasticloadbalancing:ap-south-1:992382645171:targetgroup/order-platform-phase9-api/*",
    "arn:aws:elasticloadbalancing:ap-south-1:992382645171:listener/app/order-platform-phase9-api/*/*",
    "arn:aws:elasticloadbalancing:ap-south-1:992382645171:listener-rule/app/order-platform-phase9-api/*/*/*"
  ]

  runtime_regional_write_statements = [
    {
      Sid      = "CreateOnlyLearningDatabase"
      Effect   = "Allow"
      Action   = "rds:CreateDBInstance"
      Resource = "arn:aws:rds:ap-south-1:992382645171:db:order-platform-phase9-postgres"
      Condition = {
        StringEquals = {
          "rds:DatabaseClass"      = "db.t4g.micro"
          "rds:DatabaseEngine"     = "postgres"
          "aws:RequestTag/Project" = "aws-order-platform"
        }
        NumericLessThanEquals = { "rds:StorageSize" = 20 }
        Bool = {
          "rds:StorageEncrypted"   = "true"
          "rds:MultiAz"            = "false"
          "rds:PubliclyAccessible" = "false"
        }
      }
    },
    {
      Sid    = "UseOnlyExistingDatabaseConfigurationGroups"
      Effect = "Allow"
      Action = "rds:CreateDBInstance"
      Resource = [
        "arn:aws:rds:ap-south-1:992382645171:pg:order-platform-phase5-postgres16",
        "arn:aws:rds:ap-south-1:992382645171:subgrp:order-platform-phase5-db-subnet-group",
        "arn:aws:rds:ap-south-1:992382645171:og:default:postgres-16"
      ]
    },
    {
      Sid      = "MaintainOnlyLearningDatabase"
      Effect   = "Allow"
      Action   = ["rds:DeleteDBInstance", "rds:StopDBInstance", "rds:AddTagsToResource", "rds:RemoveTagsFromResource"]
      Resource = "arn:aws:rds:ap-south-1:992382645171:db:order-platform-phase9-postgres"
    },
    {
      Sid      = "ModifyOnlyLearningDatabaseWithinCapacity"
      Effect   = "Allow"
      Action   = "rds:ModifyDBInstance"
      Resource = "arn:aws:rds:ap-south-1:992382645171:db:order-platform-phase9-postgres"
      Condition = {
        StringEqualsIfExists          = { "rds:DatabaseClass" = "db.t4g.micro" }
        NumericLessThanEqualsIfExists = { "rds:StorageSize" = 20 }
        BoolIfExists = {
          "rds:MultiAz"            = "false"
          "rds:PubliclyAccessible" = "false"
        }
      }
    },
    {
      Sid       = "CreateRdsManagedSecret"
      Effect    = "Allow"
      Action    = "secretsmanager:CreateSecret"
      Resource  = "arn:aws:secretsmanager:ap-south-1:992382645171:secret:rds!db-*"
      Condition = { StringLike = { "secretsmanager:Name" = "rds!db-*" } }
    },
    {
      Sid      = "TagRdsManagedSecret"
      Effect   = "Allow"
      Action   = "secretsmanager:TagResource"
      Resource = "arn:aws:secretsmanager:ap-south-1:992382645171:secret:rds!db-*"
    },
    {
      Sid      = "DescribeServiceManagedEncryptionKeys"
      Effect   = "Allow"
      Action   = "kms:DescribeKey"
      Resource = "arn:aws:kms:ap-south-1:992382645171:key/*"
    },
    {
      Sid    = "ManageOnlyRuntimeLoadBalancer"
      Effect = "Allow"
      Action = [
        "elasticloadbalancing:CreateLoadBalancer", "elasticloadbalancing:DeleteLoadBalancer",
        "elasticloadbalancing:ModifyLoadBalancerAttributes", "elasticloadbalancing:SetSecurityGroups",
        "elasticloadbalancing:SetSubnets", "elasticloadbalancing:SetIpAddressType",
        "elasticloadbalancing:CreateTargetGroup", "elasticloadbalancing:DeleteTargetGroup",
        "elasticloadbalancing:ModifyTargetGroup", "elasticloadbalancing:ModifyTargetGroupAttributes",
        "elasticloadbalancing:CreateListener", "elasticloadbalancing:DeleteListener",
        "elasticloadbalancing:ModifyListener", "elasticloadbalancing:ModifyListenerAttributes",
        "elasticloadbalancing:CreateRule", "elasticloadbalancing:DeleteRule",
        "elasticloadbalancing:ModifyRule", "elasticloadbalancing:SetRulePriorities",
        "elasticloadbalancing:AddTags", "elasticloadbalancing:RemoveTags"
      ]
      Resource = local.runtime_load_balancer_arns
    },
    {
      Sid       = "ManageOnlyRuntimeServices"
      Effect    = "Allow"
      Action    = ["ecs:CreateService", "ecs:UpdateService", "ecs:DeleteService"]
      Resource  = local.runtime_service_arns
      Condition = { ArnEquals = { "ecs:cluster" = local.runtime_cluster_arn } }
    },
    {
      Sid      = "RegisterOnlyRuntimeTaskFamilies"
      Effect   = "Allow"
      Action   = ["ecs:RegisterTaskDefinition", "ecs:DeregisterTaskDefinition"]
      Resource = local.runtime_task_definition_arns
    },
    {
      Sid    = "RunMigrationOrSmokeTask"
      Effect = "Allow"
      Action = "ecs:RunTask"
      Resource = [
        "arn:aws:ecs:ap-south-1:992382645171:task-definition/order-platform-phase9-migrations:*",
        "arn:aws:ecs:ap-south-1:992382645171:task-definition/order-platform-phase9-api:*"
      ]
      Condition = { ArnEquals = { "ecs:cluster" = local.runtime_cluster_arn } }
    },
    {
      Sid      = "StopOnlyProjectClusterTasks"
      Effect   = "Allow"
      Action   = "ecs:StopTask"
      Resource = "arn:aws:ecs:ap-south-1:992382645171:task/order-platform-phase4-cluster/*"
    },
    {
      Sid      = "TagOnlyRuntimeEcsResources"
      Effect   = "Allow"
      Action   = ["ecs:TagResource", "ecs:UntagResource"]
      Resource = concat(local.runtime_service_arns, local.runtime_task_definition_arns, ["arn:aws:ecs:ap-south-1:992382645171:task/order-platform-phase4-cluster/*"])
    },
    {
      Sid      = "ManageOnlyRuntimeLogs"
      Effect   = "Allow"
      Action   = ["logs:CreateLogGroup", "logs:DeleteLogGroup", "logs:PutRetentionPolicy", "logs:DeleteRetentionPolicy", "logs:TagResource", "logs:UntagResource", "logs:TagLogGroup", "logs:UntagLogGroup", "logs:DescribeLogStreams", "logs:GetLogEvents", "logs:FilterLogEvents"]
      Resource = local.runtime_log_arns
    }
  ]
}

resource "aws_iam_role_policy" "runtime_write" {
  name = "order-platform-runtime-write"
  role = aws_iam_role.github_runtime_deploy.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      [for statement in local.runtime_regional_write_statements : merge(statement, {
        Condition = merge(try(statement.Condition, {}), {
          StringEquals = merge(try(statement.Condition.StringEquals, {}), { "aws:RequestedRegion" = "ap-south-1" })
        })
      })],
      [
        {
          Sid      = "WriteOnlyRuntimeState"
          Effect   = "Allow"
          Action   = "s3:PutObject"
          Resource = "${local.runtime_state_bucket_arn}/runtime/terraform.tfstate"
        },
        {
          Sid    = "PassOnlyExistingEcsApplicationRoles"
          Effect = "Allow"
          Action = "iam:PassRole"
          Resource = [
            "arn:aws:iam::992382645171:role/order-platform-phase4-task-role",
            "arn:aws:iam::992382645171:role/order-platform-phase4-execution-role"
          ]
          Condition = { StringEquals = { "iam:PassedToService" = "ecs-tasks.amazonaws.com" } }
        }
      ]
    )
  })
}
