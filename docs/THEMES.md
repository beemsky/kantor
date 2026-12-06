# Making a theme

The quickest way is to describe the place: in the office's **Theme** drawer, or with `/kantor:tema <place>` in Claude Code. Claude writes the theme, the checker repairs or rejects it, and you keep it if you like the preview.

A theme is a folder with one `theme.json`. Built-in themes live in `themes/`; yours live in `~/.kantor/themes/<id>/` (a theme of yours with the same id as a built-in one replaces it). Copy `themes/kurir/theme.json` as a starting point: it uses custom props.

## The map

`map` is an array of equal-length strings, one character per tile, read top to bottom (at most 80 wide and 56 tall). `legend` says what each character means:

```json
"legend": {
  "#": { "type": "wall" },
  ".": { "type": "floor" },
  ",": { "type": "floor", "variant": "carpet" },
  "_": { "type": "door" },
  "D": { "type": "desk" },
  "B": { "type": "bookshelf", "base": "carpet" },
  "c": { "type": "couch", "base": "carpet2", "seat": true }
}
```

| type | Notes |
|---|---|
| `wall` | Drawn at half height in 3D, so you can see into rooms. |
| `floor` | Walkable. `variant`: `floor` (planks), `carpet`, `carpet2`, `tile`, `grass`, `dirt`, `asphalt`, `metal` (deck plates). |
| `void` | Nothing: not walkable, not drawn, the backdrop shows through. Allowed on the border. |
| `door` | Walkable. Characters arrive and leave here. |
| `desk` | A workstation. Its seat is the tile directly **below** it. The monitor shows what the agent is doing. |
| `bossdesk` | Use three in a row. The orchestrator sits **above** it, facing down. |
| `bookshelf`, `whiteboard`, `server` | Put them against the top wall of a room. Their fronts are drawn from the 2D pixel art. |
| `couch` | Add `"seat": true` so characters can sit on it. |
| `coffee`, `plant`, `table` | Decoration. |
| `prop` | Anything else, built from boxes. See below. |

`base` is the floor drawn under a piece of furniture (same names as `variant`).

The footprint need not be a rectangle: fill the unused parts with a void tile, for example `" ": { "type": "void" }`. The outermost row and column may be wall, door or void; any other tile there becomes `#`. For an open edge (a camp, a yard) use void instead of walls.

### Props

A prop is a small stack of coloured boxes on one tile, drawn in 3D and as a 3/4 sprite in 2D:

```json
"X": { "type": "prop", "label": "Mesin sortir", "base": "tile", "boxes": [
  { "size": [0.86, 0.95, 0.7], "at": [0, 0, -0.1], "color": "machine" },
  { "size": [0.5, 0.26, 0.02], "at": [0, 0.5, 0.26], "color": "#10202a", "glow": true }
]}
```

- `size`: width, height, depth in tiles (at most 1, 2, 1).
- `at`: x and z offsets from the tile centre (-0.5 to 0.5; negative z is toward the top of the map) and y, the height of the box's bottom.
- `color`: a palette key or `#rrggbb`. `glow: true` makes it light up.
- `shape` (per box, optional): `box` (default), `cylinder`, `cone`, `pyramid` (square tent roof), `prism` (gable roof), `sphere`, `dome` (half sphere, flat side down). `size` is the bounding box of the shape, `at` places it exactly like a box.
- `axis` (optional): for `cylinder`, `x` or `z` lays it on its side (pipe, wheel, tank), default upright. For `prism` the ridge runs along z; `axis: "x"` turns it to run along x.
- Optional `sprite`: `[{ "rect": [x, y, w, h], "color": "..." }]` in tile pixels (16 per tile) to draw the 2D view yourself.
- Optional `"seat": true` so characters can sit on it, like a couch.

Something bigger than a tile is several props side by side, like the van in Gudang Kurir (`J` and `j`).

