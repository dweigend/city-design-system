import type { GraphDoc } from '../../../lib/core/dataflow';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
import { createExample, type StudyState } from './example';
import { readEditedOccupancy, type OccupancyEdits } from '../../../lib/world/architecture-graph';
import { recordStudyEdits } from './study-edits';
import type { StudySession } from './interaction';
import { readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: defaults.defaultStoreys,
	steps: defaults.defaultGrowthSteps,
	suggestions: true,
	system: structuralSystems.ids[0]
};
const choices = { lattices: latticeChoices, systems: structuralSystems.ids };

/** External inputs of the study pipeline and their kinds. */
export const studyInputs = (createStudyDoc(initialParameters).inputs ?? []).map(({ id, kind }) => ({
	id,
	kind: kind ?? id
}));

type SessionEdits = Readonly<{
	edits: OccupancyEdits;
	placed?: StudyState['placed'];
	counter: number;
	selection: Omit<StudySession, 'state'>;
}>;

const emptyEdits: OccupancyEdits = new Map();
const emptyState: StudyState = { occupancy: new Map(), placed: [], counter: 1 };

/** The live study: one graph document, one shared evaluator and the session built on its site.
 * The sidebar and the graph panel edit the same document. While the live graph fails, the
 * canonical wiring with the same settings keeps the stage running and the failure is reported. */
export class ModuleStudy {
	grid = $state<string>(defaultPlanGrid);
	subdivision = $state<ParcelSubdivision | 'none'>('none');
	doc = $state.raw<GraphDoc>(createStudyDoc(initialParameters));
	readonly #runner = createStudyRunner();
	#sessions = $state.raw<
		Readonly<{
			key: string;
			manual?: SessionEdits;
			grown?: SessionEdits;
		}>
	>();

	readonly parameters = $derived(readStudyParameters(this.doc, initialParameters, choices));
	readonly lattice = $derived(this.parameters.lattice);
	readonly system = $derived(this.parameters.system);
	readonly suggestions = $derived(this.parameters.suggestions);
	readonly canonicalDoc = $derived(createStudyDoc(this.parameters));
	readonly canSubdivide = $derived(
		planGridChoices.some(({ id, kind }) => id === this.grid && kind === 'carrier')
	);
	readonly #planSubdivision = $derived(
		this.canSubdivide && this.subdivision !== 'none' ? this.subdivision : undefined
	);
	readonly #plan = $derived({
		revision: `${this.grid}/${this.#planSubdivision ?? 'none'}`,
		value: createStudyPlan(this.grid, undefined, this.#planSubdivision)
	});
	readonly #liveSite = $derived(this.#runner.readSite(this.doc, this.#plan));
	readonly #rawSite = $derived.by(() => {
		const addressed = this.#liveSite.ok
			? this.#liveSite
			: this.#runner.readSite(this.canonicalDoc, this.#plan);
		if (!addressed.ok) throw new RangeError(addressed.message);
		return addressed.value;
	});
	readonly site = $derived(readStudySite(this.#rawSite, this.#plan.value, this.lattice));
	readonly #sessionKey = $derived(`${this.#plan.revision}/${this.lattice}`);
	readonly #mode = $derived(this.parameters.steps > 0 ? 'grown' : 'manual');
	readonly #session = $derived(
		this.#sessions?.key === this.#sessionKey ? this.#sessions[this.#mode] : undefined
	);
	readonly #edits = $derived(this.#session?.edits ?? emptyEdits);
	readonly #presetSite = $derived.by(() => {
		if (this.#mode === 'grown') return undefined;
		// Preset ownership is allocated at its design height, even when the view is clipped.
		const doc = setStudyParameter(this.doc, 'storeys', defaults.defaultStoreys);
		const addressed = this.#runner.readSite(doc, this.#plan);
		return addressed.ok ? addressed.value : this.#rawSite;
	});
	readonly #preset = $derived(
		this.#presetSite
			? createExample(readStudySite(this.#presetSite, this.#plan.value, this.lattice))
			: emptyState
	);
	readonly #manualSeed = $derived(
		readEditedOccupancy(
			this.site.space,
			this.#preset.occupancy,
			this.#mode === 'manual' ? this.#edits : emptyEdits
		)
	);
	readonly #placed = $derived(this.#session?.placed ?? this.#preset.placed);
	readonly #bindings = $derived({
		plan: this.#plan,
		occupancy: this.#bind(this.#manualSeed),
		edits: this.#bind(this.#mode === 'grown' ? this.#edits : emptyEdits),
		placed: this.#bind(this.#placed)
	});
	readonly #liveRun = $derived(this.#runner.readRun(this.doc, this.#bindings));
	readonly run = $derived.by(() => {
		const evaluated = this.#liveRun.ok
			? this.#liveRun
			: this.#runner.readRun(this.canonicalDoc, this.#bindings);
		return evaluated.ok ? evaluated.value : undefined;
	});
	/** The graph's actual occupancy also drives drawing, picking and placement. */
	readonly current: StudySession = $derived({
		...(this.#session?.selection ?? {}),
		state: {
			occupancy: this.run?.occupancy ?? this.#manualSeed,
			placed: this.run?.placed ?? this.#placed,
			counter: this.#session?.counter ?? this.#preset.counter
		}
	});
	readonly diagnostics = $derived.by(() => {
		if (!this.#liveSite.ok) return [readStudyDiagnostic(this.#liveSite)];
		return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
	});

	#bind(value: object) {
		return { revision: this.#runner.readRevision(value), value };
	}

	setSession({ state, ...selection }: StudySession) {
		const sessions = this.#sessions?.key === this.#sessionKey ? this.#sessions : {};
		const previous = this.current.state;
		this.#sessions = {
			...sessions,
			key: this.#sessionKey,
			[this.#mode]: {
				selection,
				edits: recordStudyEdits(this.#edits, previous.occupancy, state.occupancy),
				placed: state.placed === previous.placed ? this.#session?.placed : state.placed,
				counter: state.counter
			}
		};
	}

	reset() {
		if (this.#sessions?.key !== this.#sessionKey) return;
		this.#sessions = { ...this.#sessions, [this.#mode]: undefined };
	}

	setGrid(value: string | number) {
		const next = planGridChoices.find((choice) => choice.id === value)?.id;
		if (next) this.grid = next;
	}

	setSubdivision(value: string | number) {
		const next = subdivisions.find((choice) => choice === value);
		if (next) this.subdivision = next;
	}

	setParameter<K extends keyof StudyParameters>(key: K, value: StudyParameters[K]) {
		this.doc = setStudyParameter(this.doc, key, value);
	}

	setLattice(value: string | number) {
		const next = latticeChoices.find((choice) => choice === value);
		if (next) this.setParameter('lattice', next);
	}

	setSystem(value: string | number) {
		const next = structuralSystems.ids.find((id) => id === value);
		if (next) this.setParameter('system', next);
	}
}
