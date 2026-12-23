@AGENTS.md

## Claude Code only

Subagent roles map to: Explorer = Explore agent, model haiku. Implementer =
general-purpose agent, model sonnet. Reviewer = code-review agent, model opus.

Settings, skills and plugins live at user scope (`~/.claude`); don't create project-level ones.

<!-- claude-reflect: learned rules (saved from the band; edit freely) -->
## Learned rules
- The session agent is the Reviewer: it checks every subagent result and sends back anything below standard.
<!-- end claude-reflect -->
