import type { LabScene } from '../../../lab/kit';
import { buildArmH } from './arm-h';
import { buildArmK } from './arm-k';
import { buildArmR } from './arm-r';
import { VARIANT_IDS, type PilotArmBuilder, type VariantId } from './measure';
import { buildTransferTh18 } from './transfer-th18';

const arms: Readonly<Record<string, PilotArmBuilder>> = {
	'pilot-k': buildArmK,
	'pilot-r': buildArmR,
	'pilot-h': buildArmH
};

export const pilotLabEntries = new Map<string, { build: PilotArmBuilder; variant: VariantId }>(
	Object.entries(arms).flatMap(
		([id, build]) =>
			[
				[id, { build, variant: 'base' }],
				...VARIANT_IDS.map((variant) => [`${id}-${variant}`, { build, variant }] as const)
			] as const
	)
);
pilotLabEntries.set('pilot-th18', { build: buildTransferTh18, variant: 'base' });

export function readPilotLab(id: string): LabScene | undefined {
	const entry: { build: PilotArmBuilder; variant: VariantId } | undefined = pilotLabEntries.get(id);
	if (!entry) return undefined;
	return { ...entry.build(entry.variant).scene, id };
}
