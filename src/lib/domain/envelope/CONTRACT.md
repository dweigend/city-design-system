# Envelope

This compatibility entry forwards `createFacadeBands` and `createTensionPatch` to
`createBandShell` and `createTensileSail`. It is scheduled for removal in HE6.
Use the shell builders and survey types from [module-body](../module-body/index.ts).
Dimensions and sampling limits live in [the module-body shell settings](../../../config/module-body/shell.ts).
