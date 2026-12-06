<p align="center">
  <img src="docs/media/kantor-mark.svg" width="88" height="88" alt="">
</p>

<h1 align="center">Kantor</h1>

<p align="center"><b>Your Claude Code team, in an office you design.</b></p>

<p align="center">
  <a href="https://github.com/beemsky/kantor/actions/workflows/ci.yml"><img src="https://github.com/beemsky/kantor/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ffcf6b" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-7c6cf2" alt="Claude Code plugin">
</p>

<p align="center">
  <a href="https://beemsky.github.io/kantor/">Live demo</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/THEMES.md">Make a theme</a> ·
  <a href="README.id.md">Bahasa Indonesia</a>
</p>

<p align="center">
  <img src="docs/media/kantor.gif" width="800" alt="Kantor: Claude Code agents walking to a meeting in a 3D office">
</p>

*Kantor* is Indonesian for *office*. Every agent in your Claude Code session becomes a character in a 3D office with the walls cut at half height. The orchestrator walks over to hand out work, developers type at their desks, the researcher reads in the library, commands run in the server room, and finished agents have coffee in the lounge.

You don't only watch, you run the place. Send a prompt into a running session, hire a subagent by describing it, install a whole team, and turn the office into any place you can describe: a courier warehouse, a military HQ, a space station.

## Install

Kantor is a Claude Code plugin, and this repository is its marketplace. In a Claude Code session:

```
/plugin marketplace add beemsky/kantor
/plugin install kantor@kantor
```

Start a new session, then open **http://127.0.0.1:7777** (or run `/kantor:buka` and Claude gives you the link). The plugin starts a small local bridge in the background on the first session; every session after that shows up in the office.

You need Claude Code and Node 18.17 or newer on your PATH. Sending a prompt into a session that is already running uses Claude Code mods; on a version without them, prompts from the office start new sessions instead.

## Why Kantor

There are several good agent visualizers. Kantor is the one for people who want to **shape the office and steer the team** from it.

| | |
|---|---|
| **An office you design** | Describe a place in one sentence ("gudang kurir", "a bakery", "a ship's bridge"). Claude designs the map, rooms, furniture and colours, Kantor checks that every desk is reachable, and you preview it before you keep it. Each theme picks its own background music. |
| **A dollhouse in 3D** | Walls cut at half height, so you see into every room. Jump between rooms, rotate, zoom, or switch to a flat pixel view. Git worktrees become branch offices next to the main building, with the agents that work in them. |
| **Run the team from the office** | Send prompts with a permission level (edit, plan first, auto), read every reply and subagent report in the conversation panel, hire a subagent around the skills you already have, or install a team kit into the project. |
| **Your setup, untouched** | A project's own `.claude/agents` become the characters, with their model, colour, skills and worktree isolation. Its settings, permissions and hooks stay as they are. The built-in team is installed only when you ask for it. |
| **Stays on your machine** | The bridge listens on 127.0.0.1 only, control actions need a local token, and the page loads no fonts or scripts from anywhere else. |

<p align="center">
  <img src="docs/media/office-panels.png" width="800" alt="The office with the Team drawer and the conversation panel open">
</p>

## What you can do

| | |
|---|---|
| **Watch** | Characters act out each tool call: typing for `Edit`/`Write`, reading for `Read`/`Grep`, books in the library for `WebSearch`/`WebFetch`, a rack in the server room for `Bash`, the whiteboard for plans, a raised hand when Claude Code needs your permission. Point at a character for its model and token count; the Team drawer splits tokens into input, output and cache. |
| **Move around** | Pick a room from the top bar, click a room, or use ←/→. Drag to rotate, scroll to zoom, double-click or Esc for the whole office. **2D** switches to a pixel view, **F** hides everything but the office. |
| **Read the replies** | The conversation panel in the dock shows each session's prompts, the orchestrator's reply as it is written, and every subagent's final report. New replies show a count on the button while the panel is closed. |
| **Send a prompt** | The dock sends text into a running session (as if you typed it) or starts a new session in a project. Sessions started here appear as characters too. |
| **Hire an agent** | **Team → Hire**: describe the teammate and pick the skills it must use (from the project, `~/.claude/skills` and installed plugins). Claude drafts `.claude/agents/<name>.md`, you edit it, then save it for this project or for all of them. In a terminal: `/kantor:rekrut <description>`. |
| **Install a team** | **Team → Install team** copies the built-in team or any folder with `.claude/agents` (a team kit, another project) into the project. Existing agents are never overwritten, and agents whose skills are missing are flagged. In a terminal: `/kantor:tim [bawaan \| folder]`. |
| **Make a theme** | **Theme**: describe a place, preview it, keep it. Saved themes live in `~/.kantor/themes/`. In a terminal: `/kantor:tema <place>`. See [docs/THEMES.md](docs/THEMES.md) to write one by hand. |
| **See the project** | **Project** shows each git worktree as a branch with its agents, a file cabinet of top-level folders that glow where agents worked, and the files they touched last. |
| **Have some fun** | **Fun** in the dock: call a meeting, line everyone up, roll call, dance, coffee break, dismiss. Or type `!baris`, `!kumpul di lounge`, `!joget`, `!bubar` (English works too: `!line up`, `!dance`). The agents keep working; it wears off after 90 seconds. |

