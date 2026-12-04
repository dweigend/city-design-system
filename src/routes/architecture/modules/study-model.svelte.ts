import type { GraphDoc } from '../../../lib/core/dataflow';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { createExample } from './example';
import type { StudySession } from './interaction';
import { readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyRunner } from './study-runner';
import { createStudyPlan, readStudySite, type Site } from './study-site';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	suggestions: true,
	system: structuralSystems.ids[0]
};
const choices = { lattices: latticeChoices, systems: structuralSystems.ids };

/** External inputs of the study pipeline and their kinds. */
export const studyInputs = (createStudyDoc(initialParameters).inputs ?? []).map(({ id, kind }) => ({
	id,
	kind: kind ?? id
}));

/** The live study: one graph document, one shared evaluator and the session built on its site.
 * The sidebar and the graph panel edit the same document. While the live graph fails, the
 * canonical wiring with the same settings keeps the stage running and the failure is reported. */
export class ModuleStudy {
	grid = $state<string>(defaultPlanGrid);
	subdivision = $state<ParcelSubdivision | 'none'>('none');
	doc = $state.raw<GraphDoc>(createStudyDoc(initialParameters));
	readonly #runner = createStudyRunner();
	#session = $state.raw<Readonly<{ site: Site; value: StudySession }>>();

	readonly parameters = $derived(readStudyParameters(this.doc, initialParameters, choices));
	readonly lattice = $derived(this.parameters.lattice);
	readonly system = $derived(this.parameters.system);
	readonly suggestions = $derived(this.parameters.suggestions);
	readonly canonicalDoc = $derived(
		createStudyDoc({ lattice: this.lattice, suggestions: this.suggestions, system: this.system })
	);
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
	/** A new site starts a new session, so a session is bound to the site it was built on. */
	readonly current: StudySession = $derived(
		this.#session?.site === this.site ? this.#session.value : { state: createExample(this.site) }
	);
	readonly #bindings = $derived({
		plan: this.#plan,
		occupancy: this.#bind(this.current.state.occupancy),
		placed: this.#bind(this.current.state.placed)
	});
	readonly #liveRun = $derived(this.#runner.readRun(this.doc, this.#bindings));
	readonly run = $derived.by(() => {
		const evaluated = this.#liveRun.ok
			? this.#liveRun
			: this.#runner.readRun(this.canonicalDoc, this.#bindings);
		return evaluated.ok ? evaluated.value : undefined;
	});
	readonly diagnostics = $derived.by(() => {
		if (!this.#liveSite.ok) return [readStudyDiagnostic(this.#liveSite)];
		return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
	});

	#bind(value: object) {
		return { revision: this.#runner.readRevision(value), value };
	}

	setSession(value: StudySession) {
		this.#session = { site: this.site, value };
	}

	reset() {
		this.setSession({ state: createExample(this.site) });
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