```json
"T": { "type": "prop", "base": "dirt", "boxes": [
  { "size": [0.9, 0.5, 0.9], "at": [0, 0, 0], "color": "canvas" },
  { "size": [1, 0.5, 1], "at": [0, 0.5, 0], "color": "canvasTrim", "shape": "pyramid" },
  { "size": [0.2, 0.2, 0.12], "at": [0.3, 0, 0.4], "color": "#222222", "shape": "cylinder", "axis": "z" }
]}
```

## Backdrop

Optional `backdrop`: what lies outside the map and under void tiles. Without it the scene is the flat `palette.bg`. Colours are `#rrggbb`; every field except `type` is optional.

| `type` | Fields (default) |
|---|---|
| `space` | `color` (`#05060f`), `planet` (`true`: a slowly rotating Earth), `ocean` (`#1d5fa8`), `land` (`#3f8f52`). Stars are always drawn. |
| `terrain` | `color` ground (`#566f3c`), `color2` speckles (`#6a8349`), `sky` (`#9cc3e6`), `scatter`: `trees` (default), `rocks`, `none`. |
| `sky` | `color` top (`#5b9bd8`), `color2` horizon (`#cfe6f7`). Drifting clouds; for rooftops, airships. |

```json
"backdrop": { "type": "space", "planet": true }
```

## Structures

Optional `structures` (at most 16): room-sized shells drawn over a rectangle of tiles. They are decoration only: walkability still comes from the map, so draw walls or void to match.

| Field | Meaning |
|---|---|
| `type` | `tube` (arched module hull with ribs) or `tent` (canvas gable tent with poles). |
| `rect` | `[x0, y0, x1, y1]` in tiles, inclusive. |
| `axis` | `x` or `y`: which way the tube or ridge runs. Default: the longer side. |
| `color`, `trim` | Palette key or `#rrggbb`. Defaults: `hull`/`hullTrim` for tubes, `canvas`/`canvasTrim` for tents. |
| `height` | Top of the arch or ridge in tiles, 1.4 to 4 (default follows the width, 1.7 to 2.8). |
| `roof` | Opacity of the near side, 0 to 0.6 (default 0.08 tube, 0.2 tent). The far side is always solid, so characters stay visible from any angle. |
| `caps` | `false` leaves both ends open (use where modules join). Default `true`. |

```json
"structures": [
  { "type": "tube", "rect": [1, 1, 14, 6], "caps": false },
  { "type": "tent", "rect": [18, 2, 25, 7], "color": "#6f7a4e", "height": 2.4 }
]
```

In 2D a structure is drawn as an outline on the floor. In a `space` backdrop tubes also get a belly under the floor.

## Spots

Named lists of `[x, y, facing]` (facing: `up`, `down`, `left`, `right`). Add `true` as a fourth item for a seat on furniture, such as a couch.

| Spot list | Used for |
|---|---|
| `desks` | Every subagent gets a desk. Must be the tile below a `desk`. |
| `boss` | The orchestrator's seat. |
| `library`, `server`, `whiteboard`, `lounge` | Places that activities send characters to. You can add more names and refer to them from `activities`. |
| `door` | First entry is where characters appear and leave. |

## Activities

Each activity names a zone and a pose:

```json
"activities": {
  "coding":   { "zone": "home", "pose": "type", "screen": "code" },
  "research": { "zone": "library", "pose": "read" },
  "thinking": { "zone": "stay", "pose": "think" }
}
```

- Zones: `home` (own desk, or the boss seat), `stay` (wherever the character was a moment ago), `target` (next to the agent being briefed), or any spot list name.
- Poses: `sit`, `type`, `read`, `write`, `think`, `talk`, `phone`, `raise`, `coffee`.
- `screen` (home zone only): `code` or `doc`, what the monitor shows.

Activities: `arriving`, `idle`, `thinking`, `listening`, `planning`, `delegating`, `coding`, `reading`, `research`, `terminal`, `waiting`, `done`.

