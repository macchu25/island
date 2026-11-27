# Room art

Pictures for the UI rooms (spec `docs/specs/2026-11-26-ui-rooms-design.md`, section 6 and the style decision in
section 3b). Everything ships under `apps/web/public/assets/rooms/<room>/`.

## What ships, and where it comes from

| Room folder | File | Size (px) | Made by |
|---|---|---|---|
| market, workshop, labs, breeding, codex | backdrop.webp | 1600 x 900 | painted (image agent), converted to WebP |
| market, workshop, labs, breeding, codex | band.webp | 1600 x 320 | painted (image agent): the phone band |
| market | keeper-food.webp | 384 x 384 | Blender (this folder): NaCl with a pink apron (heart pocket) |
| market | keeper-factory.webp | 384 x 384 | Blender: Fe with a yellow hard hat; its magnet sits on the hat |
| market | keeper-city.webp | 384 x 384 | Blender: O2 with a periwinkle service cap and a star badge |
| market | keeper-tech.webp | 384 x 384 | Blender: Au with a jeweller's magnifying glass |

The Codex and Bảng tuần hoàn share the `codex` folder. Budgets: backdrop at most 250 KB, band at most 60 KB, all of
`assets/rooms` at most 3 MB; checked by `apps/web/test/roomsAssets.test.ts`.

## Blender (the market's stall keepers)

```
blender -b -P art/blender/rooms.py -- market                        # the keepers and the props (no backdrop, no band)
blender -b -P art/blender/rooms.py -- market --only keepers         # parts: keepers, props
blender -b -P art/blender/rooms.py -- market --only keepers --draft # quick low-sample masters, no WebP
```

- The painted backdrop.webp and band.webp are never touched by a plain run. The `backdrop` and `band` parts still
  render the old pastel market street; they run only with `--backdrop` (for example
  `-- market --only backdrop --backdrop`), and `--only backdrop` or `--only band` without it stops with an error
  before anything is written. Do not commit their output over the painted files.
- The `props` part renders the first market's small pictures; none of them ships now. Its files land in the same
  folder: delete them, do not commit them.
- `roomlib.py`: scene and light setup (same as `island.py` / `thumbs.py`: Cycles, Standard view, front sun,
  pale blue world), orthographic cameras and bust framing, small shapes, and the WebP encoder.
- `market.py`: the market room; it defines `PARTS`.
- PNG masters go to `art/renders/rooms/<room>/` (git-ignored). WebP files go to
  `apps/web/public/assets/rooms/<room>/`. The encoder steps quality down until a file fits its budget.
- Keepers are built from the monster recipes (`art/blender/monsters/<id>.py`) plus one prop, rendered
  straight from the scene. They never call `chemilib.finish()`, so no monster `.glb` is touched.
