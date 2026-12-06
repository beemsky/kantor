# Kantor brand

## Name

**Kantor** is Indonesian for *office*. Write it with a capital K in prose and lowercase in code: the plugin, the marketplace, the slash commands (`/kantor:buka`) and the data folder (`~/.kantor`).

Short enough to say in any language, and it tells where the project comes from. It replaced the working name *Agent Office*, which two other Claude Code plugins already use.

## Lines

| | English | Bahasa Indonesia |
|---|---|---|
| Tagline | Your Claude Code team, in an office you design. | Tim Claude Code-mu, di kantor yang kamu desain sendiri. |
| One sentence | A 3D office for your Claude Code team: watch every agent work, send prompts, hire subagents with their skills, and turn the office into any place you describe. | Kantor 3D untuk tim Claude Code-mu: lihat setiap agen bekerja, kirim prompt, rekrut subagen beserta skill-nya, dan ubah kantornya jadi tempat apa pun yang kamu jelaskan. |

## Voice

Plain and a little playful, like a colleague showing you around the office. Name the real thing (a tool call, a worktree, a token count), skip hype words, and keep the Indonesian words that carry the character of the place: *rekrut*, *tim*, *tema*, *iseng*, *ngopi*, *bubar*. The interface speaks both Indonesian and English.

## Mark

An isometric room with the walls cut at half height and one agent standing inside: the same cutaway the office uses in 3D. Files: [`media/kantor-mark.svg`](media/kantor-mark.svg) and `web/assets/kantor-mark.svg`.

- Keep the colours as they are; on a busy background, put the mark on Ink.
- Leave at least a quarter of its width as empty space around it.
- Don't redraw the agent as a specific person or character.

## Colours

| | Hex | Use |
|---|---|---|
| Amber | `#ffcf6b` | The one accent: primary actions, the current selection, the mark's walls |
| Amber dark | `#e0a542` | The mark's second wall |
| Ink | `#121119` | Backgrounds |
| Panel | `#19181f` | Drawers, the dock |
| Agent violet | `#7c6cf2` | The agent in the mark |
| Text | `#ebe8f5` | Body text on Ink |
| Muted | `#8f8ba3` | Secondary text |

## Type

- **Silkscreen** (bold) for the wordmark and the names over characters: the pixel-game feel.
- **IBM Plex Sans** for the interface and documents.
- **IBM Plex Mono** for numbers, commands and code.

All three ship with the plugin under the SIL Open Font License (`web/vendor/fonts/`).

## Images

`docs/media/` holds the README screenshots, `kantor.gif`, and `social-preview.png` (1280×640), the picture shown when someone shares the repository link. Upload it in the repository's **Settings → General → Social preview**.
