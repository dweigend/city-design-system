# House Engine

One universal, style-free house engine: one pure TypeScript pipeline over one `HouseDocument`, one shared vocabulary, no dataflow graph and no graph editor for houses. It replaces the two building systems of `/architecture`: house-court on `cell-space`, and the module/body dataflow graph with its labs. Epic #335; this page is delivered by HE1 (#336).

Status: target design. HE1 delivers the vocabulary, the document and read shapes and the signatures of the world functions in [`world/house`](../../src/lib/world/house/index.ts), and the accepted examples in [`contract.test.ts`](../../src/lib/world/house/contract.test.ts) (world level) and [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) (facade level). Nothing builds a house through this engine yet. Planned modules below are marked **planned**; they are not delivered functionality.

## Owner decisions

These decisions are binding. Do not reopen them in a package.

1. One universal, style-free engine. Typology (arrangement of bodies) and style (shape vocabulary) are templates; both are structure-agnostic.
2. A template switch is always possible. The same document gives the same house. Switching back without edits in between restores the previous house exactly; edits made meanwhile belong to the house.
3. Every house, including city stock, runs the same statics (bear and gravity). No fast path, no special rules.
4. Repository naming wins over #327 and #330: `delete` and `read`, never `remove` or `get`.
5. The load path `structure: 'stack' | 'frame'` is separate from a visible, deletable `frame` part. The local axes of a body are its `pose`. The `envelope` of #330 becomes a `shell` part.
6. Saved worlds take one version bump to `city-assets/5` and `sandbox/5` (`/4` is live), with a one-time conversion and no legacy generator.
7. No dataflow graph for houses and no graph editor. A house is a plain TypeScript pipeline over one document. Typologies are step lists in code.
8. One shared vocabulary. Roles and part kinds mean the same in every typology and style. Parts keep their role across a typology switch. No synonyms, no namespaces.
9. Decide, do not reconcile: conflicting issues are closed or amended.

## Pipeline

A house is a pure function of one `HouseDocument` and its build context. The typology emits the base parts, the user parts follow, and one fixed tail runs for every house.

```text
HouseDocument
  → typology(input)                 base parts (code)
  → base parts + user parts         applied in application order
       mass → pose → cut → shell → span      body stage
       frame                                 structure stage, inside bear
       dress                                 dress stage
  → bear → dress → loads → gravity → checks  fixed tail
  → HouseBuild → projectHouse (scene, HE5) | readHouseObject (world/house, city stock, HE5)
```

**Application order.** One sort key orders every part: stage (body → structure → dress), then kind inside the body stage (mass → pose → cut → shell → span), then origin (typology parts before user parts), then insertion order. `read().parts` lists the parts in exactly this order. A user `pose` added before its `mass` therefore still applies after it.

## Vocabulary

