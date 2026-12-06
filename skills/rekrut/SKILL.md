---
name: rekrut
description: Hires a new subagent for this project from a plain description, writing .claude/agents/<name>.md. Use when the user wants to add, create, hire or "rekrut" an agent or subagent, or describes a new team role.
argument-hint: "[deskripsi agent]"
---

Create one Claude Code subagent from the user's description: $ARGUMENTS

1. Read the design guide: `${CLAUDE_PLUGIN_ROOT}/prompts/agent.md`.
2. Look at the team that already exists so the new agent fits in and does not duplicate a role: list `.claude/agents/*.md` in this project and in `~/.claude/agents/`, and read their frontmatter.
3. List the skills it could use: the `name` and `description` in `.claude/skills/*/SKILL.md` of this project and `~/.claude/skills/*/SKILL.md`, plus plugin skills you can see (named `plugin:skill`). If the user named skills, the agent must use them; otherwise pick the ones that fit its job. Put them in the frontmatter as a `skills:` list, spelled exactly as installed.
4. If the description leaves the job unclear (what it may change, which model, whether it works in its own worktree), ask one short question first.
5. Draft the file following the guide. Show the user the full Markdown, including the frontmatter, and ask whether to save it here (`.claude/agents/`) or for all projects (`~/.claude/agents/`).
6. Only after they agree, write the file. Never overwrite an existing agent of the same name without asking.
7. Tell the user the agent is hired: it walks into the office the first time the orchestrator delegates to it, and it is available in new sessions (or after `/agents` reload).
