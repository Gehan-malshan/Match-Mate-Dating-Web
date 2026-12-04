terraform {
  backend "s3" {
    bucket       = "matchmate-tfstate-gehan-matchmate"
    key          = "staging/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}