This is the complete list. The [glossary](../standards/GLOSSARY.md#3-architecture-building--form-vocabulary) owns the translations.

| Term        | Meaning                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `house`     | One building on one site. It owns one `HouseDocument` with the id `house-<n>`.                                                                                                 |
| `site`      | Where the house stands: parcel cells or a free polygon (`at`, `rotate`, `footprint`, `align`).                                                                                 |
| `story`     | One level of the address space.                                                                                                                                                |
| `body`      | One solid volume of the house. A typology body is `<role>-<n>` (`wing-1`); a user body is named by the id of the `mass` part that created it (`capsule-1`).                    |
| `role`      | The shared name of bodies, from one list: `base`, `core`, `wing`, `shaft`, `crown`, `annex`. As a target, a bare role (`wing`) addresses all bodies of that role.              |
| `port`      | An attachment of one body on one of six sides: `<body>.<north\|east\|south\|west\|top\|bottom>`, such as `wing-1.east` or `capsule-1.top`.                                     |
| `part`      | One entry in the house: kind, type, target and parameters. Typologies emit parts and users add parts. The same type follows the same rules. User parts carry ids `<type>-<n>`. |
| `kind`      | What a part does. Exactly seven: `mass`, `pose`, `cut`, `shell`, `span`, `frame`, `dress`.                                                                                     |
| `type`      | Which variant of its kind a part is. No type name equals a role or a type of another kind.                                                                                     |
| `on`        | The target of a part: a role, a body or a port, nothing else. Absent means the whole house.                                                                                    |
| `typology`  | The arrangement of bodies: a function emitting base parts. `courtyard`, `row`, `tower`, `hall`.                                                                                |
| `style`     | The vocabulary of shapes: default body profiles, roofs, openings, rims and role slots. `neutral`, `memphis`, `archigram`, `organic`.                                           |
| `structure` | The load path: `stack` or `frame`. A document field, not a part kind.                                                                                                          |
| `slot`      | A named surface role (the glossary's material role slot). The scene assigns its material. Not a spatial occupied slot.                                                         |

Disambiguation: a house `part` is not the `Part` of a placeable object in `core/object`. The kind `span` connects ports; it is not a span distance. The role `shaft` is a body; a void cut is the `cut` type `well`. A typology arranges bodies; `HouseResult.figures` are measured numbers of a build.

| Kind    | Types                                                                                       | Stage     | Absorbs today                                                                 |
| ------- | ------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------- |
| `mass`  | `box`, `round`, `chamfer`, `capsule`, `pod`, `ribbon`, `basement`                           | body      | fills, massing, setback and porous, body-free, body-ribbon, house-court fills |
| `pose`  | `turn` (yaw, pitch, roll, pivot, offset), `polar`, `twist`, `setback`, `cantilever`, `hang` | body      | body frame parameters, polar frame, body-cantilever and body-suspend          |
| `cut`   | `court`, `well`, `passage`, `arch`, `recess`, `loggia`, `sink`, `pierce`                    | body      | body-insert, body-hollow, pierce                                              |
| `shell` | `plate`, `perforated`, `band`, `tensile-sail`                                               | body      | body-shell, `domain/envelope`                                                 |
| `span`  | `deck`, `stair`, `ramp`, `tube`; requires `from` and `to` ports (between houses: #331)      | body      | body-span, external stair, module connection                                  |
| `frame` | `grid`, `braced`, `diagrid`, `exoskeleton`, `mast`, `fanned-truss`                          | structure | city-volume lattice bars, house-court mast and frame                          |
| `dress` | `roof`, `opening`, `field`, `planting`, `asset` (takes `asset: '<asset id>'`)               | dress     | house-court roofs, openings, dress and faces, roof occupancy, assets          |

[`partKinds`](../../src/lib/world/house/contract.ts) holds this table as data, in application order. The types of each kind are derived from it. A contract test keeps every type name distinct from the roles and from the types of the other kinds. `structure: 'stack' | 'frame'` is a document field, not a part kind, so the `frame` kind and the `frame` load path are deliberately one word with two owners (decision 5); the glossary's _stack_ zone is a different term.

### Bodies and addressing

- **Typology bodies** are `<role>-<n>`, numbered per role in the typology's emission order. A skipped typology `mass` still consumes its number. They are a pure function of typology, variation and inputs.
- **User bodies** are addressed by the id of the `mass` part that created them (`box-2`, `capsule-1`). Part ids are never reused, so deleting one user body never retargets a part on another.
- **Ports** are `<body>.<side>` for both (`wing-1.east`, `capsule-1.east`).
- **A bare role** (`on: 'wing'`) addresses all bodies of that role, typology and user. Such a part is `applied` when it fits at least one body; its reading lists the bodies it did not fit, each with its reason (`skippedBodies`). A part on one body or one port is applied or skipped.
- **Fixed at add.** A part's `kind`, `type` and, for `mass`, `role` never change. `part.set()` edits the other options; to change them, delete the part and add a new one. So a part id always names the right type.

### Rules

- **One roof owner.** The style gives the default roof. A `dress` part of type `roof` on the same body replaces it.
- **Roles survive a switch.** A typology switch keeps every user part and its target. A part whose target the new typology lacks is skipped, not deleted, and it never moves to another body.
- **Skipping.** A part whose target is missing or which fails is skipped with a reason. A skipped part draws no random numbers. Its dependants are skipped transitively.
- **Nothing is deleted by the engine.** Only `part.delete()` removes a part from the document.

### Skip reasons

| Reason           | Meaning                                                                         |
| ---------------- | ------------------------------------------------------------------------------- |
| `missing-target` | The role, body or port named by `on`, `from`, `to` or `through` does not exist. |
| `skipped-target` | The target exists in the document but the part that creates it was skipped.     |
| `no-fit`         | The part does not fit its target: reach or height bounds fail.                  |
| `collision`      | The part would overlap a solid it may not enter.                                |

## Syntax

The public entry is the facade module `facade/catalog`, imported as `#lib/catalog` (planned, HE5; see [Handles and the GUI seam](#handles-and-the-gui-seam)). Verbs follow the [naming conventions](../standards/NAMING_CONVENTIONS.md#house-engine).

```ts
import { createScene } from '#lib/catalog';

const scene = createScene({ seed: 7 });
const house = scene.addHouse({ typology: 'courtyard', style: 'memphis' }); // zero-arg also valid
house.set({ width: 12, height: 10.5, complexity: 0.4, structure: 'stack' });

const annexPart = house.add('mass', { type: 'box', role: 'annex' }); // part box-1 makes body box-1
const stairPart = house.add('span', { type: 'stair', from: 'wing-1.west', to: 'box-1.east' });
house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 }); // one typology body
house.add('dress', { type: 'roof', on: 'core-1', shape: 'dome' });
house.add('dress', { type: 'asset', on: 'core-1', asset: 'porthole' });
house.add('frame', { type: 'mast' }); // no target: the whole house
house.add('shell', { type: 'tensile-sail', on: 'core-1' });
house.add('pose', { type: 'turn', on: 'wing', yaw: 0.3 }); // a bare role: every wing
annexPart.set({ stories: 3 }); // options only; kind, type and role stay

house.set({ style: 'archigram' }); // other shapes, same parts
house.set({ typology: 'tower' }); // parts keep their targets; misfits are skipped with a reason
house.set({ typology: 'courtyard', style: 'memphis' }); // same document → same house

stairPart.delete();
house.reroll(); // next variation, parts stay
const courtyardVariants = house.variants(5); // five detached documents, variations +1 … +5
scene.addHouse(courtyardVariants[2]); // adopts one as a new house
const { figures, checks, parts } = house.read(); // parts in application order
const restoredScene = createScene(scene.toJSON()); // identical state
const [restoredCourtyard] = restoredScene.listHouses();
const restoredParts = restoredCourtyard.listParts();
```

A typology in code (HE4) emits typology parts with `createPart`. It reads `width`, `height`, `complexity`, `stories` (derived by the engine from `height` and the story height of the address space) and `random`. A number that needs a draw is a `DrawnNumber`: the engine calls it only after the part's target check passed, so a skipped part draws nothing.

```ts
export const tower: Typology = ({ width, stories, random }) => [
	createPart('mass', { type: 'box', role: 'base', width, stories: 2 }), // base-1
	createPart('mass', { type: 'box', role: 'shaft', on: 'base-1', stories: stories - 3 }), // shaft-1
	createPart('pose', {
		type: 'twist',
		on: 'shaft-1',
		angle: () => random.derive('shaft-1/twist-angle').number({ min: 0, max: 0.4 })
	}),
	createPart('mass', { type: 'round', role: 'crown', on: 'shaft-1', stories: 1 }), // crown-1
	createPart('mass', { type: 'box', role: 'core', through: ['base-1', 'shaft-1', 'crown-1'] }) // core-1
];
```

## Document and determinism

```ts
type HouseDocument = Readonly<{
	version: 'house/1';
	id: HouseId; // `house-<n>`, minted from the scene's addedHouseCount
	seed: number; // defaults to Random.create({ seed: sceneSeed }).derive('house/' + id).seed
	variation: number; // reroll() increments it
	site: HouseSite;
	typology: TypologyId;
	style: StyleId;
	structure: 'stack' | 'frame';
	inputs: { width: number; height: number; complexity: number };
	slots: SlotOverrides;
	addedPartCountsByType: Partial<Record<PartType, number>>; // parts ever added per type
	parts: readonly Part[]; // user parts only; typology parts are derived on every build
}>;

type SceneDocument = Readonly<{
	version: 'scene/1';
	seed: number;
	addedHouseCount: number; // houses ever added; ids are `house-<n>`
	houses: readonly HouseDocument[];
}>;
```

- `buildHouse(document, context)` is pure. The context is the address space of the site, the neighbor faces and the engine revision. The cache key is the full argument list.
- **Random streams** derive from stable identity, never from call order. A stream key is a list of segments joined with `/`; a segment never contains `/`. Each key becomes a [`derive`](../../src/lib/core/random/index.ts) child of the house stream `Random.create({ seed: document.seed })` ([PD-2 to PD-7](../standards/PROCEDURAL_PRINCIPLES.md#1-determinism)):
  - typology parts: `typology/<typologyId>/<variation>/<bodyId>/<purpose>`; the typology receives `random` keyed `typology/<typologyId>/<variation>` and derives `<bodyId>/<purpose>` per body;
  - user parts: `part/<partId>/<purpose>`;
  - dress: `dress/<style>/<variation>/<bodyId>/<faceId>/<story>/<purpose>`.
- A draw happens only after the part's target check passed. A skipped part draws nothing, so adding a part that cannot apply leaves every other draw unchanged. A reading shows drawn numbers resolved; a skipped part shows none.
- **Part ids** are `<type>-<n>`, such as `loggia-1` or `stair-2`. `addedPartCountsByType` counts every part ever added per type and never decreases, so ids are never reused. Because no type name equals a role or another kind's type, a part id never equals a typology body id or another part's id. A new part is appended to `parts`.
- **House ids** are `house-<n>`. Adding a house increments `addedHouseCount` and mints `house-<addedHouseCount>`, skipping ids already in the scene. Deleted ids are never reused.
- **Adoption.** `scene.addHouse(document)` keeps the document's id when no house in the scene has it and otherwise mints a fresh id as above.
- **Reroll and variants.** `reroll()` increments `variation`; every stream key changes and every part stays. `variants(n)` returns `n` detached documents with variations `variation + 1` … `variation + n`; nothing is added to the scene.
- **Switching** writes only `typology` or `style`. Switching back restores the earlier document and therefore the earlier house.
- `scene.toJSON()` returns the `SceneDocument`; `createScene(json)` restores it. How `sandbox/5` embeds it is decided in HE5.

## World functions

`world/house` owns every document rule: id minting, counters, the default seed, adoption ids, reroll, variants and switching. All are pure functions over documents; the facade only calls them and holds no rule. HE1 declares their signatures as `HouseFunctions` in [`contract.ts`](../../src/lib/world/house/contract.ts); HE4 exports them (#339).

| Function                                           | Result                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `createHouseDocument({ id, sceneSeed, settings })` | A new house document with defaults and the derived seed.                                             |
| `createEditedHouse(document, edit)`                | The document after one `HouseEdit`: `set`, `add-part`, `set-part`, `delete-part`, `reroll`.          |
| `createSceneDocument({ seed })`                    | An empty scene document.                                                                             |
| `createEditedScene(scene, edit)`                   | The scene after one `SceneEdit`: `add-house` (settings or a document), `edit-house`, `delete-house`. |
| `listHouseVariants(document, count)`               | `count` detached documents with the next variations.                                                 |
| `buildHouse(document, context)`                    | A `HouseBuild`: the read shape plus geometry (HE4).                                                  |
| `readHouse(build)`                                 | The detached `HouseResult`: `figures`, `checks`, `parts`.                                            |
| `validateHouse(data)`, `validateScene(data)`       | A checked document from decoded data; `TypeError` or `RangeError` otherwise.                         |
| `listTypologies()`, `listStyles()`                 | The ids in table order.                                                                              |
| `createPart(kind, options)`                        | One typology part inside a typology step list.                                                       |

## Contract examples

The accepted examples are written in the target syntax as `test.todo` until the milestone in their name lands. Run them early with `bun test --todo`. Fix the implementation, never the examples.

World level, [`contract.test.ts`](../../src/lib/world/house/contract.test.ts):

1. HE4: `buildHouse` is pure; equal arguments give equal builds and the document stays unchanged.
2. HE4: switching style or typology changes the document and the build; switching back restores both.
3. HE4: part ids are minted per type and house ids per scene, never reused; adoption mints a fresh id when the id is taken.
4. HE4: variants are detached documents with the next variations.
5. HE4: a skipped typology twist never draws its angle.
6. HE4: the tower typology names its bodies per role and draws per body (the example above).

Facade level, [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) (HE5 moves it to the facade):

1. HE5: a zero-argument house applies all its typology parts.
2. HE5: the target-syntax user parts all apply on the memphis courtyard.
3. HE5: style A → B → A changes the selector and the build, then equals an independent snapshot of A.
4. HE5: typology A → B → A without edits does the same.
5. HE5: edits made in typology B equal a replay of the final document, in `read()` and `toJSON()`.
6. HE5: `reroll()` changes `read()`; `variants(n)` yields the next variations and adds nothing.
7. HE5: a scene restored from `toJSON` mid-sequence continues identically, also after a deleted house.
8. HE5: a restored scene lists its houses and their parts as handles.
9. HE5: parts apply by kind, then typology before user, then insertion order.
10. HE5: part ids name their type, count per type and are never reused.
11. HE5: a part without its target is skipped with `missing-target`, its dependant with `skipped-target`, and neither draws.
12. HE5: deleting the first of two user bodies keeps the second one's parts in place.
13. HE5: switching to a typology with more wings moves no user part.
14. HE5: an adopted document keeps its id when free and gets a fresh id otherwise.
15. HE4: every typology builds on both structures in every style, with at least one typology mass.
16. HE4: a loaded roof conserves force from roof to ground.
17. HE4: each of the 27 test houses (`th-01` to `th-27`) builds as a fixture on a typology.

## Handles and the GUI seam

**Facade path (decided).** The facade is a sixth library layer above scene: `src/lib/facade/<module>/`. Routes may import it; no library layer does. It may import core (types and runtime), world and scene; never domain or UI, never Svelte, SvelteKit app imports, Bits UI, Lucide or three.js. Its first module is `src/lib/facade/catalog/`, imported as `#lib/catalog` through the `imports` field of `package.json`, which HE5 adds together with the module. The layer prefix separates `facade/catalog` from `core/catalog`, as it separates `domain/material` from `scene/material`. HE1 extends the layer tooling, each check with a failing probe in `scripts/fixtures/rules` or the catalogue tests: dependency-cruiser (`downward-only-facade`, the lower layers' rules, `headless-imports`, module paths), the ESLint library paths, the naming check (verb `create`), the module catalogue and the typology inventory. See [Architecture](../standards/ARCHITECTURE.md#facade-layer).

**Handles.** `createScene` returns a scene handle; `scene.addHouse` returns a house handle; `house.add` returns a part handle. After a restore, `scene.listHouses()` and `house.listParts()` return handles again. Handles call the world functions and hold no rule. Their verbs form a closed list ([NC-52](../standards/NAMING_CONVENTIONS.md#house-engine)). Never `get` or `remove` (owner decision 4).

| Handle | Writes                                                  | Reads                           | `.gui` exposes                                      | GUI children     |
| ------ | ------------------------------------------------------- | ------------------------------- | --------------------------------------------------- | ---------------- |
| scene  | `addHouse` (settings or a document)                     | `listHouses`, `toJSON`          | scene settings                                      | its houses       |
| house  | `set` (document fields), `add`, `reroll`, `delete`      | `read`, `listParts`, `variants` | document fields plus the actions `reroll`, `delete` | its part handles |
| part   | `set` (its options, never kind, type or role), `delete` | `read`                          | its part options plus the action `delete`           | —                |

**GUI seam (reference only).** `core/gui` (owned by the parameter GUI package P2, #343) exports `GuiTarget` and `GuiContainer` with `children()`. `facade/catalog` implements `.gui` on the scene, house and part handles and makes the scene and house handles `GuiContainer`s. Parts are children of their house, never flattened into `house.gui`. GUI targets use `read()` and `delete()` only. HE1 implements none of this; the handle shapes the examples rely on are declared in [`house-examples.test.ts`](../../src/lib/world/house/house-examples.test.ts) and move to the facade in HE5.

## Modules after migration

| Layer  | Module                                                          | Status   | Role                                                                                                                                                   | Replaces                                                   |
| ------ | --------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| domain | `cell-space`                                                    | kept     | 2D parcel subdivision, parcel story sizing                                                                                                             | + helpers from `house-site` and `massing`                  |
| domain | `address-space`                                                 | kept     | The only 3D grid                                                                                                                                       | —                                                          |
| domain | `module-body`                                                   | kept     | Bodies, faces (`BodyFace` moves here), ports, cut kernels, shell including the tensile patch                                                           | + `envelope` patch                                         |
| domain | `house-dress`                                                   | planned  | Style rows, roofs, openings, fields, planting, dead loads; peers `module-body`, `material`                                                             | house-court styles, dress, faces, roofs                    |
| domain | `module-connection`, `structure`, `material`, `volume-passport` | kept     | —                                                                                                                                                      | —                                                          |
| world  | `house`                                                         | contract | `HouseDocument`, `SceneDocument`, part table, typologies, pipeline and the [world functions](#world-functions); `readHouseObject` for city stock (HE5) | `architecture-graph`, `architecture-studies`, `house-site` |
| world  | `architecture-site`                                             | kept     | Site to address space, `polygon` plan kind, shared block space                                                                                         | —                                                          |
| world  | `architecture-structure`                                        | kept     | Stack, frame (accepts altered bodies), frame parts, load resolution                                                                                    | + one bar generator                                        |
| world  | `city-site`                                                     | kept     | Non-house leftovers of `house-site` (park mask, story elevation)                                                                                       | —                                                          |
| scene  | `house-projection`                                              | kept     | One `projectHouse` for chapter, sandbox and city stock                                                                                                 | `architecture-projection`, `structure-projection`          |
| facade | `catalog`                                                       | planned  | `createScene`, handles, `toJSON`, a lazy `mount` onto a stage (HE5)                                                                                    | —                                                          |
| config | `house-dress`, `module-body`, `house`                           | planned  | Tunables                                                                                                                                               | `house-court`, `module-study`, `architecture-study`        |
| routes | `architecture`                                                  | kept     | One viewer and an inspector listing parts                                                                                                              | labs, study session, graph panel                           |

`contract` means HE1 delivered the vocabulary, the document and read shapes and the world function signatures only. HE4 delivers the functions in the same module.

**Deleted outright (HE6):** `domain/massing`, `domain/house-court`, `domain/envelope`, `world/architecture-graph`, `world/architecture-studies`, `world/architecture-connections`, `world/house-site`, `scene/architecture-projection`, the graph panel and study worker in routes, lab code and lab CSS, `config/house-court`, `config/module-study`, `config/architecture-study`. `core/dataflow` leaves the house path; its remaining consumers `domain/address-space` and `world/variant-acceptance` are checked before it goes. HE1 already deleted `domain/panel-rationalize` and `config/panel-rationalize`, which had no consumer.

Expected size: about 62.7k to 29k non-test lines. The library shrinks by about 40 %, routes by about 88 %. Geometry kernels, statics and material stay.

## Migration

Each milestone closes with a council.

| ID  | Issue | Milestone                                                                                                                                                                                |
| --- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HE1 | #336  | Contracts and rules: this page, the facade layer in [Architecture](../standards/ARCHITECTURE.md#facade-layer), vocabulary, `world/house` contract, examples, delete `panel-rationalize`. |
| HE2 | #337  | Domain: `BodyFace` into `module-body`, build `house-dress`, fold `envelope` into `shell`, rehome `house-site` and `massing` helpers.                                                     |
| HE3 | #338  | Structure and site: frame accepts altered bodies, one bar generator for `frame` parts, dead loads into gravity, `polygon` site, neighbor context, statics budget (#321).                 |
| HE4 | #339  | Engine: `world/house` with the four typologies (#295) and the 27 test houses as fixtures (#234, #233).                                                                                   |
| HE5 | #340  | Consumers: facade (#327, #330), one projection, `/5` conversion, city stock, sandbox, vertical city, story valley, `/architecture` viewer.                                               |
| HE6 | #341  | Delete everything listed as deleted outright.                                                                                                                                            |

## Retired terms

Do not use these names for houses in new code or documents. They disappear with their modules in HE6.

| Retired                    | Use instead                       |
| -------------------------- | --------------------------------- |
| module study               | house (with a typology and parts) |
| graph document for houses  | `HouseDocument`                   |
| `envelope`                 | a `shell` part                    |
| house-court style          | `style`                           |
| `remove`, `get` on handles | `delete`, `read`                  |

## Planned seams

These parts of the contract are opaque on purpose. The named milestone fixes each one with an accepted example; do not guess them before.

| Seam                       | Owner | Open question                                                                                         |
| -------------------------- | ----- | ----------------------------------------------------------------------------------------------------- |
| `HouseSite`                | HE3   | Fields `at`, `rotate`, `footprint`, `align` and the parcel or polygon variant.                        |
| `HouseBuildContext`        | HE3   | The address space and neighbor faces a build reads.                                                   |
| `HouseResult.checks`       | HE3   | Statics checks and their read shape.                                                                  |
| `HouseResult.figures`      | HE4   | Measured figures of a build.                                                                          |
| `HouseBuild.geometry`      | HE4   | The geometry `projectHouse` draws.                                                                    |
| Per-type parameters        | HE4   | Parameters beyond those in the syntax, such as `pose` `pivot` and `offset` and the roof `shape` list. |
| Document defaults          | HE4   | The typology, style, structure and inputs of a zero-argument house (`config/house`).                  |
| `SlotOverrides`            | HE5   | The value of a slot override.                                                                         |
| `scene.gui` fields         | HE5   | Which scene settings the scene GUI target exposes, with P2 (#343).                                    |
| `sandbox/5` embedding      | HE5   | How the saved sandbox embeds `scene/1`.                                                               |
| `readHouseObject`, `mount` | HE5   | The city-stock object of a house (`world/house`) and the lazy stage mount (`facade/catalog`).         |
