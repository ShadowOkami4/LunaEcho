# LunaEcho branding

New logo, drawn from scratch. **Not wired into the dashboard yet** — `apps/dashboard/public/lunaecho-logo.png` stays as is until a design is approved.

## Concepts

`previews/concepts-sheet.png` shows them all (dark row on top, light row below):

| | Concept | Idea |
|---|---|---|
| A | **Crescent Echo** | A crescent moon (*Luna*) sending out two ripples (*Echo*), with a sparkle in its hollow. |
| B | **Moon Cat** | The old mascot made flat and geometric: a cat head inside an orbit ring, eyes closed in a smile. |
| B2 | **Moon Cat Classic** (rejected: too far from B) | B moved a little closer to the original cat: white face with a dark outline, pink inner ears, round shiny eyes, a ":3" mouth with tongue, and a planet-coloured band at the bottom of the face. |
| B3a/b/c | **Moon Cat, small nods** | B with pink inner ears + tongue (a), plus open shiny eyes (b), or open eyes only (c). |
| B4 | **Moon Cat, soft ears** | B3a with redrawn ears: taller, curved, rounded tips, with a full pink inner ear. |
| B5 | **Ear options** | B3a with tall, pointy, tilted-out or kitten (short, round) ears. |
| — | **Final** (chosen) | B3a with the kitten ears made a little bigger. Light is the main colour scheme. |
| C | **Bubble Moon** | A chat bubble holding a moon and a star: a bot that talks back. |

Sources: `concepts/concept-*.svg`.

## The logo: four versions

`previews/final-sheet.png` shows them side by side.

| File | What |
|---|---|
| `lunaecho-logo.svg` | The cat on its own, transparent background, light colours. |
| `lunaecho-app-icon-light.svg` | App icon: the cat on a pale lavender rounded tile (512×512). |
| `lunaecho-app-icon-dark.svg` | App icon: the cat on a dark navy rounded tile. Also suits the Discord avatar. |
| `lunaecho-logo-mono.svg` | One colour (black), transparent. Eyes, mouth, inner ears and the gap around the ring are real holes. `lunaecho-logo-mono-white.svg` is the same in white, for dark backgrounds. |

Extras: `lunaecho-lockup-light.svg` / `-dark.svg` put the cat next to the "LunaEcho" wordmark (text already outlined). The `-text.svg` versions keep the wordmark as live text; they need a rounded font like Quicksand or Nunito and won't match the outlined letters exactly.

`previews/` has every file rendered at 512 px and 32 px, and the lockups at 1024 px.
"Luna" uses the ink colour; "Echo" uses the orbit's gradient. The palette is pink `#FF9AD0` → lavender `#B9A2FF` → sky `#86D0FF` on dark navy `#120E2B`. The light versions use deeper tones of the same three colours (`#E0559F`, `#8B6CF0`, `#3E9BE8`) and ink `#1E1A3D`.

## Project card

`card/lunaecho-card.png` (1200×630, the usual link-preview size) and `card/lunaecho-card@2x.png` (2400×1260) are the dark project card: a tilted chat preview (level-up, now playing, AutoMod block) on the left, the logo and name on the right. `card/lunaecho-card-16x9.png` is the same design at 1600×900. The `.svg` files next to them are the layered sources. All text except the wordmark is live text in Segoe UI, so you can edit it in Affinity. The chat content is in `chatWindow()` in `build.mjs`.

## Editing in Affinity

- Open any `.svg` directly (File → Open). Layers come in named: `background`, `mark-glow`, `mark` (`mark-orbit-back-group`, `mark-head` with the ears and face, `mark-features`, `mark-orbit-front-group`), `wordmark` (`wordmark-luna-*`, `wordmark-echo-*`, one path per letter).
- Everything is plain vector paths with inline fills and simple linear/radial gradients: no CSS, no filters, no embedded images.
- In the monochrome files the cat is one compound path (`mark-head`) plus the ring (`mark-orbit`). The details are holes in it, so recolouring means changing one fill.
- The ears and inner ears are filled curves. The ring and the eye/mouth lines are strokes, so you can change their thickness; use Expand Stroke if you need pure fills.
- To get a transparent background, hide or delete the `background` layer.
- The wordmark letters are built from rounded strokes that overlap. To merge a letter into one shape, select its curves and use Add (boolean).

## Regenerating

The SVGs are generated so the geometry stays exact. After you edit in Affinity, export from there; the script is only for rebuilding from scratch.

```powershell
node branding/build.mjs
```
