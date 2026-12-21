// Run once as an init hook after plugins are installed. No secret values are logged.
import jenkins.model.Jenkins
import hudson.model.*
import hudson.slaves.*
import hudson.plugins.sshslaves.SSHLauncher
import hudson.plugins.sshslaves.verifiers.KnownHostsFileKeyVerificationStrategy
import com.cloudbees.plugins.credentials.*
import com.cloudbees.plugins.credentials.domains.Domain
import com.cloudbees.jenkins.plugins.sshcredentials.impl.BasicSSHUserPrivateKey
import hudson.plugins.git.*
import org.jenkinsci.plugins.workflow.job.WorkflowJob
import org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition

def instance = Jenkins.get()
def credentialId = "matchmate-loopback-agent"
def store = CredentialsProvider.lookupStores(instance).iterator().next()
def credential = new BasicSSHUserPrivateKey(
    CredentialsScope.SYSTEM, credentialId, "jenkins-agent",
    new BasicSSHUserPrivateKey.DirectEntryPrivateKeySource(
        new File(instance.rootDir, ".ssh/agent_ed25519").text),
    null, "Loopback agent key")
def previous = store.getCredentials(Domain.global()).find { it.id == credentialId }
if (previous == null) store.addCredentials(Domain.global(), credential)
else store.updateCredentials(Domain.global(), previous, credential)
def launcher = new SSHLauncher(
    "127.0.0.1", 22, credentialId, null, "/usr/bin/java", null, null,
    60, 3, 10, new KnownHostsFileKeyVerificationStrategy())
def node = instance.getNode("matchmate-local-agent")
if (node == null) {
    node = new DumbSlave("matchmate-local-agent", "/home/jenkins-agent/agent", launcher)
    instance.addNode(node)
}
node.setLauncher(launcher)
node.setNumExecutors(1)
node.setLabelString("linux-amd64-docker")
node.setMode(Node.Mode.EXCLUSIVE)
node.setRetentionStrategy(new RetentionStrategy.Always())
node.getNodeProperties().replace(new EnvironmentVariablesNodeProperty(
    new EnvironmentVariablesNodeProperty.Entry("PATH", "/usr/local/bin:/usr/local/go/bin:/usr/bin:/bin:/snap/bin")))
node.save()
def repository = "https://github.com/Gehan-malshan/Match-Mate-Dating-Web.git"
["matchmate-linux-validation": "gehan", "matchmate-ecr-publish": "main"].each { name, branch ->
    def job = instance.getItem(name)
    if (job == null) job = instance.createProject(WorkflowJob, name)
    def scm = new GitSCM(
        [new UserRemoteConfig(repository, null, null, null)],
        [new BranchSpec("*/" + branch)], false, [], null, null, [])
    def definition = new CpsScmFlowDefinition(scm, "Jenkinsfile.linux")
    definition.setLightweight(true)
    job.setDefinition(definition)
    job.setDescription("Private EC2 Spot rebuild. Trusted repository only. Manual build until release verification succeeds.")
    job.save()
}
instance.save()
node.toComputer().connect(false)
