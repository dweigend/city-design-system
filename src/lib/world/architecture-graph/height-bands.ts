import type { Op } from '../../core/dataflow';
import { readClusters, type CellRef } from '../../domain/address-space';
import { moduleOccupancy, readFacing, type Occupancy } from '../../domain/module-body';
import type { ArchitectureSite } from '../architecture-site';
import { readAxisCells } from './axis-fill';

/** One stable body ID, its storey count, and a column mask optionally overridden on local levels. */
export type HeightBand = Readonly<{
	id: string;
	storeys: number;
	columns: readonly string[];
	levelMasks?: Readonly<Record<number, readonly string[]>>;
}>;

/** Bands ordered from the ground up. Their storey counts partition the requested height. */
export type HeightBandsParameters = Readonly<{
	bands: readonly HeightBand[];
	/** If set, this source body's occupancy is replaced by the band masks. */
	source?: string;
}>;

type BandInput = Readonly<{ site: ArchitectureSite; occupancy: Occupancy }>;

const invalid = (message: string) => ({
	ok: false as const,
	code: 'invalid-bands' as const,
	message
});

function readBandCells(site: ArchitectureSite, band: HeightBand, from: number) {
	const cells = new Set<CellRef>();
	for (let local = 0; local < band.storeys; local++) {
		const level = from + local;
		const columns = band.levelMasks?.[local] ?? band.columns;
		if (!Array.isArray(columns) || !columns.length) return;
		for (const column of columns) {
			if (typeof column !== 'string') return;
			const span = readAxisCells(site, column, level, level + 1);
			if (!span) return;
			for (const cell of span) cells.add(cell);
		}
	}
	return cells;
}

function readHeightBands({ site, occupancy }: BandInput, params: HeightBandsParameters) {
	if (!Array.isArray(params?.bands) || !params.bands.length)
		return invalid('Expected at least one height band');
	if (params.source !== undefined && ![...occupancy.values()].includes(params.source))
		return invalid('Expected an occupied source body to split');
	const filled = new Map([...occupancy].filter(([, owner]) => owner !== params.source));
	const ids = new Set(filled.values());
	const ground = new Set(
		site.lattice.nodes.flatMap(({ id, groundContact }) => (groundContact ? [id] : []))
	);
	let previous: ReadonlySet<CellRef> | undefined;
	const maxLevels = site.columns.reduce((highest, column) => Math.max(highest, column.levels), 0);
	let from = 0;
	for (const band of params.bands as readonly HeightBand[]) {
		if (
			typeof band?.id !== 'string' ||
			!band.id.trim() ||
			ids.has(band.id) ||
			!Number.isSafeInteger(band.storeys) ||
			band.storeys <= 0 ||
			from + band.storeys > maxLevels ||
			Object.keys(band.levelMasks ?? {}).some((key) => {
				const level = Number(key);
				return (
					!Number.isSafeInteger(level) ||
					String(level) !== key ||
					level < 0 ||
					level >= band.storeys
				);
			})
		)
			return invalid('Expected unique band IDs and positive in-range storey counts and masks');
		const cells = readBandCells(site, band, from);
		if (!cells || [...cells].some((cell) => filled.has(cell)))
			return invalid(`Missing or occupied cells in band ${band.id}`);
		if (!moduleOccupancy.hasBuildingRights({ ...site, rights: site.rights ?? [] }, cells))
			return invalid(`Missing building rights in band ${band.id}`);
		if (readClusters(site.space, () => true, [...cells]).length !== 1)
			return invalid(`Band ${band.id} must form one face-connected body`);
		const lower = previous;
		const supported = [...cells].some((id) => {
			const cell = site.space.cell(id);
			if (!cell) return false;
			return lower
				? cell.faces.some(
						({ across, normal }) =>
							across !== null && readFacing(normal) === 'floor' && lower.has(across)
					)
				: cell.groundJoints.some((joint) => ground.has(joint));
		});
		if (!supported)
			return invalid(`Band ${band.id} needs a bearing on the preceding band or terrain`);
		for (const cell of cells) filled.set(cell, band.id);
		ids.add(band.id);
		from += band.storeys;
		previous = cells;
	}
	return { ok: true as const, value: filled };
}

/** Fills consecutive bands on existing vertical bay addresses (FORM-8, FORM-12).
 * Each mask must form one body and bear on its predecessor. Fills are detached and retain
 * authored body IDs and existing cell IDs. This uses face adjacency, so separated tree bays
 * without a common face are outside the contract. Consumes no random draws. */
export const heightBandsOp = Object.freeze({
	id: 'height-bands' as const,
	version: '1',
	ports: { inputs: ['site', 'occupancy'], outputs: ['occupancy'] },
	portSpecs: {
		inputs: [
			{ name: 'site', kind: 'site' },
			{ name: 'occupancy', kind: 'occupancy' }
		],
		outputs: [{ name: 'occupancy', kind: 'occupancy' }]
	},
	run: readHeightBands
} satisfies Op<BandInput, Occupancy, HeightBandsParameters, 'invalid-bands'>);
