import { canonicalJson, compareText, encodeValidatedDoc } from './document';
import { sha256 } from './sha256';
import type { GraphDoc, GraphInputs } from './types';

export function runFingerprint(
	doc: GraphDoc,
	seed: number,
	versions: readonly string[],
	inputs: GraphInputs
) {
	const nodes = doc.nodes.map((node) => {
		const executionNode = { ...node };
		delete executionNode.position;
		return executionNode;
	});
	const inputRevisions = [...(doc.inputs ?? [])]
		.sort((a, b) => compareText(a.id, b.id))
		.map(({ id }) => [id, inputs[id].revision]);
	return sha256(
		canonicalJson([encodeValidatedDoc({ ...doc, nodes }), seed, versions, inputRevisions])
	);
}
