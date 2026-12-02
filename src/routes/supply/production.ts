import type { Frame, StageMetadata } from '../_inspector/types';
import type { SupplyInput } from './descriptor';
import { districtFit } from './district';
import { createReusePicture } from './reuse';
import { yardFit } from './reuse-yard';
import { createSpongePicture } from './sponge';

export function readSupplyStage(input: SupplyInput): StageMetadata {
	if (input.picture === 'reuse')
		return { label: 'Component reuse yard', fit: yardFit, display: 'normal' };
	return {
		label:
			input.measures === 'sponge'
				? 'Two mixed-use houses with green roofs and a planted retention basin, connected to water and power'
				: 'Two mixed-use houses with bare roofs and a concrete swale, connected to water and power',
		fit: districtFit,
		display: input.transparency ? 'transparency' : 'normal'
	};
}

/** Keep one lazy district cache and one lazy yard cache for the lifetime of the viewer. */
export function createSupplyProducer() {
	const spongePicture = createSpongePicture();
	const reusePicture = createReusePicture();

	return (input: SupplyInput): Frame => {
		if (input.picture === 'reuse') {
			const reuse = reusePicture(input.step);
			const { id, massKg } = reuse.component;
			return {
				kind: 'frame',
				input,
				drawables: reuse.drawables,
				readings: [
					{ id: 'component', label: 'Component', value: id },
					{ id: 'mass', label: 'Mass', value: massKg, unit: 'kg' },
					{ id: 'condition', label: 'Condition', value: reuse.condition },
					{ id: 'step', label: 'Reuse step', value: reuse.label }
				],
				stage: {
					label: `Precast façade bay · ${id} · ${massKg.toLocaleString('en')} kg · ${reuse.condition} · ${reuse.label}`,
					fit: reuse.fit,
					display: 'normal'
				}
			};
		}
		const sponge = spongePicture(input.condition, input.measures);
		return {
			kind: 'frame',
			input,
			drawables: input.transparency ? sponge.transparent : sponge.drawables,
			readings: [
				{ id: 'cistern', label: 'Cistern', value: sponge.storage },
				{ id: 'buildings', label: 'Connected buildings', value: sponge.district.buildingIds.length }
			],
			stage: readSupplyStage(input)
		};
	};
}
