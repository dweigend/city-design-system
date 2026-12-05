import { expect, test } from 'bun:test';
import { runLocalFrameAcceptance } from '../../../../scripts/local-frame-acceptance';

test('all twelve frame-study variants meet the acceptance invariants', () => {
	const { coherent, total, variants } = runLocalFrameAcceptance();
	expect(variants.flatMap(({ failures }) => failures)).toEqual([]);
	expect(coherent).toBe(12);
	expect(total).toBe(12);
}, 30_000);
