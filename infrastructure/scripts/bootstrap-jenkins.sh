#!/usr/bin/env bash
# Run as root through SSM on the Terraform-managed Ubuntu Jenkins host.
set -euo pipefail
umask 077
export DEBIAN_FRONTEND=noninteractive
test ! -f /etc/apt/keyrings/jenkins-keyring.asc || chmod 0644 /etc/apt/keyrings/jenkins-keyring.asc
test ! -f /etc/apt/sources.list.d/jenkins.list || chmod 0644 /etc/apt/sources.list.d/jenkins.list
apt-get update
apt-get install -y ca-certificates curl git unzip jq python3 fontconfig openjdk-21-jre-headless docker.io docker-buildx docker-compose-v2 openssh-server
apt-get install -y libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libatspi2.0-0t64 libx11-6 libxcb1 libcairo2 libpango-1.0-0 fonts-liberation xvfb
systemctl enable --now docker
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key -o /etc/apt/keyrings/jenkins-keyring.asc
echo 'deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/' > /etc/apt/sources.list.d/jenkins.list
chmod 0644 /etc/apt/keyrings/jenkins-keyring.asc /etc/apt/sources.list.d/jenkins.list
apt-get update
# Prevent an unconfigured Jenkins listener during package installation.
systemctl mask jenkins.service
apt-get install -y jenkins
systemctl unmask jenkins.service
systemctl stop jenkins || true

# Official Go and Node archives are verified against their published checksums.
python3 - <<'PY'
import hashlib,json,os,tarfile,urllib.request,shutil
os.umask(0o022)
def fetch(url): return urllib.request.urlopen(url,timeout=90).read()
go=next(v for v in json.loads(fetch('https://go.dev/dl/?mode=json&include=all')) if v['stable'] and v['version'].startswith('go1.26.'))
archive=next(f for f in go['files'] if f['os']=='linux' and f['arch']=='amd64' and f['kind']=='archive')
data=fetch('https://go.dev/dl/'+archive['filename'])
assert hashlib.sha256(data).hexdigest()==archive['sha256']
path='/tmp/matchmate-go.tar.gz'
open(path,'wb').write(data)
with tarfile.open(path) as tar: tar.extractall('/usr/local',filter='data')
node=next(v for v in json.loads(fetch('https://nodejs.org/dist/index.json')) if v['version'].startswith('v24.') and v['lts'])
name='node-'+node['version']+'-linux-x64.tar.xz'
base='https://nodejs.org/dist/'+node['version']+'/'
expected=next(l.split()[0] for l in fetch(base+'SHASUMS256.txt').decode().splitlines() if l.endswith(' '+name))
data=fetch(base+name)
assert hashlib.sha256(data).hexdigest()==expected
path='/tmp/matchmate-node.tar.xz'
open(path,'wb').write(data)
with tarfile.open(path) as tar: tar.extractall('/opt',filter='data')
for program in ['node','npm','npx']:
    target='/usr/local/bin/'+program
    if os.path.lexists(target): os.unlink(target)
    os.symlink('/opt/node-'+node['version']+'-linux-x64/bin/'+program,target)
PY
ln -sf /usr/local/go/bin/go /usr/local/bin/go
curl -fsSL https://github.com/oven-sh/bun/releases/download/bun-v1.3.14/bun-linux-x64.zip -o /tmp/matchmate-bun.zip
unzip -o /tmp/matchmate-bun.zip -d /tmp/matchmate-bun >/dev/null
install -m 0755 /tmp/matchmate-bun/bun-linux-x64/bun /usr/local/bin/bun
ln -sf /usr/local/bin/bun /usr/local/bin/bunx
snap install aws-cli --classic || test -x /snap/bin/aws
ln -sf /snap/bin/aws /usr/local/bin/aws

id jenkins-agent >/dev/null 2>&1 || useradd --create-home --shell /bin/bash jenkins-agent
usermod -aG docker jenkins-agent
install -d -m 0700 -o jenkins -g jenkins /var/lib/jenkins/.ssh
if ! test -f /var/lib/jenkins/.ssh/agent_ed25519; then
    sudo -u jenkins ssh-keygen -q -t ed25519 -N '' -f /var/lib/jenkins/.ssh/agent_ed25519
