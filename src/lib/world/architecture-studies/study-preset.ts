import { architectureConnections } from '../architecture-connections';
import type { Op } from '../../core/dataflow';
import { studyVersion } from './study-recipe';
import { examplePreset } from '../../../config/module-study';
import { readBayCells, type CellRef } from '../../domain/address-space';
import { gangway, type ConnectionSpec } from '../../domain/module-connection';
import {
	moduleOccupancy,
	readModuleBodies,
	readPortRef,
	type ModuleBody,
	type Occupancy
} from '../../domain/module-body';
import { carrierShowcaseOp, sculptPreset } from './showcase';
import type { Site } from './study-site';

/** What the designer has built: the occupancy, the connections placed directly and the module
 * counter that names the next new body. */
export type StudyState = Readonly<{
	occupancy: Occupancy;
	placed: readonly ConnectionSpec[];
	counter: number;
}>;

/** Reads paired cells from the shared parcel edge, using edge geometry only to order the preset. */
function seamCells(site: Site, parcel: string) {
	return site.columns
		.flatMap(({ planCellId, corners, neighbors }) => {
			const own = site.parcelsByPlanCell.get(planCellId);
			if (!own?.includes(parcel)) return [];
			return neighbors.flatMap((next, i) => {
				if (next === null || site.parcelsByPlanCell.get(next)?.includes(parcel)) return [];
				const depth = Math.min(
					corners[i].position[1],
					corners[(i + 1) % corners.length].position[1]
				);
				return [{ plan: planCellId, depth }];
			});
		})
		.sort((a, b) => a.depth - b.depth)
		.map(({ plan }) => plan);
}

function occupyBay(
	site: Site,
	occupancy: Map<CellRef, string>,
	plan: string,
	level: number,
	module: string
) {
	for (const { id } of readBayCells(site.space, `${plan}/level/${level}`))
		occupancy.set(id, module);
}

const grade = /* Exact arithmetic: grade level. */ 0;
const firstStorey = /* Exact arithmetic: level above grade. */ 1;
const secondStorey = /* Exact arithmetic: second level above grade. */ 2;

function nestedExample(site: Site, occupancy: Map<CellRef, string>) {
	const byId = new Map(site.columns.map((column) => [column.planCellId, column]));
	for (const { planCellId: a, neighbors } of site.columns) {
		const parcel = site.parcelsByPlanCell.get(a)?.[0];
		const b = neighbors.find((id) => id !== null && site.parcelsByPlanCell.get(id)?.[0] !== parcel);
		if (!b) continue;
		occupyBay(site, occupancy, a, grade, 'm1');
		occupyBay(site, occupancy, b, grade, 'm2');
		for (const level of [firstStorey, secondStorey]) {
			occupyBay(site, occupancy, a, level, 'm3');
			occupyBay(site, occupancy, b, level, 'm3');
		}
		const hanging = neighbors.find(
			(id) => id !== null && site.parcelsByPlanCell.get(id)?.[0] === parcel
		);
		if (hanging) occupyBay(site, occupancy, hanging, firstStorey, 'm4');
		const tower = byId
			.get(b)
			?.neighbors.find(
				(id) => id !== null && id !== a && site.parcelsByPlanCell.get(id)?.[0] !== parcel
			);
		if (tower)
			for (const level of [grade, firstStorey]) occupyBay(site, occupancy, tower, level, 'm5');
		return;
	}
	for (const [id, owner] of readShowcase(site)) occupancy.set(id, owner);
}

function readShowcase(site: Site) {
	const result = carrierShowcaseOp.run(site, { version: studyVersion });
	if (!result.ok) throw new RangeError(result.message);
	return result.value;
}

