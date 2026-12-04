pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 40, unit: 'MINUTES')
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
    }

    post {
        always {
            archiveArtifacts artifacts: 'test-results/**,playwright-report/**',
                             allowEmptyArchive: true
            bat 'docker compose ps -a'
            bat 'docker compose down'
        }
    }
}
