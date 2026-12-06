---
name: buka
description: Opens Kantor, the 3D office where this session's agents appear as characters. Use when the user asks to open, show or start the office, Kantor, or the agent visualizer.
---

Start the Kantor bridge if it is not running, then give the user the address.

1. Run this command. It returns at once; it starts the bridge in the background only when none is running:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/hooks/launch.mjs" < /dev/null
   ```

   On Windows PowerShell, leave out `< /dev/null`.

2. Tell the user to open **http://127.0.0.1:7777** in their browser. If they set `KANTOR_PORT`, use that port instead.

3. Mention, in one line each, what they can do there: send a prompt to this session or start a new one from the dock at the bottom, hire a new subagent from Tim, see worktrees and folders in Proyek, and switch or create themes in Tema (all three open from the top bar).

If the page does not load, read `~/.kantor/bridge.log` (or `~/.agent-office/bridge.log` on an install from before the rename) and report the last lines.