fi
install -d -m 0700 -o jenkins-agent -g jenkins-agent /home/jenkins-agent/.ssh
cat /var/lib/jenkins/.ssh/agent_ed25519.pub > /home/jenkins-agent/.ssh/authorized_keys
chown jenkins-agent:jenkins-agent /home/jenkins-agent/.ssh/authorized_keys
chmod 0600 /home/jenkins-agent/.ssh/authorized_keys
cat > /etc/ssh/sshd_config.d/00-matchmate-loopback.conf <<'SSH'
ListenAddress 127.0.0.1
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
AllowUsers jenkins-agent
AllowTcpForwarding no
AllowAgentForwarding no
X11Forwarding no
SSH
systemctl disable --now ssh.socket || true
systemctl enable ssh.service
systemctl restart ssh.service
ssh-keyscan -t ed25519 127.0.0.1 2>/dev/null > /var/lib/jenkins/.ssh/known_hosts
chown jenkins:jenkins /var/lib/jenkins/.ssh/known_hosts
install -d -m 0750 -o jenkins-agent -g jenkins-agent /home/jenkins-agent/agent
install -d /etc/systemd/system/jenkins.service.d
cat > /etc/systemd/system/jenkins.service.d/matchmate.conf <<'SYSTEMD'
[Service]
Environment="JENKINS_PORT=18088"
Environment="JENKINS_LISTEN_ADDRESS=127.0.0.1"
Environment="JAVA_OPTS=-Djava.awt.headless=true -Djenkins.install.runSetupWizard=false -Xmx1536m"
Environment="PATH=/usr/local/bin:/usr/local/go/bin:/usr/bin:/bin:/snap/bin"
SYSTEMD
# The one-time password stays on the private host. Never print it in SSM output.
if ! test -s /var/lib/jenkins/bootstrap-admin-password; then
    openssl rand -base64 36 > /var/lib/jenkins/bootstrap-admin-password
    chown jenkins:jenkins /var/lib/jenkins/bootstrap-admin-password
    chmod 0600 /var/lib/jenkins/bootstrap-admin-password
fi
install -d -m 0750 -o jenkins -g jenkins /var/lib/jenkins/init.groovy.d
cat > /var/lib/jenkins/init.groovy.d/00-security.groovy <<'GROOVY'
import jenkins.model.*
import hudson.security.*
def instance = Jenkins.get()
JenkinsLocationConfiguration.get().setUrl("http://127.0.0.1:18088/")
instance.setNumExecutors(0)
def realm = instance.getSecurityRealm()
if (!(realm instanceof HudsonPrivateSecurityRealm)) {
    realm = new HudsonPrivateSecurityRealm(false)
}
if (hudson.model.User.getById("matchmate-admin", false) == null) {
    realm.createAccount("matchmate-admin", new File(instance.rootDir, "bootstrap-admin-password").text.trim())
}
instance.setSecurityRealm(realm)
def strategy = new FullControlOnceLoggedInAuthorizationStrategy()
strategy.setAllowAnonymousRead(false)
instance.setAuthorizationStrategy(strategy)
instance.setCrumbIssuer(new hudson.security.csrf.DefaultCrumbIssuer(true))
instance.save()
GROOVY
chown jenkins:jenkins /var/lib/jenkins/init.groovy.d/00-security.groovy
systemctl daemon-reload
systemctl enable --now jenkins
for attempt in $(seq 1 120); do
    if curl -fsS http://127.0.0.1:18088/login >/dev/null; then break; fi
    sleep 3
done
install -d -m 0755 /usr/local/lib/matchmate
curl -fsS http://127.0.0.1:18088/jnlpJars/jenkins-cli.jar -o /usr/local/lib/matchmate/jenkins-cli.jar
chmod 0644 /usr/local/lib/matchmate/jenkins-cli.jar
printf 'matchmate-admin:%s' "$(cat /var/lib/jenkins/bootstrap-admin-password)" > /root/matchmate-jenkins-cli.auth
chmod 0600 /root/matchmate-jenkins-cli.auth
java -jar /usr/local/lib/matchmate/jenkins-cli.jar -s http://127.0.0.1:18088/ -auth @/root/matchmate-jenkins-cli.auth install-plugin git workflow-aggregator ssh-slaves credentials-binding matrix-auth pipeline-stage-view junit timestamper
systemctl restart jenkins
echo 'Jenkins software installed. Complete the agent/job initialization and verify readiness.'
