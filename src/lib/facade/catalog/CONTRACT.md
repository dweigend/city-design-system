# Catalog contract

- `#lib/catalog` owns live handles and GUI bindings. `world/house` owns documents, edits, IDs, seeds and builds.
- Houses and user parts keep their handle identity and insertion order until deleted.
- Builds use the current scene as site context. Document, build and result reads are detached.
- The scene GUI exposes Add house and house controls. Part controls live on each part.
- House dimensions and authored part distances are in meters. Complexity is a ratio.
- The world derives each new house's seed from its scene seed and house ID. Adoption preserves the house seed.
- See [example.ts](example.ts) for a fixed-seed scene.
