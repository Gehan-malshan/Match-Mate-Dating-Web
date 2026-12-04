# Remote state bootstrap (planned)

The staging state bucket was created outside this Terraform root. It is `matchmate-tfstate-gehan-matchmate` in `ap-south-1`, with versioning, public access block, and SSE-S3 encryption. The staging backend in `../environments/staging/backend.tf` uses S3 lockfiles. This directory contains no Terraform resources; do not create a second bucket with the same purpose. Review bucket access, recovery, and cost before granting CI access.
