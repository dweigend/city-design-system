import { defaults } from '../../../config/house-projection';
import type { HousePartAddress } from '../../domain/house-court';
import { readDisplayPresentation } from '../focus';
import { houseLevels, houseUseColors } from '../house-projection';
import type { Drawable } from '../surface';

export type ProgramDrawing = Readonly<{
	parts: ReadonlyMap<string, HousePartAddress>;
	stock: 'transparent' | 'pencil';
}>;

export function paintHousePhase(drawable: Drawable, drawing?: ProgramDrawing): Drawable {
	const program = drawing?.parts.get(drawable.id)?.program;
	if (!program || !drawing) return drawable;
	const body = {
		...drawable,
		creaseAngleRad: defaults.plainCreaseRad,
		useColor: houseUseColors[program.use]
	};
	if (program.phase === 'retained') {
		const { stock } = drawing;
		const { treatment } = readDisplayPresentation(stock);
		return {
			...body,
			...houseLevels[stock].surfaces.mass,
			grain: undefined,
			flat: undefined,
			...(treatment === 'pencil'
				? { hatch: houseLevels[stock].hatch }
				: { fillAlpha: houseLevels[stock].fillAlpha, occlude: true })
		};
	}
	return program.use === 'greenhouse'
		? { ...body, color: '--model-acrylic', finish: 'glass', grain: undefined }
		: body;
}
