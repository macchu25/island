# Room art

Pictures for the UI rooms (spec `docs/specs/2026-11-26-ui-rooms-design.md` section 6), built headless in Blender 4.5.

```
blender -b -P art/blender/rooms.py -- market                      # everything for the market room
blender -b -P art/blender/rooms.py -- market --only backdrop      # parts: backdrop, band, keepers, props
blender -b -P art/blender/rooms.py -- market --only keepers --draft   # quick low-sample masters, no WebP
```

- `roomlib.py`: scene and light setup (same as `island.py` / `thumbs.py`: Cycles, Standard view, front sun,
  pale blue world), orthographic cameras and bust framing, small shapes, and the WebP encoder.
- `market.py`: the market room. One module per room; each defines `PARTS`.
- PNG masters go to `art/renders/rooms/<room>/` (git-ignored). WebP files go to
  `apps/web/public/assets/rooms/<room>/`. The encoder steps quality down until a file fits its budget.
- Budgets: backdrop 1600 x 900 at most 250 KB, band 1600 x 320 at most 60 KB, all of `assets/rooms` at
  most 3 MB. Checked by `apps/web/test/roomsAssets.test.ts`.
- Keepers are built from the monster recipes (`art/blender/monsters/<id>.py`) plus one prop, rendered
  straight from the scene. They never call `chemilib.finish()`, so no monster `.glb` is touched.

## Market

| File | Size (px) | What |
|---|---|---|
| backdrop.webp | 1600 x 900 | market street: 5 striped awnings, lanterns and bunting along the top, side stalls, pale far houses, cobbles; calm light centre |
| band.webp | 1600 x 320 | top 320 rows of the backdrop (awnings, lanterns, bunting) for the phone band |
| keeper-food.webp | 384 x 384 | NaCl with a pink apron (heart pocket) |
| keeper-factory.webp | 384 x 384 | Fe with a yellow hard hat; its magnet sits on the hat |
| keeper-city.webp | 384 x 384 | O2 with a periwinkle service cap and a star badge |
| keeper-tech.webp | 384 x 384 | Au with a jeweller's magnifying glass |
| awning-{food,factory,city,tech}.webp | 800 x 220 | tileable awning strip per stall (pink, peach, mint, lilac) |
| crate.webp | 384 x 288 | empty wicker crate for the sell shelf |
| slip.webp | 360 x 450 | blank order slip with a pink push-pin |
| curtain.webp | 640 x 400 | drawn curtain for a stall waiting for its next order |
| coin.webp | 160 x 160 | Xu coin with a square hole |
| hourglass.webp | 150 x 200 | hourglass for time left |
