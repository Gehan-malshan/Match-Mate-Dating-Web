pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 90, unit: 'MINUTES')
    }

    environment {
        CI = 'true'
    }

    stages {
        stage('Check tools') {
            steps {
                bat 'git --version'
                bat 'bun --version'
                bat 'go version'
                bat 'docker compose version'
            }
        }

        stage('Install frontend dependencies') {
            steps {
                bat 'bun install --frozen-lockfile'
            }
        }

        stage('Frontend checks') {
            steps {
                bat 'bun run typecheck:web'
                bat 'bun run test:web'
                bat 'bun run build:web'
            }
        }

        stage('Go tests') {
            steps {
                bat 'go -C services/account-service test ./...'
                bat 'go -C services/event-service test ./...'
                bat 'go -C services/booking-service test ./...'
                bat 'go -C services/payment-service test ./...'
                bat 'go -C services/matchmaking-service test ./...'
                bat 'go -C services/notification-service test ./...'
                bat 'go -C services/moderation-service test ./...'
                bat 'go -C services/graphql-gateway test ./...'
                bat 'go -C infrastructure/kubernetes/workload-launcher test ./...'
            }
        }

        stage('Event browser E2E') {
            steps {
                bat 'docker compose up --build -d'
                bat 'bunx playwright install chromium'
                powershell '''
                    $urls = @(
                        'http://127.0.0.1:8080/health/live',
                        'http://127.0.0.1:8082/health/ready',
                        'http://127.0.0.1:8085/health/live'
                    )
                    for ($attempt = 1; $attempt -le 60; $attempt++) {
                        $ready = $true
                        foreach ($url in $urls) {
                            try {
                                Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3 | Out-Null
                            } catch {
                                $ready = $false
                                break
                            }
                        }
                        if ($ready) { return }
                        Start-Sleep -Seconds 2
                    }
                    throw 'MatchMate APIs did not become ready'
                '''
                bat 'bun run test:e2e:event'
            }
        }

        stage('Publish staging images to ECR') {
            when {
                expression {
                    !env.CHANGE_ID && (
                        env.BRANCH_NAME == 'main' ||
                        env.GIT_BRANCH == 'origin/main' ||
                        env.GIT_BRANCH == 'main'
                    )
                }
            }
            steps {
                script {
                    def services = [
                        'account-service', 'event-service', 'booking-service',
                        'payment-service', 'matchmaking-service',
                        'notification-service', 'moderation-service',
                        'graphql-gateway', 'workload-launcher'
                    ]
                    def sha = bat(script: '@git rev-parse --short=12 HEAD', returnStdout: true).trim()
                    if (!(sha ==~ /[0-9a-f]{12}/) || !(env.BUILD_NUMBER ==~ /[0-9]+/)) {
                        error('Cannot create an immutable image tag from the commit and build number')
                    }
                    def tag = "sha-${sha}-b${env.BUILD_NUMBER}"
                    def registry = null
                    def images = []

                    try {
                        withCredentials([usernamePassword(
                            credentialsId: 'matchmate-ecr-staging-push',
                            usernameVariable: 'AWS_ACCESS_KEY_ID',
                            passwordVariable: 'AWS_SECRET_ACCESS_KEY'
                        )]) {
                            def arn = bat(
                                script: '@aws sts get-caller-identity --query Arn --output text',
                                returnStdout: true
                            ).trim()
                            if (!arn.endsWith(':user/matchmate-jenkins-ecr-staging')) {
                                error('ECR publishing requires the dedicated Jenkins IAM user')
                            }
                            def accountId = arn.split(':')[4]
                            if (!(accountId ==~ /[0-9]{12}/)) {
                                error('AWS returned an invalid account ID')
                            }
                            registry = "${accountId}.dkr.ecr.ap-south-1.amazonaws.com"
                            bat "@aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin ${registry}"
                        }

                        for (def service in services) {
                            def image = "${registry}/matchmate/staging/${service}:${tag}"
                            // ECR Basic Scanning cannot scan the OCI index created by default attestations.
                            // The Docker exporter writes one runnable linux/amd64 image manifest.
                            def context = service == 'workload-launcher' ? 'infrastructure\\kubernetes\\workload-launcher' : "services\\${service}"
                            bat "docker buildx build --pull --platform linux/amd64 --provenance=false --sbom=false --output type=docker -t ${image} ${context}"
                            def platform = bat(
                                script: "@docker image inspect --format={{.Os}}/{{.Architecture}} ${image}",
                                returnStdout: true
                            ).trim()
                            if (platform != 'linux/amd64') {
                                error("Unexpected image platform for ${service}: ${platform}")
                            }
                            bat "docker push ${image}"
                            def mediaType
                            withEnv(["MATCHMATE_IMAGE=${image}"]) {
                                mediaType = powershell(
                                    script: '''
                                        $ErrorActionPreference = 'Stop'
                                        $rawManifest = docker buildx imagetools inspect --raw $env:MATCHMATE_IMAGE | Out-String
                                        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the pushed image manifest' }
                                        ($rawManifest | ConvertFrom-Json).mediaType
                                    ''',
                                    returnStdout: true
                                ).trim()
                            }
                            if (!(mediaType in [
                                'application/vnd.docker.distribution.manifest.v2+json',
                                'application/vnd.oci.image.manifest.v1+json'
                            ])) {
                                error("ECR tag for ${service} is not a single image manifest: ${mediaType}")
                            }
                            images.add(image)
                        }
                        writeFile file: 'ecr-images.txt', text: images.join('\n') + '\n'
                    } finally {
                        if (registry != null) {
                            bat script: "docker logout ${registry}", returnStatus: true
                        }
                    }
                }
            }
        }
    }

    post {
        always {
            archiveArtifacts artifacts: 'test-results/**,playwright-report/**,ecr-images.txt',
                             allowEmptyArchive: true
            bat 'docker compose ps -a'
            bat 'docker compose down'
        }
    }
}
