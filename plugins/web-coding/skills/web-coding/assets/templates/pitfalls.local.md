# Local pitfalls — {{project-name}}

Lessons learned in this project, in the web-coding pitfall format. The core loads these
together with its own base when it queries pitfalls for a phase. General lessons can be
sent upstream to `web-coding-skill` by PR at P4.

Format: a level-3 heading `WCL-NNN · title`, then exactly six one-line fields in this
order: `applies` (with `phase`, `stack`, `severity`), `symptom`, `cause`, `rule`, `check`,
`source`. At most one short paragraph after the fields. IDs are never reused.

<!-- Example entry (delete this comment block when you add the first real one):

#### WCL-000 · Preview showed the old value after an env var change
- applies: data-app · phase: P2 · stack: vercel · severity: P1
- symptom: the feature still failed on the preview after the missing env var was added in the dashboard
- cause: env var changes apply only to new deployments; the preview was not redeployed
- rule: After changing any env var, redeploy the preview and exercise the feature there before ticking the gate item.
- check: PR description lists the changed env var names and a preview URL whose deployment is newer than the change
- source: project PR #12
-->