function buildPreset(
	site: Site,
	showcase?: Occupancy
): { state: StudyState; bodies?: readonly ModuleBody[] } {
	const occupancy = new Map<CellRef, string>();
	if (site.kind === 'carrier') {
		for (const [id, owner] of showcase ?? readShowcase(site)) occupancy.set(id, owner);
	} else if (site.kind === 'nested') nestedExample(site, occupancy);
	else {
		const [west, east] = site.parcels.map(({ id }) => seamCells(site, id));
		for (const [index, { seam, side, storeys }] of Object.values(examplePreset).entries()) {
			const plans =
				side === 'both' ? [west[seam], east[seam]] : [side === 'west' ? west[seam] : east[seam]];
			for (const plan of plans)
				for (const storey of storeys)
					if (plan) occupyBay(site, occupancy, plan, storey, `m${index + 1}`);
		}
	}
	sculptPreset(site, occupancy);
	const connected = moduleOccupancy.applyOccupancy(site, occupancy);
	if (site.kind === 'carrier') return { state: { ...connected, placed: [] } };
	const bodies = readModuleBodies(site, connected.occupancy);
	const placed = placeExampleGangway(site, connected.occupancy, bodies);
	return { state: { ...connected, placed }, bodies };
}

type Preset = ReturnType<typeof buildPreset>;

export const studyPresetOp = {
	id: 'study-preset' as const,
	version: '1',
	ports: { inputs: ['site', 'showcase'], outputs: ['state', 'occupancy', 'placed', 'bodies'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'study-site' },
			{ name: 'showcase', kind: 'occupancy', optional: true }
		],
		outputs: [
			{ name: 'state', kind: 'study-state' },
			{ name: 'occupancy', kind: 'occupancy' },
			{ name: 'placed', kind: 'connection-specs' },
			{ name: 'bodies', kind: 'module-bodies', optional: true }
		]
	},
	run({ site, showcase }, params) {
		if (params?.version !== studyVersion)
			return {
				ok: false,
				code: 'invalid-parameters',
				message: 'Expected versioned preset parameters'
			};
		const preset = buildPreset(site, showcase);
		return {
			ok: true,
			value: { ...preset, occupancy: preset.state.occupancy, placed: preset.state.placed }
		};
	}
} satisfies Op<
	Readonly<{ site: Site; showcase?: Occupancy }>,
	Preset & Pick<StudyState, 'occupancy' | 'placed'>,
	{ version: typeof studyVersion }
>;

/** Reuses the operation's addressed site and bodies for the initial editable sandbox session. */
export function readStudyPreset(site: Site): { state: StudyState; bodies?: readonly ModuleBody[] } {
	const result = studyPresetOp.run({ site }, { version: studyVersion });
	if (!result.ok) throw new RangeError(result.message);
	const { state, bodies } = result.value;
	return { state, bodies };
}

/** Places the preset within the site's building rights and fits a gangway where possible. */
export function createExample(site: Site): StudyState {
	return readStudyPreset(site).state;
}

/** The first pair of span and tower ports a gangway fits. */
function placeExampleGangway(
	site: Site,
	occupancy: Occupancy,
	bodies: readonly ModuleBody[]
): readonly ConnectionSpec[] {
	const ids = Object.keys(examplePreset);
	const span = `m${ids.indexOf('span') + 1}`;
	const tower = `m${ids.indexOf('tower') + 1}`;
	const connectionSite = { site, occupancy, bodies };
	const from = bodies.find(({ id }) => id === span);
	const to = bodies.find(({ id }) => id === tower);
	if (!from || !to) return [];
	const byStart = Map.groupBy(gangway.pairs({ ...connectionSite, bodies: [from, to] }), ([a]) => a);
	for (const a of from.ports) {
		for (const [, b] of byStart.get(a) ?? []) {
			if (b.owner !== tower) continue;
			const { placement } = architectureConnections.connect(
				{
					site: connectionSite,
					placed: [],
					ends: [readPortRef(a), readPortRef(b)]
				},
				{ suggestions: false }
			);
			if (placement?.kind === 'gangway') return [placement];
		}
	}
	return [];
}
