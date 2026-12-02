import { Valley, type ValleySettings } from '$lib/domain/valley';
import { projectValley, readValleyKpis } from '$lib/scene/valley-projection';

// Seed selects the catchment, sinuosity shapes the channel and runoff determines incision.
export default function relief(
	input: Readonly<{ seed: number } & ValleySettings>,
	onGenerated?: () => void
) {
	const { seed, ...parameters } = input;
	// Lower relief from 1 to 0 and compare Relief and Contour interval in true meters.
	const valley = Valley.create({ seed, parameters });
	onGenerated?.();
	const projection = projectValley(valley);
	const { reliefM } = readValleyKpis(projection);
	return {
		kind: 'frame',
		input,
		drawables: projection.drawables.filter((_, i) => {
			const { slot } = projection.object.parts[i];
			return slot !== 'water' && slot !== 'water-section';
		}),
		readings: [
			{ id: 'relief', label: 'Relief', value: reliefM, unit: 'm', precision: 0 },
			{
				id: 'contour-interval',
				label: 'Contour interval',
				value: projection.contourStep,
				unit: 'm'
			}
		]
	} as const;
}
