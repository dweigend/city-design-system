/** Module: Resolves the display level of each subsystem from a focus choice. */
import type { SurfaceLevel } from '../../domain/material';
import { readSurfaceDistanceLevel } from '../surface';

/** The five display levels of COLOR-6, from the subject to the omitted context. */
export const displayLevels = Object.freeze([
	'full',
	'silhouette',
	'transparent',
	'pencil',
	'hidden'
] as const);

/** One way to draw a subsystem: full detail and colour, a plain neutral box, a see-through
 * envelope, a pencil drawing, or nothing. */
export type DisplayLevel = (typeof displayLevels)[number];

/** Share of the stock drawn in pencil (COLOR-5). */
export { stockPencilShare } from '../../../config/focus';

/** Menu label, the subsystems a choice highlights, and an optional analysis mode. */
export type FocusOption = Readonly<{
	label: string;
	subject: readonly string[];
	analysis?: string;
}>;

/** A preset is missing a subsystem or a display level in its vocabulary. */
export class FocusPolicyError extends Error {
	override name = 'FocusPolicyError';
}

/** Compiles a page's ordered vocabulary and contributed rows into a detached resolver.
 * Validates required and subject rows, and one display level per choice, at construction.
 * An unknown subsystem supplied later also throws FocusPolicyError. */
export function createFocusResolver<const Choice extends string, const Part extends string>(
	vocabulary: Readonly<Record<Choice, FocusOption>>,
	rows: Readonly<Record<Part, Readonly<Record<Choice, DisplayLevel>>>>,
	required: readonly string[] = Object.keys(rows)
) {
	const choices = Object.freeze(Object.keys(vocabulary) as Choice[]);
	const subsystems = Object.freeze(Object.keys(rows) as Part[]);
	const options = new Map(
		choices.map((choice) => {
			const option = vocabulary[choice];
			return [choice, { ...option, subject: [...option.subject] }] as const;
		})
	);
	const policy = new Map<string, Readonly<Record<Choice, DisplayLevel>>>(
		subsystems.map((part) => [part, { ...rows[part] }])
	);

	function readRow(part: string) {
		const row = policy.get(part);
		if (!row) throw new FocusPolicyError(`Missing focus row for "${part}"`);
		return row;
	}

	for (const part of required) readRow(part);
	for (const { subject } of options.values()) for (const part of subject) readRow(part);
	for (const [part, row] of policy)
		for (const choice of choices)
			if (!displayLevels.includes(row[choice]))
				throw new FocusPolicyError(
					`Missing or invalid focus level for "${part}" under "${choice}"`
				);

	const resolver = {
		choices,
		subsystems,
		/** Reads one display level. An unknown choice throws RangeError. */
		readFocusLevel(choice: Choice, part: string): DisplayLevel {
			if (!options.has(choice)) throw new RangeError(`Unknown focus "${choice}"`);
			return readRow(part)[choice];
		},
		/** Reads a choice's label and analysis mode. An unknown choice throws RangeError. */
		readFocusChoice(choice: Choice) {
			const option = options.get(choice);
			if (!option) throw new RangeError(`Unknown focus "${choice}"`);
			return { label: option.label, analysis: option.analysis };
		},
		/** Offers choices with a present subject, dropping duplicate drawings in menu order. */
		offerFocus(present: readonly string[]): Choice[] {
			const presentRows = present.map(readRow);
			const seen = new Set<string>();
			const offered: Choice[] = [];
			for (const [choice, { subject, analysis }] of options) {
				if (subject.length && !subject.some((part) => present.includes(part))) continue;
				const key = JSON.stringify([analysis, presentRows.map((row) => row[choice])]);
				if (seen.has(key)) continue;
				seen.add(key);
				offered.push(choice);
			}
			return offered;
		}
	};
	return Object.freeze({
		...resolver,
		/** Selects the requested offered choice, the offered fallback, or the first menu entry. */
		selectFocus(present: readonly string[], requested: Choice | undefined, fallback: Choice) {
			const offered = resolver.offerFocus(present);
			const active =
				requested && offered.includes(requested)
					? requested
					: offered.includes(fallback)
						? fallback
						: (offered[0] ?? fallback);
			return {
				items: offered.map((value) => ({ value, label: resolver.readFocusChoice(value).label })),
				active,
				analysis: resolver.readFocusChoice(active).analysis,
				readLevel: (part: string) => resolver.readFocusLevel(active, part)
			};
		}
	});
}

