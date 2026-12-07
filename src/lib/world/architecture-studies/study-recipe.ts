import type { NodeExecutionContext, Op } from '../../core/dataflow';
import { bodyPlacementDefaults } from '../../domain/module-body';
import { encodeKey } from '../../core/ref';
import type {
	BodyFrameParameters,
	BodyInsertParameters,
	BodyPlacementParameters,
	BodyShellParameters,
	Occupancy
} from '../../domain/module-body';
import type { SpanParameters } from '../../domain/module-connection';
import type { BodyModelGeometry } from '../architecture-graph';
import type { PlanInput } from '../architecture-site';

export type StudyLayout = Readonly<{
	frames?: readonly BodyFrameParameters[];
	placements: readonly BodyPlacementParameters[];
	inserts?: readonly BodyInsertParameters[];
	datums?: BodyModelGeometry['datums'];
}>;

export type StudySpan = Readonly<{ mode: 'off' | SpanParameters['mode']; maxSpanM: number }>;
export type SelectedStudySpan = SpanParameters;

type StudyRecipe = Readonly<{
	plan: PlanInput;
	occupancy: Occupancy;
	layout: StudyLayout;
	choices: unknown;
	shell?: BodyShellParameters;
	spanSettings?: StudySpan;
}>;

export const invalidStudyRevision = () => ({
	ok: false as const,
	code: 'config-revision-mismatch',
	message: 'Saved recipe config revision differs from the active revision'
});

/** Recipe-authored fits keep their centred local shape. */
export const studyPlacementDefaults = { ...bodyPlacementDefaults, seating: 'centered' } as const;

export const studyVersion = 'body-model/1';

export function studyDraw(
	context: NodeExecutionContext,
	version: string,
	field: string,
	subject: string
) {
	return context.deriveRandom(encodeKey([version, field, subject]));
}

export function seededStudyOp<Id extends string, P, Output extends StudyRecipe>(
	id: Id,
	version: string,
	config: unknown,
	build: (params: P, context: NodeExecutionContext) => Output
) {
	const configRevision = JSON.stringify(config);
	return {
		id,
		version,
		configRevision,
		ports: {
			inputs: [],
			outputs: ['plan', 'occupancy', 'layout', 'choices', 'shell', 'spanSettings']
		},
		portSpecs: {
			inputs: [],
			outputs: [
				{ name: 'plan', kind: 'plan' },
				{ name: 'occupancy', kind: 'occupancy' },
				{ name: 'layout', kind: 'study-layout' },
				{ name: 'choices', kind: 'study-choices' },
				{ name: 'shell', kind: 'shell-parameters', optional: true },
				{ name: 'spanSettings', kind: 'study-span', optional: true }
			]
		},
		run: () => ({
			ok: false,
			code: 'missing-seed',
			message: 'A study recipe needs its graph seed'
		}),
		runWithContext(_, params, context) {
			if (params?.version !== studyVersion || !params.choices)
				return {
					ok: false,
					code: 'invalid-parameters',
					message: 'Expected versioned study choices'
				};
			if (params.configRevision !== configRevision) return invalidStudyRevision();
			try {
				return { ok: true, value: build(params.choices, context) };
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
				return { ok: false, code: 'study-recipe', message: error.message };
			}
		}
	} satisfies Op<undefined, Output, { version: string; configRevision: string; choices: P }> & {
		configRevision: string;
	};
}
