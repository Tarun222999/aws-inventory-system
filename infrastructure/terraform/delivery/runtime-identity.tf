# Planning runs on main before the protected deployment job is approved.
resource "aws_iam_role" "github_runtime_plan" {
  name                 = "order-platform-github-runtime-plan"
  description          = "Prepare reviewed Terraform runtime plans from GitHub main"
  assume_role_policy   = data.aws_iam_policy_document.github_trust.json
  max_session_duration = 3600
}

# Environment-based OIDC tokens use the environment context in their subject.
# Both this trust policy and GitHub's environment policy restrict it to main.
data "aws_iam_policy_document" "github_runtime_deploy_trust" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "repo:Tarun222999@111749548/aws-inventory-system@1307711935:environment:learning-runtime"
      ]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:ref"
      values   = ["refs/heads/main"]
    }
  }
}

resource "aws_iam_role" "github_runtime_deploy" {
  name                 = "order-platform-github-runtime-deploy"
  description          = "Apply approved Terraform runtime plans and verify deployments"
  assume_role_policy   = data.aws_iam_policy_document.github_runtime_deploy_trust.json
  max_session_duration = 3600
}

output "github_runtime_plan_role_arn" {
  description = "OIDC role for the main-branch Terraform planning job"
  value       = aws_iam_role.github_runtime_plan.arn
}

output "github_runtime_deploy_role_arn" {
  description = "OIDC role for the approval-protected runtime deployment job"
  value       = aws_iam_role.github_runtime_deploy.arn
}
