import { study } from './config/span-acceptance';
import { readVariantAcceptance } from '../src/lib/world/variant-acceptance';
import { generate, type SpanStudyParams } from '../src/routes/architecture/modules/span-study';

const cases: readonly { label: string; params: SpanStudyParams }[] = [
	{ label: 'Deck', params: { mode: 'deck' } },
	{ label: 'Tube', params: { mode: 'tube' } },
	{ label: 'Stair', params: { mode: 'stair' } },
	{ label: 'Blocked', params: { mode: 'deck', blocked: true } }
];
const baseline = readVariantAcceptance<SpanStudyParams>({
	generate,
	seeds: study.spanSeeds,
	paramChanges: [{ label: 'Seed', params: { mode: 'deck' } }]
}).report;
const edits = readVariantAcceptance({
	generate,
	seeds: [study.spanChangeSeed],
	paramChanges: cases
}).report;
const coherent = baseline.coherent + edits.coherent;
const total = baseline.total + edits.total;
console.log(
	JSON.stringify({ coherent, total, variants: [...baseline.variants, ...edits.variants] }, null, 2)
);
process.exitCode = coherent === total ? 0 : 1;
