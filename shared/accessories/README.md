# Accessories

Voxel accessories, one JSON file each. `tools/build-schema.js` reads every file here into the
`headwear` and `back` items of the cosmetics schema, so the launcher's studio and the game draw
the same cubes. Original work, dedicated to the public domain (CC0).

```json
{
  "id": "top-hat", "name": "Top Hat", "about": "One line for the card",
  "slot": "headwear",                       // "headwear" (on the head) or "back" (on the body)
  "order": 2,                               // where it sits in the list
  "colors": { "color": "#1f1a2b", "second": "#c026d3" },   // its own colours (the player can change them)
  "sway": { "axis": "y", "degrees": 6, "speed": 0.08, "origin": [0, 10, 2] },  // optional, a gentle swing
  "cubes": [
    { "from": [-3.5, -15, -3.5], "to": [3.5, -9, 3.5], "color": "primary" },
    { "from": [-3.6, -10.5, -3.6], "to": [3.6, -9, 3.6], "color": "second", "glow": true,
      "rotate": { "axis": "z", "angle": 6, "origin": [0, -8.5, 0] } }
  ]
}
```

Coordinates are model pixels on the bone, as Minecraft's player model has them: y goes **down**.
The head is `x -4..4, y -8..0, z -4..4` (face at z = -4); the body is `x -4..4, y 0..12, z -2..2`
(back at z = 2). The hat layer adds half a pixel all round, the jacket a quarter.
`color` is `primary`, `second`, or a fixed `#rrggbb`; `shade` (0..2) darkens or lightens it.
`glow: true` makes that cube light up like the other cosmetics' glowing parts.
