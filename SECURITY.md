# Security

Kantor runs a small server on your machine and can start Claude Code sessions and write agent files, so security problems matter.

## What Kantor protects

- The bridge listens on `127.0.0.1` only. Another address needs `--allow-remote`, and the bridge warns that the office token is then reachable from other machines.
- It answers only to the host names `127.0.0.1`, `localhost` and `[::1]`. A website whose name has been pointed at 127.0.0.1 (DNS rebinding) gets status 421 and never sees the page or its token.
- Every control action (sending prompts, starting sessions, hiring agents, saving themes, installing a team) needs the token in `~/.kantor/token`. Only the office page receives it, and a browser `Origin` other than the office itself is refused even with the token.
- Hook events that carry a browser `Origin` header are refused, so a website cannot feed fake events. Ids in hook events are checked, and transcripts are read only from Claude Code's own folder.
- Values passed on to `claude` are checked, and on Windows, where `claude.cmd` runs through `cmd.exe`, every argument is quoted or refused so it cannot become a second command.
- The office page cannot be framed by another site.
- Agent files are written only after you press save, and an existing agent is never overwritten.
- Drafts of agents and themes run `claude -p` with `--permission-mode dontAsk`: they can read but not change anything.

## Known limits

- Any program running as you can read `~/.kantor/token`, as it can read your other files.
- Read-only views of the office (agents, conversation, projects) need no token, but only the host names above can reach them.

## Reporting a problem

Please report it privately through [GitHub's security advisories](https://github.com/beemsky/kantor/security/advisories/new), not as a public issue. Include what an attacker could do and how to reproduce it. You'll get an answer within a week.
