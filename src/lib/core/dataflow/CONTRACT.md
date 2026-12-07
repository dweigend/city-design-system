# Dataflow

The evaluator resolves named ports, then runs the ready node with the smallest UTF-16 ID. Atomic operations cost one step. All budgets and seeds are unitless.

External inputs are plain data with caller-supplied revisions. Each run copies the bindings together so two bindings can still point to the same object. Update a revision when its input changes. One input ID may feed several ports; every declaration of that ID names the same kind.

The cache retains a bounded number of successful revisions per node within one evaluator. A hit makes its revision the most recent. The cache stores detached plain data or the snapshot supplied by an operation's checkpoint codec. The codec rebuilds run-owned output from that snapshot. An operation that returns opaque data without a codec runs again on each evaluation.

A JSON checkpoint preserves object references, own string-keyed properties, property descriptors, and extensibility. It binds external references and parameter references back to their matching values when the run resumes.

The fixed addition graph in [example.ts](example.ts) binds the value 2 and runs two additions to return 10.
