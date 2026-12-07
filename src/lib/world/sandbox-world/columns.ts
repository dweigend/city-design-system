import { readStoreyElevation } from '../../domain/cell-space';
import type { SandboxPlacement } from '../../domain/sandbox-document';
import type { placeParcelHouseAsset } from '../asset-registry';
import type { Part } from '../house';

type EditColumns = NonNullable<NonNullable<Parameters<typeof placeParcelHouseAsset>[5]>['edit']>;

export function editHouseColumns(
	overrides: NonNullable<SandboxPlacement['cellOverrides']>
): EditColumns {
	return (document, space, columns) => {
		for (const id of Object.keys(overrides))
			if (!columns.has(id)) throw new RangeError('Unknown fine cell: ' + id);

		const parts: Part[] = [];
		const cuts: Part[] = [];
		for (const [id, { prisms, storeys }] of columns) {
			const edited = Object.hasOwn(overrides, id)
				? Math.min(overrides[id], space.storeyCount)
				: storeys;
			const massStoreys = Math.max(storeys, edited);
			if (massStoreys === 0) continue;
			const heightM = readStoreyElevation(space, massStoreys) - space.baseZ;
			for (const prism of prisms) {
				parts.push({ ...prism, options: { ...prism.options, stories: massStoreys, heightM } });
				if (edited >= storeys) continue;
				cuts.push({
					id: `trim-${cuts.length + 1}`,
					kind: 'cut',
					options: {
						type: 'trim',
						on: prism.id,
						story: edited,
						...(edited > 0 && { heightM: readStoreyElevation(space, edited) - space.baseZ })
					}
				});
			}
		}
		return {
			...document,
			parts: [...parts, ...cuts],
			addedPartCountsByType: { ...document.addedPartCountsByType, trim: cuts.length }
		};
	};
}
