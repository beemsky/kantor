# Changelog

## 0.3.0 (2026-12-06)

The project is now called **Kantor**.

- Plugin, marketplace and commands renamed: `/kantor:buka` (was `/agent-office:kantor`), `/kantor:rekrut`, `/kantor:tema`, `/kantor:tim`.
- Data moves from `~/.agent-office` to `~/.kantor` on its own. `KANTOR_*` environment variables replace `AGENT_OFFICE_*`; the old names still work.
- Fonts ship with the plugin: the office no longer loads anything from Google Fonts.
- New mark and favicon: an isometric room with the walls cut at half height.
- The sign over a worktree's branch office follows the interface language.
- New built-in theme: **Pabrik**, a factory floor with conveyors, presses and a foreman's office.
- The demo now plays a generic task: adding OIDC login with PKCE to an app.

## 0.2.4

- A cleaner view: the office fills the screen, Team, Project, Theme and Activity open as a drawer, the conversation and fun commands fold into a dock, names only over characters, and **F** for focus mode.

## 0.2.3

- Fun commands: meeting, huddle, line up, salute, roll call, dance, coffee break, dismiss (buttons or `!baris`, `!kumpul di lounge` and so on).
- Background music made in the browser, with a style per theme.
- Rooftop office theme, outfits per theme, briefings in the meeting room, scenery around the building.

## 0.2.2

- A project's own `.claude/agents` and settings are used as they are; the built-in team is installed only on request.
- Hire an agent around the skills you already have; install a team kit from another folder.

## 0.2.1

- Conversation panel: prompts, replies as they are written, and subagent reports in the office.

## 0.2.0

- Control from the office: send prompts, start sessions, hire subagents, design themes from a description.
- Git worktrees as branch offices; project folders and recent files.
- Packaged as a Claude Code plugin with its own marketplace.

## 0.1.0

- The office in 3D with walls cut at half height, rooms to move between, and a 2D pixel view.
- Characters for the orchestrator and its subagents, with model and token counts.
