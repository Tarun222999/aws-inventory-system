# Bootstrap application permissions here, outside the runtime workflow's authority.
resource "aws_iam_role_policy" "runtime_application" {
  name = "order-platform-runtime-application"
  role = "order-platform-phase4-task-role"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadOnlyThisRuntimeDatabaseSecret"
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = "arn:aws:secretsmanager:ap-south-1:992382645171:secret:rds!db-*"
        Condition = {
          StringEquals = {
            "aws:ResourceTag/aws:secretsmanager:owningService" = "rds"
            "aws:ResourceTag/aws:rds:primaryDBInstanceArn"     = "arn:aws:rds:ap-south-1:992382645171:db:order-platform-phase9-postgres"
          }
        }
      },
      {
        Sid      = "PublishProjectOrderEvents"
        Effect   = "Allow"
        Action   = "events:PutEvents"
        Resource = "arn:aws:events:ap-south-1:992382645171:event-bus/order-platform-phase7"
      }
    ]
  })
}
