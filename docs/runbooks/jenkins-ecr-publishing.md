# Jenkins staging ECR publishing

## EC2 publishing job

**Verified on 2026-12-08.** PR #47 introduced the Linux publishing stage and scoped IAM policy. Terraform applied one policy and a fresh plan showed no drift. EC2 build #1 passed the frontend, Go, and browser checks and published the nine images tagged `sha-fa14acf80b71-ec2-b1`. Both archived lists contain nine entries, all digests match ECR, and all nine Basic Scanning results completed with zero findings reported. After verification, the EC2 job was configured to poll protected `main` using `H/5 * * * *` over outbound HTTPS, and the Windows `MatchMate-CI` multibranch project was disabled. Use the private Jenkins tunnel on port 18088 to view builds.

The EC2 publisher uses the same Linux checks as the validation job. Create a top-level Pipeline named `matchmate-ecr-publish` on the private EC2 Jenkins UI. Select **Pipeline script from SCM**, **Git**, repository `https://github.com/Gehan-malshan/Match-Mate-Dating-Web.git`, branch `*/main`, and script path `Jenkinsfile.linux`. Use the existing Linux agent and run **Build Now** for the first release. Restrict job configuration and build replay to trusted operators.

The Ubuntu host needs the `docker-buildx` package and the official AWS CLI v2 snap (`snap install aws-cli --classic`). The staging Terraform root grants the existing EC2 instance role push and image metadata access on the nine exact ECR repositories. Only AWS token acquisition uses a wildcard resource, as required by ECR. Both Jenkins jobs share the host and its instance role. Run only trusted code on it. For builds of untrusted code, use a separate publishing agent and role.

The job must finish successfully and archive nine tagged references in `ecr-images.txt` and nine digest references in `ecr-digests.txt`. The EC2 tags have the form `sha-<12-character-commit>-ec2-b<build-number>`. Check scan findings for all nine digests before promotion. Verify the first run before enabling automatic triggers or retiring the old publisher. A failed push can leave part of a tag set in ECR. Retry with a fresh build number and do not promote the partial set.

To roll back the EC2 publisher, disable its Jenkins job and revert the IAM policy through a reviewed Terraform change. Retain published images for investigation and rollback of any later deployment.

## Historical Windows publisher

**Owner:** Infrastructure/DevOps. **Status:** trusted-main build #13 published and scanned eight images. **Review:** whenever registry IAM, image names, or publishing behavior changes.

