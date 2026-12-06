# Designing a Kantor theme

A theme turns the office into another place (a courier warehouse, a military HQ, a factory, a kitchen, a spaceship). It is one JSON object. Read `docs/THEMES.md` for the full format; the essentials are below.

## Shape

```
{
  "name": "Gudang Kurir",
  "description": "one sentence",
  "map": ["#####...", ...],          // equal-length strings, 26-48 wide, 16-32 tall
  "legend": { "#": {"type":"wall"}, ".": {"type":"floor","variant":"tile"}, ... },
  "spots": { "desks": [], "boss": [], "library": [], "server": [], "whiteboard": [], "lounge": [], "door": [] },
  "rooms": [ {"id":"work","name":"Area kerja","rect":[x0,y0,x1,y1],"area":[0,0,W-1,H-1]}, ... ],
  "zones": { "library": "Rak paket", "server": "Mesin sortir", "whiteboard": "Papan rute", "lounge": "Pos istirahat", "boss": "Kantor supervisor" },
  "activities": { ... },             // optional; leave out to use the default mapping
  "characters": { "uniform": "#hex", "outfit": "military" },  // optional
  "ambience": { "style": "warehouse" },  // background music, see rule 7
  "backdrop": { "type": "terrain" },  // optional
  "structures": [ { "type": "tent", "rect": [x0,y0,x1,y1] } ],  // optional
  "palette": { ... }                 // colours, see below
}
```

## Rules that keep the theme working

1. The outer border is walls (`#`) or void, with one or two door tiles (`_`) in the bottom wall. Characters enter there.
2. Every agent needs a desk: a `desk` tile with a walkable floor tile directly below it (the seat). Make 10 to 14 desks, in rows with a free corridor between rows.
3. The orchestrator sits above three `bossdesk` tiles in a row, in a room with an opening, facing down.
4. Keep every spot reachable from the door through floor tiles. Never wall a room in completely; leave a gap.
5. Spot lists: `library` (where agents go to research, in front of shelves or racks), `server` (where commands run: machines, radios, consoles), `whiteboard` (planning: boards, map tables), `lounge` (break area; couch tiles with `"seat": true` may be seats, written `[x, y, "down", true]`). Each spot is `[x, y, facing]` on a floor tile. Give each list 4 to 9 spots.
6. Rooms are rectangles for the camera; make 4 to 6 named after the place. The big open room gets an `area` covering the whole map.
7. `ambience.style` is the background music, made in the browser. Pick the one that fits the place: `lofi` (calm office, cafe, studio), `space` (spaceship, lab, night, sci-fi), `warehouse` (busy upbeat work: warehouse, factory, kitchen, market), `military` (HQ, barracks, camp, command centre: drums and brass), `calm` (rain and soft piano: library, garden, clinic, temple), `party` (club, festival, arcade).

## Furniture

Built-in types: desk, bossdesk, bookshelf, whiteboard, server, coffee, plant, table, couch. For anything else, invent a `prop`, a small stack of boxes on one tile:

```
"X": { "type": "prop", "label": "Mesin sortir", "base": "tile", "boxes": [
  { "size": [0.86, 0.95, 0.7], "at": [0, 0, -0.1], "color": "machine" },
  { "size": [0.5, 0.26, 0.02], "at": [0, 0.5, 0.26], "color": "#10202a", "glow": true }
]}
```

`size` is [width, height, depth] in tiles (max 1, 2, 1). `at` is [x, y, z]: x and z offsets from the tile centre (-0.5 to 0.5, z negative is toward the top of the map), y the height of the box's bottom. `color` is a palette key or `#hex`. Use 2 to 8 boxes per prop and 3 to 6 different props, repeated around the map so the place reads at a glance. A thing bigger than a tile is several props side by side.

## Make the place look like itself

Themes must differ in layout, not only colour. Design the floor plan after the real place, then use:

- **Void** (`" ": {"type":"void"}`) for a non-rectangular footprint: separate modules joined by corridors, a camp with open edges.
- **Floors**: `variant` or `base` may be `grass`, `dirt`, `asphalt` or `metal` besides `floor`, `carpet`, `carpet2`, `tile`.
- **Backdrop**: `{"type":"space"}` (stars and a rotating Earth), `{"type":"terrain","scatter":"trees"|"rocks"|"none"}`, or `{"type":"sky"}`.
- **Structures**: `{"type":"tube"|"tent","rect":[x0,y0,x1,y1]}` puts a cutaway hull or tent over an area.
- **Shapes** in props: each box may have `"shape": "cylinder"|"cone"|"pyramid"|"prism"|"sphere"|"dome"`.
- **Outfits**: `characters.outfit` is `astronaut`, `military`, `courier`, `factory` or `casual`.
- **Briefing table**: add a `briefing` spot list around a table (first spot is the orchestrator's, 4 or more in all) and set `"activities": {"delegating": {"zone":"target","pose":"talk","at":"briefing"}}`.

## Palette

Give every key below a `#rrggbb` colour that fits the place (the dark `bg` is behind the whole scene). Keys: bg, floor, floorAlt, floorLine, tile, tileLine, carpet, carpetDot, carpet2, carpet2Dot, wall, wallTop, wallTrim, baseboard, door, doormat, desk, deskTop, deskEdge, bossDesk, bossDeskTop, monitor, screenOff, screenOn, paper, paperLine, code (array of 3-5), keyboard, chair, chairLight, shelf, shelfLight, books (array of 4-8), server, serverEdge, led, ledAlt, ledOff, board, boardFrame, ink (array of 3), pot, potDark, leaf, leafDark, couch, couchDark, coffee, coffeeAccent, cup, table, tableEdge, shadow. Add your own keys for prop colours.
