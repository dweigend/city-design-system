import type { Frame } from '../_inspector/types';
import type { SupplyInput } from './descriptor';
import { districtFit } from './district';
import { createReusePicture } from './reuse';
import { yardFit } from './reuse-yard';
import { createSpongePicture } from './sponge';

/** Keep one lazy district cache and one lazy yard cache for the lifetime of the viewer. */
export function createSupplyProducer() {
	const spongePicture = createSpongePicture();
	const reusePicture = createReusePicture();

	return (input: SupplyInput): Frame => {
		if (input.picture === 'reuse') {
			const reuse = reusePicture(input.step);
			return {
				kind: 'frame',
				input,
				drawables: reuse.drawables,
				readings: [
					{ id: 'component', label: 'Component', value: reuse.component.id },
					{ id: 'mass', label: 'Mass', value: reuse.component.massKg, unit: 'kg' },
					{ id: 'condition', label: 'Condition', value: reuse.condition },
					{ id: 'step', label: 'Reuse step', value: reuse.label }
				]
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
			]
		};
	};
}

export function supplyStage(input: SupplyInput, frame: Frame) {
	if (input.picture === 'reuse') {
		const readings = new Map(frame.readings.map(({ id, value }) => [id, value]));
		const component = readings.get('component');
		const mass = readings.get('mass');
		const condition = readings.get('condition');
		const step = readings.get('step');
		return {
			label:
				component && typeof mass === 'number' && condition && step
					? `Precast façade bay · ${component} · ${mass.toLocaleString('en')} kg · ${condition} · ${step}`
					: 'Component reuse yard',
			fit: yardFit,
			display: 'normal'
		} as const;
	}
	return {
		label:
			input.measures === 'sponge'
				? 'Two mixed-use houses with green roofs and a planted retention basin, connected to water and power'
				: 'Two mixed-use houses with bare roofs and a concrete swale, connected to water and power',
		fit: districtFit,
		display: input.transparency ? 'transparency' : 'normal'
	} as const;
}