The first single-platform rebuild (Jenkins `main` #12, commit `572ba1e`) reached ECR and pushed Account, but Jenkins rejected the Groovy `JsonSlurperClassic` constructor while checking the remote manifest. The pipeline now parses Docker's manifest JSON with its existing PowerShell step. Build #12 is incomplete and its partial tag must not be deployed. Build #13 at commit `dcb04a7` succeeded: its archived `ecr-images.txt` lists all eight `sha-dcb04a75f3a8-b13` images, its per-image remote-manifest checks passed, and ECR Basic scanning completed for each tagged image with zero reported findings. This is scanner evidence only, not deployment approval.

## Purpose and scope

After frontend checks, Go tests, and the Event browser journey pass, the Windows Jenkins pipeline builds the eight service Dockerfiles and pushes one immutable image per `matchmate/staging/<service>` ECR repository in `ap-south-1`. It writes the pushed image references to the archived `ecr-images.txt` build artifact. This stage does not deploy or promote images.

The first published tag was an OCI image index because Docker's default provenance attestation added an extra manifest. ECR Basic Scanning reported `UnsupportedImageTypeException` for the tagged index. A scan started on one untagged child digest, but that does not establish that the runnable application image was scanned. The pipeline now exports a single `linux/amd64` image with default provenance and SBOM attestations disabled, checks its local platform, and then pushes it. This is a staging scanner compatibility workaround: provenance and SBOM evidence must be generated and stored separately before a production release. Build #13 verified the new output in ECR; application dependency scanning and deployment verification remain separate work.

## Required setup

1. Run this Jenkinsfile from a **trusted main-only job**. Do not expose the ECR credential to pull-request or untrusted-branch builds. The Jenkinsfile's `when` check prevents accidental non-main publishing; repository-controlled pipeline code is not an authorization boundary. Protect edits to the Jenkinsfile and review them before merging.
2. On the Windows Jenkins agent, confirm `git`, `bun`, `go`, Docker with a Linux engine, `docker compose`, and AWS CLI v2 are available to the **Jenkins service account**. Verify that account can run Docker commands and reach ECR. A developer's interactive PowerShell environment is not evidence that the Jenkins service can.
3. In Jenkins Credentials, create a folder- or job-scoped **Username with password** credential with ID `matchmate-ecr-staging-push`. Set the username to the dedicated IAM user's access key ID and the password to its secret access key. The expected IAM principal is `matchmate-jenkins-ecr-staging`. Never paste either value into the Jenkinsfile, logs, job parameters, or Git. Keep the key in the Jenkins credential store and rotate it under the normal IAM process.
4. Grant that IAM user only ECR authorization-token access plus the push actions on `arn:aws:ecr:ap-south-1:<account-id>:repository/matchmate/staging/*`. Keep this permission separate from Terraform administration and future deployment/pull roles. Confirm the eight repositories already exist. The stage refuses a different AWS principal.
5. Allow the job enough disk for the Compose test stack and eight image builds. The Jenkinsfile's total timeout is 90 minutes. Review agent cleanup and build retention so images and archived manifests do not fill the disk.

## First run and verification

1. Run a trusted `main` build. Confirm all earlier test stages pass before `Publish staging images to ECR` starts. A non-main build should show that stage as skipped.
2. In the publishing log, confirm the AWS identity check, ECR login, eight single-platform `docker buildx build` and `docker push` commands, the remote manifest-type check after each push, and Docker logout. The stage rejects a remote index and uses a unique `sha-<12-character-commit>-b<build-number>` tag; it does not publish `latest`.
3. Download the build's `ecr-images.txt` artifact. It should list exactly eight image references, one per service, all with the same tag and staging registry/account. If the stage fails partway through, this manifest is absent and the build must be treated as incomplete.
4. Using an independently authorized read-only AWS identity, check a repository and scan status, for example:

   ```powershell
   aws ecr describe-images --repository-name matchmate/staging/account-service --region ap-south-1 --query 'imageDetails[].{tags:imageTags,digest:imageDigest}' --output table --profile YOUR_READ_ONLY_PROFILE
   ```

   Repeat for all eight repositories or compare with the archived manifest. For the new tag, ECR should show **Type: Image**, not **Type: Image Index**. Open each tagged image's scan findings and check for a completed scan and severity counts. Basic scanning checks operating-system packages only; dependency/application scanning remains separate. Review findings before any later deployment. Do not infer image safety from a successful push alone.

## Failure and recovery

- **Credential or identity error:** Check the Jenkins credential ID, scope, IAM principal, and access-key state. Do not substitute a root or Terraform administrator profile.
- **Docker unavailable:** Check Docker Desktop/Linux engine access from the Jenkins service account, disk capacity, and the agent's PATH.
- **Repository or region error:** Compare `matchmate/staging/<service>` names and `ap-south-1` with the Terraform registry root. Avoid creating repositories manually to hide drift.
- **Tagged image is an Image Index / `UnsupportedImageTypeException`:** Confirm Jenkins used the updated `docker buildx build --platform linux/amd64 --provenance=false --sbom=false --output type=docker` command. A successful push alone does not prove the tag is scannable. Build a new immutable tag; do not attempt to overwrite the old one.
- **`LimitExceededException` while starting a scan:** ECR Basic Scanning permits one scan per image in 24 hours, including scan on push. View the existing findings rather than repeatedly selecting **Scan**. A newly pushed image gets its own automatic scan under the staging registry rule.
- **Partial push:** The build fails and no deployment runs. Some images with that build's tag may already exist. Rerun as a new Jenkins build to obtain a new immutable tag, then verify all eight image digests and its manifest. Do not force-delete existing tags or change repository mutability. Account for orphaned tagged images in the later retention policy.
- **Rollback:** Revert the Jenkinsfile stage through a reviewed change or disable the trusted publishing job. Published images remain in ECR for investigation and future rollback; deleting them is a separate reviewed operation. Application rollback is not part of this stage.

Preserve the Jenkins build number, commit SHA, sanitized log, manifest, and ECR digests when diagnosing a failure. Never include credentials or token output in an incident report. Escalate unexpected principals, exposed keys, or unknown image tags to the infrastructure/security owners before retrying.
