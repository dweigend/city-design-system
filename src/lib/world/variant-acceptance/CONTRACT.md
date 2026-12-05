# Variant Acceptance

[`readVariantAcceptance`](index.ts) accepts any generator that returns [`AcceptanceInput`](types.ts). The generator supplies the architecture evidence. It can build that evidence directly, as the [fixed-input example](example.ts) does, or use one of the five study adapters exported by this module (frame, sink, span, shell, and pierce).

The run applies each named parameter set to the same ordered list of unsigned 32-bit seeds. Invalid seeds throw before generation starts. Each evaluation produces a report row and a labeled contact sheet panel. Generator and measurement errors become `input` failures with no measurements and no geometry in the panel. Diversity compares measured forms across seeds within one parameter set.

The sweep across parameters and seeds is independent of how specimens are generated. The architecture-specific boundary is in the evidence format, the helpers that measure tagged body faces and openings and check their structural, circulation, and operation evidence, and the five study adapters that assemble those inputs. A generator for another architecture study can implement the existing input contract. Extract the shared sweep only when a second domain needs the same flow with its own evidence and measurements.

The contact sheet can help locate differences between specimens. A generated contact sheet cannot replace inspecting the affected routes in a real browser and having an independent reviewer inspect the resulting screenshots. Follow [DS-70 through DS-73](../../../../docs/standards/DESIGN_STANDARDS.md#browser-and-screenshot-sign-off).
