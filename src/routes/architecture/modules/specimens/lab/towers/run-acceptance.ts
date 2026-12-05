// bun src/routes/architecture/modules/specimens/lab/towers/run-acceptance.ts [out.json]
import { writeFileSync } from 'node:fs';
import { runVariantAcceptance } from '../../../../../../lib/world/variant-acceptance';
import { generate, towerParamChanges, type TowerParams } from './generate';

export const towerSeeds = [3, 7, 11, 19, 23, 42, 57, 88] as const;
export const changeSeed = 7;

const base = runVariantAcceptance<TowerParams>({ generate, seeds: towerSeeds, paramChanges: [{ label: 'default', params: {} }] });
const changes = runVariantAcceptance<TowerParams>({ generate, seeds: [changeSeed], paramChanges: towerParamChanges });
const variants = [...base.report.variants, ...changes.report.variants];
const coherent = variants.filter(({ failures }) => !failures.length).length;
for (const { label, seed, failures } of variants)
	console.log(`${failures.length ? 'FAIL' : 'ok  '} ${label} seed ${seed}`, [...new Map(failures.map((f) => [f.rule + f.message, f])).values()].map((f) => `${f.rule}: ${f.message} [${f.subjects.join(' ')}]${f.measured !== undefined ? ' ' + f.measured : ''}`).join(' | '));
console.log(`coherent ${coherent}/${variants.length}`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ coherent, total: variants.length, variants, diversity: [...base.report.diversity, ...changes.report.diversity] }, null, 1));
