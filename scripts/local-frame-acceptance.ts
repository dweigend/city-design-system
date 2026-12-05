import { generate, type FrameStudyRule } from '../src/routes/architecture/modules/frame-study';
import { readVariantAcceptance } from '../src/lib/world/variant-acceptance';
import { study } from './config/local-frame-acceptance';

const changes: readonly FrameStudyRule[] = ['zero', 'maximum', 'polar', 'twist'];

/** Eight seeded ensembles and four rule or yaw changes on the same recorded seed. */
export function runLocalFrameAcceptance() {
	const run = (seeds: readonly number[], rules: readonly FrameStudyRule[]) =>
		readVariantAcceptance({
			generate,
			seeds,
			paramChanges: rules.map((rule) => ({ label: rule, params: { rule } }))
		});
	const baseline = run(study.frameSeeds, ['individual']);
	const changed = run([study.frameChangeSeed], changes);
	return {
		coherent: baseline.report.coherent + changed.report.coherent,
		total: baseline.report.total + changed.report.total,
		variants: [...baseline.report.variants, ...changed.report.variants]
	};
}

if (import.meta.main) {
	const report = runLocalFrameAcceptance();
	console.log(JSON.stringify(report, null, 2));
	if (report.total !== report.coherent) process.exitCode = 1;
}
