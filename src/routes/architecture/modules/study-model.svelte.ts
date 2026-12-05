import type { GraphDoc } from '../../../lib/core/dataflow';
import { readEditedOccupancy, type OccupancyEdits } from '../../../lib/world/architecture-graph';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ArchitectureSite,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultLattice, defaultPlanGrid, defaults } from '../../../config/module-study';
import { readStudyPreset, type StudyState } from './example';
import { recordStudyEdits } from './study-edits';
import type { StudySession } from './interaction';
import { readStudyGeometry } from './projection';
import { readCanonicalOccupied, runOccupiedStudy } from './study-execution';
import { readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	readStudyParameters,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyRunner, readExecutionKey } from './study-runner';
import { createStudyPlan, readStudySite } from './study-site';
import { clampStudyStoreys, createStoreyCaps } from './study-height';
import { readStudyFocus } from './study-camera';
import type { Bounds3 } from '../../../lib/core/geometry';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: defaults.defaultStoreys,
	basement: false,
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
	readonly #initialDoc = createStudyDoc(initialParameters);
	grid = $state<string>(defaultPlanGrid);
	subdivision = $state<ParcelSubdivision | 'none'>('none');
	doc = $state.raw<GraphDoc>(this.#initialDoc);
	readonly #runner = createStudyRunner();
	readonly #examples = new WeakMap<ArchitectureSite, ReturnType<typeof readStudyPreset>>();
	#sessions = $state.raw<
		Readonly<{
			key: string;
			manual?: SessionEdits;
			grown?: SessionEdits;
		}>
	>();

	readonly #requested = $derived(readStudyParameters(this.doc, initialParameters, choices));
	readonly lattice = $derived(this.#requested.lattice);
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
	/** Storey caps on this plan, measured once per lattice and basement choice. */
	readonly #capOf = $derived(createStoreyCaps(this.#plan.value, choices.lattices));
	/** Tallest address space the cell budget allows on this plan, lattice and basement. */
	readonly storeyCap = $derived(this.#capOf(this.lattice, this.#requested.basement ?? false));
	/** The document with every address node's height clamped to its cap. The stage, the
	 * sidebar, the graph editor and the export all read it. */
	readonly effectiveDoc = $derived(clampStudyStoreys(this.doc, this.#capOf));
	readonly parameters = $derived(
		readStudyParameters(this.effectiveDoc, initialParameters, choices)
	);
	readonly basement = $derived(this.parameters.basement ?? false);
	readonly system = $derived(this.parameters.system);
	readonly suggestions = $derived(this.parameters.suggestions);
	readonly #steps = $derived(this.parameters.steps);
	readonly canonicalDoc = $derived(
		this.effectiveDoc === this.#initialDoc ? this.#initialDoc : createStudyDoc(this.parameters)
	);
	readonly #canonical = $derived(
		this.effectiveDoc === this.canonicalDoc ||
			readExecutionKey(this.effectiveDoc) === readExecutionKey(this.canonicalDoc)
	);
	readonly #liveSite = $derived(
		this.#runner.readSite(this.effectiveDoc, this.#plan, this.canonicalDoc)
	);
	readonly #rawSite = $derived.by(() => {
		const addressed = this.#liveSite.ok
			? this.#liveSite
			: this.#runner.readSite(this.canonicalDoc, this.#plan, this.canonicalDoc);
		if (!addressed.ok) throw new RangeError(addressed.message);
		return addressed.value;
	});
	readonly site = $derived(readStudySite(this.#rawSite, this.#plan.value, this.lattice));
	readonly #sessionKey = $derived(`${this.#plan.revision}/${this.lattice}`);
	readonly #mode = $derived(this.#steps > 0 ? 'grown' : 'manual');
	readonly #session = $derived(
		this.#sessions?.key === this.#sessionKey ? this.#sessions[this.#mode] : undefined
	);
	readonly #edits = $derived(this.#session?.edits ?? emptyEdits);
	readonly #presetSite = $derived.by(() => {
		if (this.#mode === 'grown') return undefined;
		// The carrier preset contains only above-grade bays and has no placed connections.
		if (
			this.#canonical &&
			this.parameters.storeys === defaults.defaultStoreys &&
			(!this.basement || this.#plan.value.kind === 'carrier')
		)
			return this.#rawSite;
		// Preset ownership is allocated at its design height, even when the view is clipped.
		const presetDoc = (doc: GraphDoc) =>
			setStudyParameter(
				setStudyParameter(doc, 'storeys', Math.min(defaults.defaultStoreys, this.storeyCap)),
				'basement',
				false
			);
		const doc = presetDoc(this.effectiveDoc);
		const canonical = presetDoc(this.canonicalDoc);
		const addressed = this.#runner.readSite(doc, this.#plan, canonical);
		return addressed.ok ? addressed.value : this.#rawSite;
	});
	readonly #presetData = $derived.by(() => {
		const site = this.#presetSite;
		if (!site) return undefined;
		let preset = this.#examples.get(site);
		if (!preset) {
			preset = readStudyPreset(readStudySite(site, this.#plan.value, this.lattice));
			this.#examples.set(site, preset);
		}
		return preset;
	});
	readonly #preset = $derived(this.#presetData?.state ?? emptyState);
	readonly #manualEdits = $derived(this.#mode === 'manual' ? this.#edits : emptyEdits);
	readonly #growthEdits = $derived(this.#mode === 'grown' ? this.#edits : emptyEdits);
	readonly #manualSeed = $derived(
		readEditedOccupancy(this.#rawSite.space, this.#preset.occupancy, this.#manualEdits)
	);
	readonly #placed = $derived(this.#session?.placed ?? this.#preset.placed);
	readonly #bindings = $derived({
		plan: this.#plan,
		occupancy: this.#runner.bind(
			this.#manualSeed,
			this.#manualEdits.size ? undefined : [this.#rawSite, this.#preset]
		),
		edits: this.#runner.bind(this.#growthEdits),
		placed: this.#runner.bind(this.#placed)
	});
	readonly #canonicalOccupied = $derived.by(() => {
		const presetBodies =
			this.#canonical &&
			this.#rawSite === this.#presetSite &&
			this.#rawSite.lattice.basementLevel === undefined &&
			!this.#manualEdits.size
				? this.#presetData?.bodies
				: undefined;
		return readCanonicalOccupied(
			this.#rawSite,
			this.#manualSeed,
			this.#growthEdits,
			this.#steps,
			presetBodies
		);
	});
	readonly #liveRun = $derived(this.#readRun(this.effectiveDoc));
	readonly run = $derived.by(() => {
		const evaluated = this.#liveRun.ok ? this.#liveRun : this.#readRun(this.canonicalDoc);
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
	readonly #occupancy = $derived(this.current.state.occupancy);
	readonly #bodies = $derived(this.run?.bodies);
	readonly geometry = $derived(
		readStudyGeometry(this.site, this.#occupancy, this.#bodies, this.run?.foundations)
	);
	#focus: Bounds3 | undefined;
	/** What the camera frames: the occupied bodies plus a margin (#221). While their extent stays
	 * the same this is the same object, so an edit does not reset the reader's orbit. */
	readonly focus = $derived.by(() => {
		const next = readStudyFocus(this.site, this.#occupancy, this.geometry.foundations);
		if (JSON.stringify(next) !== JSON.stringify(this.#focus)) this.#focus = next;
		return this.#focus;
	});
	readonly diagnostics = $derived.by(() => {
		if (!this.#liveSite.ok) return [readStudyDiagnostic(this.#liveSite)];
		return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
	});

	#readRun(doc: GraphDoc) {
		return this.#runner.readRun(doc, this.#bindings, () => {
			if (!this.#canonical) return;
			try {
				const occupied = this.#canonicalOccupied;
				if (!occupied) return;
				return runOccupiedStudy(occupied, this.#placed, {
					system: this.system,
					suggestions: this.suggestions
				});
			} catch {
				// The graph driver owns failure addresses and canonical fallback diagnostics.
				return;
			}
		});
	}

	setSession({ state, ...selection }: StudySession) {
		const sessions = this.#sessions?.key === this.#sessionKey ? this.#sessions : {};
		const previous = this.current.state;
		this.#sessions = {
			...sessions,
			key: this.#sessionKey,
			[this.#mode]: {
				selection,
				edits: recordStudyEdits(
					this.#edits,
					previous.occupancy,
					state.occupancy,
					this.#rawSite.space
				),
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

	/** The one height control: sets the address space and, while the tower grows, its growth. */
	setStoreys(value: number) {
		const storeys = Math.min(value, this.storeyCap);
		const doc = setStudyParameter(this.doc, 'storeys', storeys);
		this.doc = this.parameters.steps > 0 ? setStudyParameter(doc, 'steps', storeys) : doc;
	}

	/** Grows the tower up to the current height, or returns to the manual preset. */
	setGrowth(grow: boolean) {
		this.setParameter('steps', grow ? this.parameters.storeys : 0);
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
