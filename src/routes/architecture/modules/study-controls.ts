import { bodyPlacementRanges } from '../../../lib/domain/module-body';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import type { InspectorGroup } from '../../../lib/ui/inspector';
import { latticeChoices, planGridChoices } from '../../../lib/world/architecture-site';
import { studyNumberControls } from './study-graph';
import { subdivisions, type ModuleStudy } from './study-model.svelte';

const choiceLabel = (id: string) => id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
const gridItems = planGridChoices.map(({ id }) => ({ value: id, label: choiceLabel(id) }));
const subdivisionItems = subdivisions.map((id) => ({ value: id, label: choiceLabel(id) }));
const latticeLabels = { bcc: 'BCC', fcc: 'FCC', 'voronoi-3d': 'Voronoi 3D' } as const;
export const latticeItems = latticeChoices.map((id) => ({
	value: id,
	label: id === 'bcc' || id === 'fcc' || id === 'voronoi-3d' ? latticeLabels[id] : choiceLabel(id)
}));

export function readAddressGroup(
	study: ModuleStudy,
	guide: boolean,
	setGuide: (value: boolean) => void
): InspectorGroup {
	return {
		id: 'grid',
		label: 'Address space',
		controls: [
			{
				id: 'planGrid',
				label: 'Plan grid',
				kind: 'choice',
				default: defaultPlanGrid,
				value: study.grid,
				options: gridItems,
				onChange: (value: string | number) => study.setGrid(value)
			},
			...(study.canSubdivide
				? [
						{
							id: 'subdivision',
							label: 'Subdivision',
							kind: 'choice' as const,
							default: 'none',
							value: study.subdivision,
							options: subdivisionItems,
							onChange: (value: string | number) => study.setSubdivision(value)
						}
					]
				: []),
			{
				id: 'lattice',
				label: 'Lattice',
				kind: 'choice',
				default: defaultLattice,
				value: study.lattice,
				options: latticeItems,
				onChange: (value: string | number) => study.setLattice(value)
			},
			{
				...studyNumberControls.storeys,
				max: study.storeyCap,
				value: study.parameters.storeys,
				commit: 'release',
				onChange: (value: number) => study.setStoreys(value)
			},
			...(study.doc.nodes.some(({ op }) => op === 'grow-along-axis')
				? [
						{
							id: 'grow',
							label: 'Grow tower',
							kind: 'boolean' as const,
							default: false,
							value: study.parameters.steps > 0,
							onChange: (value: boolean) => study.setGrowth(value)
						}
					]
				: []),
			{
				id: 'basement',
				label: 'Basement',
				kind: 'boolean',
				default: false,
				value: study.basement,
				onChange: (value: boolean) => study.setParameter('basement', value)
			},
			{
				id: 'guide',
				label: 'Grid guide',
				kind: 'boolean',
				default: false,
				value: guide,
				onChange: setGuide
			}
		]
	};
}

/** Edits the selected module, or the first occupied body before a module is selected. */
export function readBodyGroup(study: ModuleStudy): InspectorGroup {
	const { fill, setbackM } = study.bodyShape;
	const fillLabels = ['Fill X', 'Fill Y', 'Fill Z'];
	return {
		id: 'body',
		label: 'Body',
		controls: [
			...fillLabels.map((label, axis) => ({
				id: label,
				label,
				kind: 'number' as const,
				...bodyPlacementRanges.fill,
				value: fill[axis],
				commit: 'release' as const,
				onChange: (value: number) => {
					const next: [number, number, number] = [...fill];
					next[axis] = value;
					study.setBodyShape({ fill: next, setbackM });
				}
			})),
			{
				id: 'setbackM',
				label: 'Setback',
				unit: 'm',
				kind: 'number',
				...bodyPlacementRanges.setbackM,
				value: setbackM,
				commit: 'release',
				onChange: (value: number) => study.setBodyShape({ fill, setbackM: value })
			}
		]
	};
}