/** Geometric detail requested by a presentation. */
export type DisplayDetail = 'plain' | 'flat' | 'full';

/** Drawing treatment applied independently of geometric detail. */
export type DisplayTreatment = 'solid' | 'ghost' | 'wire' | 'pencil';

type DisplayPresentation = Readonly<{
	detail: DisplayDetail;
	treatment: DisplayTreatment;
	visible: boolean;
}>;

const presentations = Object.freeze({
	full: Object.freeze({ detail: 'full', treatment: 'solid', visible: true }),
	silhouette: Object.freeze({ detail: 'plain', treatment: 'solid', visible: true }),
	transparent: Object.freeze({ detail: 'plain', treatment: 'ghost', visible: true }),
	pencil: Object.freeze({ detail: 'flat', treatment: 'pencil', visible: true }),
	hidden: Object.freeze({ detail: 'plain', treatment: 'wire', visible: false })
} satisfies Record<DisplayLevel, DisplayPresentation>);

/** Reads the shared presentation of a focus level. Hidden omits even its wire treatment.
 * An unknown level throws RangeError. The result is frozen and shared. */
export function readDisplayPresentation<Level extends DisplayLevel>(level: Level) {
	if (!Object.hasOwn(presentations, level))
		throw new RangeError(`Unknown display level "${level}"`);
	return presentations[level];
}

/** Maps focus display to surface detail. Hidden surfaces can be skipped. */
export function readSurfaceLevel(level: DisplayLevel): SurfaceLevel | undefined {
	const { detail, treatment, visible } = readDisplayPresentation(level);
	if (!visible) return undefined;
	if (treatment === 'pencil') return 'pencil';
	return detail === 'full' ? 'near' : 'far';
}

const detailRank = {
	plain: /* Exact arithmetic: coarsest level. */ 0,
	far: /* Exact arithmetic: coarse distance tier. */ 1,
	mid: /* Exact arithmetic: middle distance tier. */ 2,
	near: /* Exact arithmetic: finest distance tier. */ 3
} as const;

function validateGrantedDetail(granted?: SurfaceLevel) {
	if (granted === undefined || granted === 'pencil' || Object.hasOwn(detailRank, granted)) return;
	throw new RangeError(`Unknown surface detail "${granted}"`);
}

function clampGrantedDetail(distance: SurfaceLevel, granted?: SurfaceLevel): SurfaceLevel {
	if (granted === undefined) return distance;
	if (granted === 'pencil') return 'pencil';
	if (granted === 'plain') return 'plain';
	const limit = distance as keyof typeof detailRank;
	return detailRank[granted] <= detailRank[limit] ? granted : limit;
}

/** Resolves surface detail from the horizontal orthographic view span in meters (MAT-5,
 * MAT-15) and an optional salience-granted surface level. Full focus demotes granted detail
 * down to the distance limit without promoting plain or coarser levels. Unfocused,
 * silhouette and transparent context stay plain. Pencil keeps its treatment and hidden
 * returns undefined. Throws RangeError for invalid span, focus level or granted detail. */
export function readDistanceDetail(
	viewSpanM: number,
	focus: DisplayLevel = 'silhouette',
	granted?: SurfaceLevel
): SurfaceLevel | undefined {
	const distance = readSurfaceDistanceLevel(viewSpanM);
	const { detail, treatment, visible } = readDisplayPresentation(focus);
	validateGrantedDetail(granted);
	if (!visible) return undefined;
	if (treatment === 'pencil') return 'pencil';
	return detail === 'full' ? clampGrantedDetail(distance, granted) : 'plain';
}
