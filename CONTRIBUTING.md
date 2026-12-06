# Contributing to Kantor

Thanks for wanting to help. Kantor has no build step and no dependencies, so getting started takes a minute.

## Run it

```bash
git clone https://github.com/beemsky/kantor && cd kantor
npm test                                  # all tests, with a fake `claude`
node bridge/server.mjs                    # the bridge; open http://127.0.0.1:7777
node scripts/simulate.mjs --loop          # in a second terminal: a fake team run
```

To try your copy as a plugin in a real session: `claude --plugin-dir /path/to/kantor`. The bridge from an installed Kantor is replaced automatically when the version in `package.json` differs.

The office also has a demo mode with no bridge at all: `node scripts/build-standalone.mjs` and open `dist/index.html`.

## Where things live

| | |
|---|---|
| `hooks/` | What runs inside Claude Code: the event hook, the bridge launcher, the mod. These must never block or print. |
| `bridge/` | The local server: hook events, transcripts, projects, agents, themes, `claude -p` runs. Plain Node, no packages. |
| `web/js/core/` | Logic shared by the browser and the bridge, with tests: the event reducer, activities, crowd placement, the theme checker. |
| `web/js/` | The office: 2D and 3D renderers, panels, music, demo. |
| `themes/` | Built-in themes. Each must pass `node scripts/check-theme.mjs`. |

## Good first contributions

- **A theme.** Describe a place in the office (Theme → describe), polish it, and open an issue with the **Share a theme** template, or add it under `themes/<id>/` in a pull request.
- **A language.** All interface text is in `web/js/i18n.js` (Indonesian and English today).
- **A music style.** Styles are small step sequencers in `web/js/ambience.js`.

## Pull requests

- Keep a change focused, and say in the description what the office or the bridge now does differently.
- Add or update a test in `test/` when you change something in `bridge/` or `web/js/core/`.
- If it changes how the office looks, attach a screenshot.
- Interface text goes into both languages in `i18n.js`.

By contributing you agree that your work is released under the MIT license.
