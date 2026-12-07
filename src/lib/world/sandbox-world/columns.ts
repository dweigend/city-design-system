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
		const bearingParts: Part[] = [];
		const cuts: Part[] = [];
		for (const [id, { prisms, supports, fromStorey, toStorey }] of columns) {
			const storeys = toStorey - fromStorey;
			const edited = Object.hasOwn(overrides, id)
				? Math.min(overrides[id], space.storeyCount - fromStorey)
				: storeys;
			const massStoreys = Math.max(storeys, edited);
			if (massStoreys === 0) continue;
			const bottomZ = readStoreyElevation(space, fromStorey);
			const elevationM = bottomZ - space.baseZ;
			const heightM = readStoreyElevation(space, fromStorey + massStoreys) - bottomZ;
			for (const prism of prisms) {
				parts.push({
					...prism,
					options: { ...prism.options, stories: massStoreys, heightM, elevationM }
				});
				if (edited >= storeys) continue;
				cuts.push({
					id: `trim-${cuts.length + 1}`,
					kind: 'cut',
					options: {
						type: 'trim',
						on: prism.id,
						story: edited,
						...(edited > 0 && {
							heightM: readStoreyElevation(space, fromStorey + edited) - bottomZ
						})
					}
				});
			}
			if (edited > 0) bearingParts.push(...supports);
		}
		return {
			...document,
			parts: [...parts, ...bearingParts, ...cuts],
			addedPartCountsByType: { ...document.addedPartCountsByType, trim: cuts.length }
		};
	};
}
