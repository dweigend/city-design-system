import { expect, test } from 'bun:test';
import type { GraphDoc } from '../../core/dataflow';
import {
	createArchitectureStudyEvaluator,
	readFrameStudy,
	readPierceStudy,
	readShellStudy,
	readSinkStudy,
	readSpanStudy
} from './index';

function digest(value: unknown) {
	return new Bun.CryptoHasher('sha256').update(JSON.stringify(value)).digest('hex');
}

// Choices and geometry from fb0a4d12, except for span cut provenance and endpoint evidence.
// Fingerprints and checkpoints track the current operation versions and serialized seating.
// Publication version 7 changes the run fingerprint and checkpoint checksum.
test.each([
	{
		id: 'ensemble-frames',
		fingerprint: '215ddd330c345baa6f10ecf35f69ab060bc0375df3f46c850a7efa5b804d787a',
		checkpoint: '7c5c7d115f5db83183af730e7463510812c39bb104d66b764c7c0e1fd6c9526c',
		choices: 'c11889d596b2feb2f7c8db901cb0ca8b01c7e9c7e2fcd425b4229d1a5fe43dc5',
		geometry: '7948b3ef9f9d7bd50f7b082fc77eff2e4a1b178a88deccd5783e0ee29fad6bec',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		fingerprint: 'd535da0c46f08de567a96396fb8ef5b295e275b66dec98998c843a1474d95731',
		checkpoint: 'c3582e39ad139d70ac8332b4fce96d7e12aef64de18308f337a3ea6a2b8b5e29',
		choices: 'fcb01ac4e04e52682a4e6be121a221c6b90ae0744bf470d0e546f3549e55649f',
		geometry: 'efc7018c13c507c20b885087ef8abcc9864dd24fbe96705e97c4d3509d581bd3',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		fingerprint: '2943fb30161477d597c78a3f9e55e9aab857735abe657ea65cdf2afb16d3d714',
		checkpoint: '850d40a9da42a500c8540391cb49acdb7c0e61d6b4f0b576486390770301b0d5',
		choices: '19c3e0fb21ce2adfeac3f2dce3f06a408ddad415b282e87c453caeb892488596',
		geometry: '48509f64482490e2a7fc0cd0f7b08fb912a116a5d881d347dc5ac49b50395073',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		fingerprint: 'ab7e19269d22f1ed784eb87f2ef3b9a0202e3d6a6c1553a116be0e8d5267f17f',
		checkpoint: '29a7f14f0fc55431b80c672404e282bc1c5c5d1fc3d0a3e06975c0c01cfbb2dd',
		choices: '6ab9261920e176d355fddf060ac9d9eb3cc56d76b0508e7bef4c0bf5ac2eed80',
		geometry: 'b15a7ebfac3083669aaa54055dc3a16cdb70cb007afaa1f888db4f0b97a34a9d',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		fingerprint: 'b2cd3596961d4c55c13089824aa511ee4f69abe5995bf0298b6d9df16fcdb374',
		checkpoint: '4edd9558569aa3793651b02c329f44454d1151227c47290dfe128096140d5629',
		choices: '3a1a8de5b2ffa9fd5c803414c4b9a9afdf578fac0a41a504b25a4142ce245dbe',
		geometry: '6b48be7ee20817991b4e4dc6ddf13df3dcb4e8a589b12680694682e113b3923f',
		seed: 4,
		run: () => readPierceStudy(4)
	}
])('$id matches its versioned checkpoint and retains its choices and geometry', (baseline) => {
	const { doc, inputs } = baseline.run();
	const options = { seed: baseline.seed, inputs };
	const first = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 1 },
		options
	);
	if (first.status !== 'paused') throw new Error('Expected the serialized recipe checkpoint');
	expect(first.continuation.fingerprint).toBe(baseline.fingerprint);
	expect(digest(first.continuation)).toBe(baseline.checkpoint);
	const resumed = createArchitectureStudyEvaluator().advanceGraph(
		doc,
		{ stepLimit: 100, sliceSteps: 100 },
		options,
		JSON.parse(JSON.stringify(first.continuation))
	);
	if (resumed.status !== 'complete') throw new Error('Expected the resumed study to complete');
	const recipe = resumed.output.nodes[baseline.id] as { choices: unknown };
	expect(digest(recipe.choices)).toBe(baseline.choices);
	expect(digest(resumed.output.outputs.geometry)).toBe(baseline.geometry);
});

test.each([
	['span-ensemble', 'layout'],
	['random-house', 'house']
])('%s rejects an obsolete config revision at its node', (op, port) => {
	const doc: GraphDoc = {
		format: 'dataflow/1',
		nodes: [
			{
				id: 'saved',
				op,
				params: { version: 'body-model/1', configRevision: 'superseded', choices: {} }
			}
		],
		edges: [],
		outputs: { result: { node: 'saved', port } }
	};
	expect(createArchitectureStudyEvaluator().evaluateGraph(doc, { seed: 1 })).toMatchObject({
		ok: false,
		code: 'config-revision-mismatch',
		nodeId: 'saved'
	});
});
