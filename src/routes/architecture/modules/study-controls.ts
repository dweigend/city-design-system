import {
	bodyFrameRanges,
	bodyPlacementRanges,
	worldBodyFrame
} from '../../../lib/domain/module-body';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import type { InspectorGroup } from '../../../lib/ui/inspector';
import { latticeChoices, planGridChoices } from '../../../lib/world/architecture-site';
import { studyNumberControls } from './study-graph';
import { subdivisions, type ModuleStudy } from './study-model.svelte';

const radiansPerDegree = /* Exact arithmetic: radians in one degree. */ Math.PI / 180;

const choiceLabel = (id: string) => id[0].toUpperCase() + id.slice(1).replaceAll('-', ' ');
const gridItems = planGridChoices.map(({ id }) => ({ value: id, label: choiceLabel(id) }));
const subdivisionItems = subdivisions.map((id) => ({ value: id, label: choiceLabel(id) }));
const latticeLabels = { bcc: 'BCC', fcc: 'FCC', 'voronoi-3d': 'Voronoi 3D' } as const;
export const latticeItems = latticeChoices.map((id) => ({
	value: id,
	label: id === 'bcc' || id === 'fcc' || id === 'voronoi-3d' ? latticeLabels[id] : choiceLabel(id)
}));

/** Tools whose picture the Suggestions switch changes: suggested passages show only while the
 * reader connects, so only that tool offers the switch (#296). */
export const suggestionTools: readonly string[] = ['connection'];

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

/** Edits the selected module, or the largest body before a module is selected. Each setting
 * stops at the last value the validity checks accept. */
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
				onChange: (value: number) =>
					study.setLimited(fill[axis], value, bodyPlacementRanges.fill.step, (ratio) => {
						const next: [number, number, number] = [...fill];
						next[axis] = ratio;
						return study.readShapeDoc({ fill: next, setbackM });
					})
			})),
			{
				id: 'setbackM',
				label: 'Setback',
				unit: 'm',
				kind: 'number',
				...bodyPlacementRanges.setbackM,
				value: setbackM,
				commit: 'release',
				onChange: (value: number) =>
					study.setLimited(setbackM, value, bodyPlacementRanges.setbackM.step, (metres) =>
						study.readShapeDoc({ fill, setbackM: metres })
					)
			}
		]
	};
}

/** Edits the parent-relative pose of the selected body in metres and degrees, up to the last
 * pose the validity checks accept. */
export function readFrameGroup(study: ModuleStudy): InspectorGroup {
	const { yawRad, offsetM } = study.bodyFrame ?? {
		yawRad: worldBodyFrame.yawRad,
		offsetM: worldBodyFrame.originM
	};
	return {
		id: 'frame',
		label: 'Frame',
		controls: [
			{
				id: 'frameYaw',
				label: 'Frame yaw',
				unit: '°',
				kind: 'number',
				...bodyFrameRanges.yawDeg,
				value: yawRad / radiansPerDegree,
				commit: 'release',
				onChange: (value: number) =>
					study.setLimited(
						yawRad / radiansPerDegree,
						value,
						bodyFrameRanges.yawDeg.step,
						(degrees) => study.readFrameDoc({ yawRad: degrees * radiansPerDegree })
					)
			},
			...['Offset X', 'Offset Y'].map((label, axis) => ({
				id: label,
				label,
				unit: 'm',
				kind: 'number' as const,
				...bodyFrameRanges.offsetM,
				value: offsetM[axis],
				commit: 'release' as const,
				onChange: (value: number) =>
					study.setLimited(offsetM[axis], value, bodyFrameRanges.offsetM.step, (metres) => {
						const next: [number, number, number] = [...offsetM];
						next[axis] = metres;
						return study.readFrameDoc({ offsetM: next });
					})
			}))
		]
	};
}
