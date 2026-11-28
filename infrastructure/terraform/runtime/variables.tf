variable "aws_account_id" {
  description = "AWS account allowed to use this configuration"
  type        = string
  default     = "992382645171"
}

variable "aws_region" {
  description = "AWS Region for the learning architecture"
  type        = string
  default     = "ap-south-1"
}

variable "owner" {
  description = "Owner tag applied to supported resources"
  type        = string
  default     = "Tarun222999"
}


variable "app_image_digest" {
  description = "Exact ECR image digest used by application containers"
  type        = string

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.app_image_digest))
    error_message = "Supply the exact published sha256 image digest, not a tag."
  }
}

variable "service_desired_count" {
  description = "Number of tasks to run for each application service"
  type        = number
  default     = 0

  validation {
    condition     = contains([0, 1], var.service_desired_count)
    error_message = "Use 0 or 1 task per service for this learning project."
  }
}
