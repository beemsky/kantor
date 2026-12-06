# Security

Kantor runs a small server on your machine and can start Claude Code sessions and write agent files, so security problems matter.

## What Kantor protects

- The bridge listens on `127.0.0.1` only.
- Every control action (sending prompts, starting sessions, hiring agents, saving themes, installing a team) needs the token in `~/.kantor/token`. Only the office page served by the bridge receives it, and requests from other origins are refused.
- Hook events that carry a browser `Origin` header are refused, so a website cannot feed fake events.
- Agent files are written only after you press save, and an existing agent is never overwritten.
- Drafts of agents and themes run `claude -p` with `--permission-mode dontAsk`: they can read but not change anything.

## Reporting a problem

Please report it privately through [GitHub's security advisories](https://github.com/beemsky/kantor/security/advisories/new), not as a public issue. Include what an attacker could do and how to reproduce it. You'll get an answer within a week.