Built-in themes: **Kantor** (rooftop office), **Gudang Kurir** (courier warehouse), **Pabrik** (factory floor), **Markas Komando** (military HQ) and **Stasiun Luar Angkasa** (space station).

<p align="center">
  <img src="docs/media/theme-kurir.png" width="396" alt="Courier warehouse theme">
  <img src="docs/media/theme-pabrik.png" width="396" alt="Factory theme">
  <img src="docs/media/theme-markas.png" width="396" alt="Military HQ theme">
  <img src="docs/media/theme-station.png" width="396" alt="Space station theme">
</p>

No Claude Code at hand? The [live demo](https://beemsky.github.io/kantor/) plays a scripted team run, including two developers in their own worktrees.

## Commands

| Command | |
|---|---|
| `/kantor:buka` | Start the office if needed and get its link |
| `/kantor:rekrut <description>` | Hire a subagent |
| `/kantor:tema <place>` | Design and save a theme |
| `/kantor:tim [bawaan \| folder]` | Install the built-in team or a team kit into this project |

## How it works

```
Claude Code (plugin hooks + mod) ──▶ bridge on 127.0.0.1 ──▶ the office in your browser
   tool calls, subagents, tokens        state, worktrees,          3D rooms, team, projects,
   prompts from the office ◀────────    agents, themes, runs       themes, conversation
```

- **Hooks.** `hooks/emit.mjs` runs as an async hook on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SubagentStart`, `SubagentStop`, `Notification`, `PreCompact`, `Stop` and `SessionEnd`, and forwards each event to the bridge. It prints nothing and never blocks Claude Code, even when the bridge is down. `hooks/launch.mjs` starts the bridge when a session starts and none is running; the bridge stops itself after six idle hours.
- **Tokens and models** come from the session transcripts and the subagent transcripts next to them; each API message is counted once.
- **The mod** (`hooks/office-mod.js`) runs inside interactive sessions. Every two seconds it asks the bridge whether the office queued a prompt for this session, and submits it.
- **Drafting agents and themes, starting sessions** use your own `claude` CLI in print mode. Drafts run with `--permission-mode dontAsk`, so they can read but not change anything. Themes must pass `scripts/check-theme.mjs` before you see them.

**What it costs in context:** the plugin adds its four skill descriptions to a session (about 300 tokens). The hooks and the mod add nothing. Drafting an agent or a theme runs a separate `claude -p` session, which is billed like any other.

### Security

The bridge listens on `127.0.0.1` only and answers only to local host names, so a website cannot reach it through DNS rebinding. Every action (prompts, sessions, hiring, themes) needs a random token from `~/.kantor/token` that only the page served by the bridge receives, and requests from other origins are refused. Agent files are written only after you press save and never overwrite an existing agent. Prompts and file names never leave your machine. See [SECURITY.md](SECURITY.md) to report a problem.

## Without the plugin

```bash
git clone https://github.com/beemsky/kantor && cd kantor
node bridge/server.mjs --project /path/to/your/project   # open http://127.0.0.1:7777
node scripts/install-hooks.mjs                           # adds the hooks to ~/.claude/settings.json (with a backup)
```

Use one or the other: the plugin and installed hooks together would report every event twice. Without the plugin there is no mod, so prompts start new sessions.

| Environment variable | |
|---|---|
| `KANTOR_PORT` | Bridge port (default 7777) |
| `KANTOR_HOME` | Data folder (default `~/.kantor`) |
| `KANTOR_AUTOSTART=0` | Don't start the bridge from sessions |
| `KANTOR_CLAUDE` | Another `claude` binary |

Upgrading from Agent Office (0.2.x)? `~/.agent-office` moves to `~/.kantor` on its own, and the old `AGENT_OFFICE_*` variables still work.

## Development

```bash
npm test                               # reducer, placement, music, themes and bridge API (with a fake claude)
node scripts/simulate.mjs --loop       # push a fake team run through a running bridge
node scripts/check-theme.mjs <file>    # check a theme file (--save to keep it)
node scripts/build-standalone.mjs      # build dist/, the demo-only page
```

No build step and no dependencies: the bridge is plain Node, the office is plain ES modules, and three.js is vendored. See [CONTRIBUTING.md](CONTRIBUTING.md).

```
.claude-plugin/  plugin.json, marketplace.json
hooks/           hooks.json, emit.mjs, launch.mjs, office-mod.js (the mod)
skills/          buka, rekrut, tema, tim
team/            the built-in team (a template, installed on request)
prompts/         design guides for drafting agents and themes
bridge/          local server: transcripts, roster, skills, projects, agents, themes, claude -p runner
web/             the office: 3D and 2D renderers, panels, music, demo; vendor/ (three.js, fonts)
web/js/core/     shared by browser and bridge: event reducer, activities, demo scenario, theme checker
themes/          office, kurir, pabrik, markas, station
```

## License

MIT © beemsky. Bundled: three.js (MIT), Silkscreen and IBM Plex fonts (SIL Open Font License). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Kantor is a community project and is not affiliated with Anthropic.
