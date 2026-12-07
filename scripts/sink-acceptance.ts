import { study } from './config/sink-acceptance';
import { readVariantAcceptance } from '../src/lib/world/variant-acceptance';
import {
	generate,
	sinkRanges,
	type SinkStudyParams
} from '../src/routes/architecture/modules/sink-study';

const changes: { label: string; params: SinkStudyParams }[] = [
	{ label: 'Depth min', params: { depthM: sinkRanges.depthM.min } },
	{ label: 'Depth max', params: { depthM: sinkRanges.depthM.max } },
	{ label: 'Joint 0', params: { clearanceM: sinkRanges.clearanceM.min } },
	{ label: 'Two hosts', params: { twoHosts: true } }
];
const baseline = readVariantAcceptance({
	generate,
	seeds: study.sinkSeeds,
	paramChanges: [{ label: 'Seed', params: {} }]
}).report;
const edits = readVariantAcceptance({
	generate,
	seeds: [study.sinkChangeSeed],
	paramChanges: changes
}).report;
const coherent = baseline.coherent + edits.coherent;
const total = baseline.total + edits.total;
console.log(
	JSON.stringify({ coherent, total, variants: [...baseline.variants, ...edits.variants] }, null, 2)
);
process.exitCode = coherent === total ? 0 : 1;
