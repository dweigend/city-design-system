# Arm K measurements

Arm K ports `th26v4` from the local PEN M3 source. Bounds are in metres, ordered `[x0, x1, y0, y1, z0, z1]`. The dump includes each body's occupied CSG boxes after carving.

| Body            | Base envelope                       | Roof / parapet Z |
| --------------- | ----------------------------------- | ---------------- |
| Plinth          | `[-5, 3.2, -3.5, 4.7, 0, 1.3]`      | 1.3 / —          |
| Pink cube       | `[-5, 2.2, -2.5, 4.7, 1.3, 8.5]`    | 8.05 / 8.5       |
| Navy slab       | `[1, 3.2, -3.5, 2, 1.3, 11.4]`      | 11 / 11.4        |
| Mint body       | `[2.4, 6.6, -2.2, 1.8, 0, 9]`       | 8.65 / 9         |
| Yellow roof box | `[-3.6, -1.1, 0.6, 3, 7.45, 10.05]` | 9.75 / 10.05     |

The plinth consists of `[-5, 2.2, -2.5, 4.7, 0, 1.3]` and `[1, 3.2, -3.5, 2, 0, 1.3]`.

| Opening              | Host face | Base bounds                                                              |
| -------------------- | --------- | ------------------------------------------------------------------------ |
| Studio window        | Pink −Y   | `[-2.8, 0.6, -2.5, -1.9, 2, 6.7]`                                        |
| West portholes 1–3   | Navy −X   | X = 1, Y = [−3.28, −2.72], Z = [2.82, 3.38], [5.32, 5.88], [7.82, 8.38]  |
| Front portholes 1–3  | Navy −Y   | X = [1.82, 2.38], Y = −3.5, Z = [2.82, 3.38], [5.32, 5.88], [7.82, 8.38] |
| Navy upper slot      | Navy −X   | `[1, 1.5, -0.3, 0.8, 8.05, 10.3]`                                        |
| Yellow roof-box slot | Yellow −Y | `[-3.35, -1.35, 0.6, 0.9, 9.05, 9.45]`                                   |
| Arched door          | Mint −Y   | `[5, 6.2, -2.2, -1.7, 2.8, 5.5]`                                         |
| Upper loggia         | Mint −Y   | `[4.3, 6.1, -2.2, -0.9, 6.1, 8.1]`                                       |

| Wedge stair                              | Base measurement                 |
| ---------------------------------------- | -------------------------------- |
| Start at flight centerline               | `[1.7, -4.05, 0]`                |
| Flight reaches landing                   | X = 4.9, Z = 2.8                 |
| Landing footprint                        | X = [4.9, 6.7], Y = [−4.6, −2.2] |
| End at landing centerline on mint façade | `[5.8, -2.2, 2.8]`               |
| Landing and door threshold               | Z = 2.8                          |
| Flight width and step count              | 1.1 m and 12 steps               |

## L1–L8

L1 shows off-grid datums out of 11. L2 shows individual edge or neighbor violations and the minimum signed margin. L3 uses the projected face center when an axis is undeclared. L4 counts spacing and alignment violations. L5 counts near-miss plane pairs. L6 counts unsupported bodies or variants. L7 counts connector endpoint misses. L8 counts free literals and distinct nonzero envelope dimensions.

| Variant          |    L1 | L2 count / min m |  L3 |  L4 |  L5 |  L6 |  L7 | L8 literals / dimensions | Hard / soft |
| ---------------- | ----: | ---------------: | --: | --: | --: | --: | --: | -----------------------: | ----------: |
| `base`           | 10/11 |        12 / 0.00 |  11 |   0 |   6 |   0 |   0 |                 202 / 25 |     12 / 27 |
| `storeys-minus1` | 10/11 |       16 / -1.90 |  11 |   0 |   6 |   0 |   0 |                 202 / 25 |     16 / 27 |
| `storeys-plus1`  | 10/11 |       14 / -0.90 |  11 |   0 |   6 |   0 |   0 |                 202 / 26 |     14 / 27 |
| `width-0.8`      | 10/11 |        12 / 0.00 |  11 |   0 |   5 |   0 |   0 |                 202 / 26 |     12 / 26 |
| `width-1.4`      | 10/11 |        12 / 0.00 |  11 |   0 |   7 |   0 |   0 |                 202 / 26 |     12 / 28 |
| `extra-bay`      | 10/11 |        12 / 0.00 |  11 |   0 |   6 |   1 |   0 |                 202 / 25 |     13 / 27 |
| `tall-entrance`  |  9/11 |       18 / -0.50 |  11 |   0 |   6 |   1 |   0 |                 202 / 26 |     19 / 26 |
| `mirrored`       | 10/11 |        12 / 0.00 |  11 |   0 |   6 |   0 |   0 |                 202 / 25 |     12 / 27 |
| `seed-2`         | 10/11 |        12 / 0.00 |  11 |   0 |   6 |   0 |   0 |                 202 / 25 |     12 / 27 |

Base has insufficient clearance at 8 of 11 openings. The studio window has 0.40 m to the navy slab, and the navy upper slot touches the pink body in projection. Both porthole groups have 2.5 m vertical spacing. Pink and navy bear on the plinth, mint reaches ground, and the yellow box has an insertion path to the pink host. Both stair endpoints meet their targets.

`extra-bay` renders the base copy and incurs one unsupported-variant misfit. `tall-entrance` raises the plinth top and the pink, navy and mint bases by 1.2 m. The raised mint body loses its ground path. Every variant has at least one hard misfit. Principles unchanged.
