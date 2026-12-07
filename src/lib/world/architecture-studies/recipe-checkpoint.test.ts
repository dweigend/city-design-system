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
// Bear version 10 changes the run fingerprint and checkpoint checksum.
test.each([
	{
		id: 'ensemble-frames',
		fingerprint: '788e33dcba0a19c7ae5447538304787c325508497b7a82679c531547169515ca',
		checkpoint: '819c6f9e4195fd0db1bd27bc8d7f5f7b6f1fce8ecee3779d93cdda15dd324bf3',
		choices: 'c11889d596b2feb2f7c8db901cb0ca8b01c7e9c7e2fcd425b4229d1a5fe43dc5',
		geometry: '7948b3ef9f9d7bd50f7b082fc77eff2e4a1b178a88deccd5783e0ee29fad6bec',
		seed: 3,
		run: () => readFrameStudy(3, { rule: 'individual' })
	},
	{
		id: 'sink-house',
		fingerprint: 'fec2c58313e42b56c35b26e61a40c1f70ba977023d7aa4816f9136afaf66d4a9',
		checkpoint: '959eadc2d52bf83ebf6d9b2e7e57b964957305cff347acfc74c163e12ccfb4ea',
		choices: 'fcb01ac4e04e52682a4e6be121a221c6b90ae0744bf470d0e546f3549e55649f',
		geometry: 'efc7018c13c507c20b885087ef8abcc9864dd24fbe96705e97c4d3509d581bd3',
		seed: 9,
		run: () => readSinkStudy(9, {})
	},
	{
		id: 'span-ensemble',
		fingerprint: 'da5c08c8ae211cffd56dbbb99301f6ded2443463fffb1243bbdb7a7773c51af7',
		checkpoint: '7e41bc63f1a477f341bffa2c0a9a2769de92c28dc2bc42a876e1138c60c6e5c2',
		choices: '19c3e0fb21ce2adfeac3f2dce3f06a408ddad415b282e87c453caeb892488596',
		geometry: '48509f64482490e2a7fc0cd0f7b08fb912a116a5d881d347dc5ac49b50395073',
		seed: 42,
		run: () => readSpanStudy(42)
	},
	{
		id: 'shell-ensemble',
		fingerprint: 'f37618e997259cd0bb141de8f92862cbb8ee9b958bb441b65ab34daa449dda97',
		checkpoint: '5d318e75a48a335de909cb77a25d2bebab49b79ec36861772c42c28497b37c41',
		choices: '6ab9261920e176d355fddf060ac9d9eb3cc56d76b0508e7bef4c0bf5ac2eed80',
		geometry: 'b15a7ebfac3083669aaa54055dc3a16cdb70cb007afaa1f888db4f0b97a34a9d',
		seed: 19,
		run: () => readShellStudy(19)
	},
	{
		id: 'pierce-ensemble',
		fingerprint: '0717fc4e89634298b2227944ec29bd3a9628368415d67a59265d648b7d573fdd',
		checkpoint: '16cbfdf1419b30e96e47951e9e06ea2ae67083e5ec68625596cd36dff491f3db',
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