### Briefing at a table

By default a delegating orchestrator walks to the new agent's desk. Give `delegating` an `at` field naming a spot list and the meeting happens there instead: the orchestrator stands at the **first** spot, each briefed agent walks to one of the others, and after `ms` (3000 to 30000, default 12000, counted from the delegation) they leave for their work. The list needs at least 2 reachable spots; give 4 or more so several agents can be briefed at once.

```json
"spots": { "briefing": [[14, 3, "down"], [13, 5, "up"], [14, 5, "up"], [15, 5, "up"]] },
"activities": { "delegating": { "zone": "target", "pose": "talk", "at": "briefing", "ms": 12000 } }
```

Agents in worktree branch offices use the default behaviour.

## Rooms

Rooms drive the room tabs and the 3D camera:

```json
"rooms": [
  { "id": "work", "name": "Ruang kerja", "rect": [8, 1, 22, 16], "area": [1, 1, 23, 16] },
  { "id": "library", "name": "Perpustakaan", "rect": [1, 1, 7, 6] }
]
```

`rect` is `[x0, y0, x1, y1]` in tiles (inclusive) and is what the camera frames. A room with `area` is a catch-all: characters are counted in it only when they are in no other room.

## Palette and characters

`palette` holds every colour the renderers use; keep all keys from an existing theme. The newer keys are optional and have defaults: `grass`, `grassDot`, `dirt`, `dirtDot`, `asphalt`, `asphaltLine`, `metal`, `metalLine`, `hull`, `hullTrim`, `canvas`, `canvasTrim`. Optional `characters` overrides how people look:

```json
"characters": {
  "skins": ["#f6d2b4", "#8f5b3a"],
  "pants": ["#3b4252"],
  "shirts": { "boss": "#e5e9f0", "coder": "#3b7fd6" },
  "uniform": "#5e81ac",
  "helmet": false
}
```

Roles: `boss`, `research`, `coder`, `tester`, `security`, `docs`, `ops`, `generic`. A `color` in an agent's `.claude/agents/*.md` frontmatter always wins over the role colour.

### Outfits

| Field | Values |
|---|---|
| `outfit` | `casual` (default), `astronaut` (full suit, backpack, round visor helmet), `military` (fatigues, helmet, beret for the boss), `courier` (jacket, bag, cap; moto helmet for `ops`), `factory` (hi-vis vest, hard hat; white for the boss). |
| `headgear` | Overrides the outfit's hat: `none` (bare head; with `casual` it changes nothing), `cap`, `beret`, `helmet`, `hardhat`, `moto`, `space`. |
| `suit`, `vest`, `bag`, `gearColor` | Optional `#rrggbb`: astronaut suit, factory vest, courier bag, headgear. |

`outfit` and `headgear` take one name for everyone, or an object per role with an optional `default`. The role or agent colour stays visible as trim, so `uniform` still applies. A headgear replaces `helmet`; themes that use only `"helmet": true` look as before.

```json
"characters": { "outfit": { "default": "military", "boss": "casual" }, "headgear": { "boss": "beret" } }
```

## Music

`"ambience": { "style": "lofi" }` sets the background music, generated in the browser (no audio files). Styles: `lofi`, `space`, `warehouse`, `military`, `calm`, `party`. Leave it out and the office plays `lofi`. When everyone dances (**Iseng → Joget**), the music switches to `party` until they are dismissed, and a coffee break switches to `calm`.

## Check it

```bash
node scripts/check-theme.mjs my-theme.json         # errors and automatic repairs
node scripts/check-theme.mjs my-theme.json --save  # store it in ~/.kantor/themes
npm test                                           # the built-in themes pass with nothing to repair
```

The checker pads uneven rows, closes the border, drops spots nobody can reach from the door, adds missing desk seats, fills missing palette colours from the office theme, and points activities whose zone has no spots at the agent's own desk. It rejects a theme with no door or fewer than three reachable desks.
