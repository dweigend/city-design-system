import type { LabScene } from '../../../lab/kit';
import { buildArmK } from './arm-k';
import { VARIANT_IDS, type PilotArmBuilder, type VariantId } from './measure';

const arms: Readonly<Record<string, PilotArmBuilder>> = { 'pilot-k': buildArmK };

export const pilotLabEntries = new Map(
	Object.entries(arms).flatMap(
		([id, build]) =>
			[
				[id, { build, variant: 'base' }],
				...VARIANT_IDS.map((variant) => [`${id}-${variant}`, { build, variant }] as const)
			] as const
	)
);

export function readPilotLab(id: string): LabScene | undefined {
	const entry: { build: PilotArmBuilder; variant: VariantId } | undefined = pilotLabEntries.get(id);
	if (!entry) return undefined;
	return { ...entry.build(entry.variant).scene, id };
}
