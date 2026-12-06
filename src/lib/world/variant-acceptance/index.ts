/** Module: Measures architectural coherence and diversity on tagged world geometry. */

import { readPilotRelations } from './pilot-relations';
import { readPilotMeasures } from './pilot-measures';
import { measureInput, failed } from './context';
import { hardInvariants } from './hard-invariants';
import { diversity, form, spacing } from './metrics';
import { presenceInvariants } from './presence';
import type { AcceptanceInput, VariantParamChange } from './types';

export type {
	/** A hard violation with its measured architectural subjects. */
	AcceptanceFailure,
	/** Complete acceptance input for one graph evaluation. */
	AcceptanceInput,
	/** A convex piece of the resolved material. */
	AcceptanceSolid,
	/** Evidence supplied by a declared body operation. */
	PresenceOperation,
	/** Named set of generator parameters. */
	VariantParamChange,
	/** A door or deck bound to a circulation port. */
	WalkablePort
} from './types';

function measureVariant(input: AcceptanceInput) {
	const context = measureInput(input);
	if (!context.bodyFaces.size) throw new RangeError('Variant has no tagged bodies');
	if (
		input.freeNumbers !== undefined &&
		(!Number.isInteger(input.freeNumbers) || input.freeNumbers < 0)
	)
		throw new RangeError('Free number count must be a nonnegative integer');
	const coherence = hardInvariants(context);
	const { repetition, stockMisfits, ...pilot } = readPilotMeasures(context, coherence);
	const failures = [
		...coherence,
		...repetition,
		...stockMisfits,
		...readPilotRelations(context),
		...presenceInvariants(context)
	];
	return {
		revision: input.revision,
		failures,
		measures: {
			spacing: spacing(context),
			freeNumbers: input.freeNumbers ?? null,
			pilot,
			form: form(context)
		}
	};
}

function variant<Params>(
	generate: (seed: number, params: Params) => AcceptanceInput,
	seed: number,
	params: Params
) {
	let input: AcceptanceInput | undefined;
	try {
		input = generate(seed, params);
		return {
			result: measureVariant(input),
			faces: input.geometry.faces,
			openings: input.geometry.openings
		};
	} catch (error) {
		return {
			result: {
				revision: input?.revision ?? null,
				failures: [failed('input', [], error instanceof Error ? error.message : String(error))],
				measures: null
			},
			faces: [],
			openings: []
		};
	}
}

/** Runs each parameter set against the same ordered uint32 seeds. Returns a JSON-ready report
 * and labelled contact sheet panels. Diversity compares seeds within each parameter set. */
export function readVariantAcceptance<Params>(options: {
	generate: (seed: number, params: Params) => AcceptanceInput;
	seeds: readonly number[];
	paramChanges: readonly VariantParamChange<Params>[];
}) {
	const maxSeed = /* Exact arithmetic: Largest unsigned 32-bit seed. */ 0xffffffff;
	for (const seed of options.seeds) {
		if (!Number.isInteger(seed) || seed < 0 || seed > maxSeed)
			throw new RangeError('Acceptance seeds must be uint32');
	}
	const groups = options.paramChanges.map(({ label, params }) => {
		const evaluated = options.seeds.map((seed) => {
			const { result, faces, openings } = variant(options.generate, seed, params);
			return {
				row: { label, seed, ...result },
				panel: {
					label,
					seed,
					coherent: !result.failures.length,
					rules: [...new Set(result.failures.map(({ rule }) => rule))],
					faces,
					openings
				}
			};
		});
		const forms = evaluated.flatMap(({ row }) => (row.measures ? [row.measures.form] : []));
		return { label, evaluated, diversity: diversity(forms) };
	});
	const evaluated = groups.flatMap(({ evaluated }) => evaluated);
	const variants = evaluated.map(({ row }) => row);
	return {
		report: {
			coherent: variants.filter(({ failures }) => !failures.length).length,
			total: variants.length,
			variants,
			diversity: groups.map(({ label, diversity }) => ({ label, ...diversity }))
		},
		contactSheet: evaluated.map(({ panel }) => panel)
	};
}

export {
	/** Builds the frame study and its reference measurements. */ generate as buildFrameStudy
} from './frame-acceptance';

export {
	/** Builds the sink study and its pocket and bearing evidence. */ generate as buildSinkStudy
} from './sink-acceptance';

export {
	/** Builds the span study and its landing and support evidence. */ generate as buildSpanStudy
} from './span-acceptance';

export {
	/** Builds the shell study and its enclosure evidence. */ generate as buildShellStudy,
	/** Reads the reference outline for a shell core layout. */ readShellOutline
} from './shell-acceptance';

export {
	/** Builds the pierce study and its opening and collar evidence. */ generate as buildPierceStudy
} from './pierce-acceptance';

export {
	/** Reads acceptance evidence from a resolved catalogue house. */ readTestHouseEvidence,
	/** Reads acceptance evidence from the shared scale proof. */ readThreeScaleEvidence
} from './tectonic-evidence';

/** Opening, landing and tray relations that a recipe may declare for acceptance. */
export type { PilotRelations } from './types';
