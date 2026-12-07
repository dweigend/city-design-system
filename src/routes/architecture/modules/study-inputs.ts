import type { GraphDoc } from '../../../lib/core/dataflow';
import {
	graphDefaults,
	readEditedOccupancy,
	type OccupancyEdits
} from '../../../lib/world/architecture-graph';
import {
	createStudyRunner,
	readExecutionKey,
	type RandomHouse
} from '../../../lib/world/architecture-studies';
import type { ArchitectureSite, PlanInput } from '../../../lib/world/architecture-site';
import { readStudyPreset, type StudyState } from './example';
import type { StudySession } from './interaction';
import { setStudyParameter, type StudyParameters } from './study-graph';
import { readStudySite } from './study-site';

type SessionEdits = Readonly<{
	edits: OccupancyEdits;
	placed?: StudyState['placed'];
	counter: number;
	selection: Omit<StudySession, 'state'>;
}>;

export type StudySessions = Readonly<{ key: string; manual?: SessionEdits; grown?: SessionEdits }>;

const emptyEdits: OccupancyEdits = new Map();
const emptyState: StudyState = { occupancy: new Map(), placed: [], counter: 1 };

type PlanBinding = Readonly<{ revision: string; value: PlanInput }>;

type StudyInput = Readonly<{
	doc: GraphDoc;
	canonical: GraphDoc;
	parameters: StudyParameters;
	plan: PlanBinding;
	storeyCap: number;
	house?: RandomHouse;
	sessions?: StudySessions;
}>;

function readStudyMode(steps: number) {
	return steps > 0 ? 'grown' : 'manual';
}

function readSession(input: StudyInput) {
	const {
		parameters: { lattice, steps },
		plan,
		sessions,
		house
	} = input;
	const mode = readStudyMode(steps);
	const sessionKey = `${plan.revision}/${lattice}`;
	const session = sessions?.key === sessionKey ? sessions[mode] : undefined;
	const generated =
		house?.lattice === lattice && mode === readStudyMode(house.growth.steps) ? house : undefined;
	return { mode, sessionKey, session, generated };
}

type Session = ReturnType<typeof readSession>;

/** Derives the inputs for the specified document, sharing preset geometry across edits. */
export function createStudyInputReader(runner: ReturnType<typeof createStudyRunner>) {
	const examples = new WeakMap<ArchitectureSite, ReturnType<typeof readStudyPreset>>();
	const generatedPresets = new WeakMap<RandomHouse, StudyState>();

	function readPreset(input: StudyInput, rawSite: ArchitectureSite, canonical: boolean) {
		const { doc, parameters, plan, storeyCap } = input;
		if (
			canonical &&
			parameters.storeys === graphDefaults.defaultStoreys &&
			(!parameters.basement || plan.value.kind === 'carrier')
		)
			return rawSite;
		// Preset ownership is allocated at its design height, even when the view is clipped.
		const presetDoc = (source: GraphDoc) =>
			setStudyParameter(
				setStudyParameter(source, 'storeys', Math.min(graphDefaults.defaultStoreys, storeyCap)),
				'basement',
				false
			);
		const addressed = runner.readSite(presetDoc(doc), plan, presetDoc(input.canonical));
		return addressed.ok ? addressed.value : rawSite;
	}

	function readAddress(input: StudyInput, canonical: boolean) {
		const { doc, plan, house, parameters } = input;
		if (
			house &&
			canonical &&
			house.lattice === parameters.lattice &&
			house.storeys === parameters.storeys &&
			house.basement === parameters.basement
		)
			return { ok: true as const, value: house.site };
		return runner.readSite(doc, plan, input.canonical);
	}

	function readPresetData(input: StudyInput, site: ArchitectureSite) {
		let preset = examples.get(site);
		if (!preset) {
			preset = readStudyPreset(readStudySite(site, input.plan.value, input.parameters.lattice));
			examples.set(site, preset);
		}
		return preset;
	}

	function readHousePreset(house: RandomHouse) {
		let preset = generatedPresets.get(house);
		if (!preset) {
			preset = { occupancy: house.base, placed: house.run.placed, counter: house.counter };
			generatedPresets.set(house, preset);
		}
		return preset;
	}

	function selectPreset(
		input: StudyInput,
		rawSite: ArchitectureSite,
		session: Session,
		canonical: boolean
	) {
		if (session.generated) return { preset: readHousePreset(session.generated) };
		if (session.mode === 'grown') return { preset: emptyState };
		const presetSite = readPreset(input, rawSite, canonical);
		const data = readPresetData(input, presetSite);
		const bodies =
			rawSite === presetSite && rawSite.lattice.basementLevel === undefined
				? data.bodies
				: undefined;
		return { preset: data.state, bodies };
	}

	function bindSession(
		plan: PlanBinding,
		rawSite: ArchitectureSite,
		{ mode, session, generated }: Session,
		preset: StudyState
	) {
		const edits = session?.edits ?? generated?.edits ?? emptyEdits;
		const manualEdits = mode === 'manual' ? edits : emptyEdits;
		const growthEdits = mode === 'grown' ? edits : emptyEdits;
		const manualSeed = readEditedOccupancy(rawSite.space, preset.occupancy, manualEdits);
		const placed = session?.placed ?? preset.placed;
		return {
			edits,
			growthEdits,
			manualEdits,
			manualSeed,
			placed,
			bindings: {
				plan,
				occupancy: {
					revision: [rawSite, preset, manualEdits].map(runner.readRevision).join('/'),
					value: manualSeed
				},
				edits: runner.bind(growthEdits),
				placed: runner.bind(placed)
			}
		};
	}

	return (input: StudyInput) => {
		const { doc, plan } = input;
		const canonical =
			doc === input.canonical || readExecutionKey(doc) === readExecutionKey(input.canonical);
		const addressed = readAddress(input, canonical);
		if (!addressed.ok) return addressed;
		const rawSite = addressed.value;
		const session = readSession(input);
		const { preset, bodies } = selectPreset(input, rawSite, session, canonical);
		const bound = bindSession(plan, rawSite, session, preset);
		return {
			ok: true as const,
			value: {
				rawSite,
				...session,
				...bound,
				preset,
				canonical,
				presetBodies: bound.manualEdits.size ? undefined : bodies
			}
		};
	};
}

export type StudyInputs = Extract<
	ReturnType<ReturnType<typeof createStudyInputReader>>,
	{ ok: true }
>['value'];
