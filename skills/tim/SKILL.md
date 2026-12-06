---
name: tim
description: Installs a ready-made team of subagents into this project, either the Kantor built-in team (researcher, backend-dev, frontend-dev, tester, reviewer, docs-writer) or the agents from another folder such as a team kit. Use when the user wants to install, copy or import agents, a team, or "tim".
argument-hint: "[bawaan | path ke folder]"
---

Install agents into this project's `.claude/agents/`: $ARGUMENTS

1. Pick the source. With no argument or `bawaan`, it is `${CLAUDE_PLUGIN_ROOT}/team/`. With a path, look for `.claude/agents/*.md` in that folder or one or two levels below it (team kits often nest a folder of the same name).
2. List what is there: for each agent its `name`, `model`, one line of `description`, and its `skills`. Mark the ones whose file already exists in `.claude/agents/`: those are skipped, never overwritten.
3. Check each agent's `skills` against what this project has (`.claude/skills/*/SKILL.md`, `~/.claude/skills/`, installed plugins). Name the missing ones; the agent still works, but without them.
4. Ask the user which agents to install (default: all new ones). Then copy those files unchanged.
5. Report what was installed, what was skipped and which skills are missing. New agents are available in new sessions, and they walk into the office the first time the orchestrator calls them.
