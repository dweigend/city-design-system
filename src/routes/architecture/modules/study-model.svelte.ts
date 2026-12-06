import { graphDefaults } from '$lib/world/architecture-graph';
import {
	bodyPlacementDefaults,
	type BodyFrameParameters,
	type BodyPlacementParameters
} from '../../../lib/domain/module-body';
import type { GraphDoc } from '../../../lib/core/dataflow';
import { createBodyPlacementDoc, type BodyModelNode } from '../../../lib/world/architecture-graph';
import {
	createStudyRunner,
	readExecutionKey,
	readHouseSeed,
	readLiveNodes,
	readStudyPlacementEdit,
	readStudyHouseRun,
	readAddressedStudy
} from '../../../lib/world/architecture-studies';
import { structuralSystems } from '../../../lib/world/architecture-structure';
import {
	latticeChoices,
	parcelSubdivisionChoices,
	planGridChoices,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultLattice, defaultPlanGrid } from '../../../config/module-study';
import { recordStudyEdits } from './study-edits';
import type { StudySession } from './interaction';
import { readStudyGeometry } from './projection';
import { readStudyDiagnostic } from './study-editor';
import {
	createStudyDoc,
	readStudyParameters,
	resetStudyGrowth,
	setStudyParameter,
	type StudyParameters
} from './study-graph';
import { createStudyPlan, readStudySite } from './study-site';
import { clampStudyStoreys, createStoreyCaps } from './study-height';
import { generateStudyHouse } from './study-random-house';
import { limitNumberEdit } from './study-limits';
import { createStudyInputReader, type StudyInputs, type StudySessions } from './study-inputs';
import { pruneStudyPlacements } from './study-placement-pruning';
import { createFrameEditDoc, createShapeEditDoc, readDefaultBody } from './study-target';

/** Subdivision choices of a carrier grid, led by none. */
export const subdivisions = ['none', ...parcelSubdivisionChoices] as const;
const initialParameters: StudyParameters = {
	lattice: defaultLattice,
	storeys: graphDefaults.defaultStoreys,
	basement: false,
	steps: graphDefaults.defaultGrowthSteps,
	suggestions: true,
	system: structuralSystems.ids[0]
};
const choices = { lattices: latticeChoices, systems: structuralSystems.ids };

/** External inputs of the study pipeline and their kinds. */
export const studyInputs = (createStudyDoc(initialParameters).inputs ?? []).map(({ id, kind }) => ({
	id,
	kind: kind ?? id
}));

type PlacementNode = Extract<BodyModelNode, { op: 'body-placement' }>;

function readPlacements(doc: GraphDoc): BodyPlacementParameters[] {
	const live = readLiveNodes(doc);
	return doc.nodes.flatMap((node) =>
		live.has(node.id) &&
		node.op === 'body-placement' &&
		(node as PlacementNode).params?.version === 'body-model/1'
			? [(node as PlacementNode).params]
			: []
	);
}

/** The live study: one graph document, one shared evaluator and the session built on its site.
 * The sidebar and the graph panel edit the same document. While the live graph fails, the
 * canonical wiring with the same settings keeps the stage running and the failure is reported. */
export class ModuleStudy {
	readonly #initialDoc = createStudyDoc(initialParameters);
	grid = $state<string>(defaultPlanGrid);
	subdivision = $state<ParcelSubdivision | 'none'>('none');
	doc = $state.raw<GraphDoc>(this.#initialDoc);
	readonly #runner = createStudyRunner();
	#generated =
		$state.raw<Readonly<{ house: ReturnType<typeof generateStudyHouse>; doc: GraphDoc }>>();
	readonly #generatedRun = $derived(
		this.#generated ? readStudyHouseRun(this.#generated.house) : undefined
	);
	readonly #generatedPlan = $derived.by(() => {
		const house = this.#generated?.house;
		if (house?.grid === this.grid && house.subdivision === this.#planSubdivision) return house;
	});
	readonly #readInputs = createStudyInputReader(this.#runner);
	#sessions = $state.raw<StudySessions>();

	readonly #requested = $derived(readStudyParameters(this.doc, initialParameters, choices));
	readonly lattice = $derived(this.#requested.lattice);
	// Only generated carriers expose subdivision. Explicit polygons already define the plan.
	readonly canSubdivide = $derived(
		planGridChoices.some(({ id, kind }) => id === this.grid && kind === 'carrier')
	);
	readonly #planSubdivision = $derived(
		this.canSubdivide && this.subdivision !== 'none' ? this.subdivision : undefined
	);
	readonly #plan = $derived({
		revision: `${this.grid}/${this.#planSubdivision ?? 'none'}`,
		value: this.#generatedPlan?.plan ?? createStudyPlan(this.grid, undefined, this.#planSubdivision)
	});
	/** Storey caps on this plan, measured once per lattice and basement choice. */
	readonly #capOf = $derived.by(() => {
		const cap = createStoreyCaps(this.#plan.value, choices.lattices);
		const generated = this.#generatedPlan;
		return (lattice: unknown, basement: boolean) =>
			generated && generated.lattice === lattice && generated.basement === basement
				? generated.cap
				: cap(lattice, basement);
	});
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
	readonly canonicalDoc = $derived(this.#canonicalFor(this.effectiveDoc, this.parameters));
	readonly #liveInputs = $derived(this.#inputsFor(this.effectiveDoc, this.parameters));
	readonly #canonicalInputs = $derived(
		this.canonicalDoc === this.effectiveDoc
			? this.#liveInputs
			: this.#inputsFor(this.canonicalDoc, this.parameters)
	);
	readonly #liveRun = $derived.by(() => {
		const generated = this.#generated;
		const inputs = this.#liveInputs;
		if (!inputs.ok) return inputs;
		const run = this.#generatedRun;
		if (
			generated &&
			run &&
			inputs.value.generated &&
			!inputs.value.session &&
			readExecutionKey(this.effectiveDoc) === readExecutionKey(generated.doc)
		)
			return { ok: true as const, value: run };
		return this.#readRun(this.effectiveDoc, this.parameters, inputs.value);
	});
	readonly #activeInputs = $derived(this.#liveRun.ok ? this.#liveInputs : this.#canonicalInputs);
	readonly #input = $derived.by(() => {
		if (!this.#activeInputs.ok) throw new RangeError(this.#activeInputs.message);
		return this.#activeInputs.value;
	});
	readonly #addressedSite = $derived(this.#input.rawSite);
	readonly site = $derived(readStudySite(this.#addressedSite, this.#plan.value, this.lattice));
	readonly run = $derived.by(() => {
		if (this.#liveRun.ok) return this.#liveRun.value;
		const fallback = this.#readRun(this.canonicalDoc, this.parameters, this.#input);
		if (fallback.ok) return fallback.value;
		try {
			const { manualSeed: occupancy, placed } = this.#input;
			return readAddressedStudy(this.site, { occupancy, placed }, this.parameters);
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
		}
	});
	/** The graph's actual occupancy also drives drawing, picking and placement. */
	readonly current: StudySession = $derived({
		...(this.#input.session?.selection ?? {}),
		state: {
			occupancy: this.run?.occupancy ?? this.#input.manualSeed,
			placed: this.run?.placed ?? this.#input.placed,
			counter: this.#input.session?.counter ?? this.#input.preset.counter
		}
	});
	readonly geometry = $derived(
		readStudyGeometry(
			this.site,
			this.run ?? { occupancy: this.current.state.occupancy, bodies: [], foundations: [] }
		)
	);

	readonly diagnostics = $derived.by(() => {
		return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
	});

	/** The body the Body and Frame controls edit: the picked one, else the body edited last, so
	 * shrinking it keeps it the target, else the largest. */
	readonly bodyId = $derived.by(
		() => this.markedBodyId ?? readDefaultBody(this.geometry.bodies)?.id
	);
	/** The body drawn as selected: only one the reader picked or edited. The untouched study keeps
	 * its calm model look, so the default target is not highlighted (#296). */
	readonly markedBodyId = $derived.by(() => {
		const { selected } = this.current;
		const { bodies } = this.geometry;
		if (selected && bodies.some(({ id }) => id === selected)) return selected;
		return readPlacements(this.doc).findLast(({ body }) => bodies.some(({ id }) => id === body))
			?.body;
	});
	readonly graphNodes = $derived.by(() => {
		const run = this.#liveRun;
		return run.ok && 'graphNodes' in run.value ? run.value.graphNodes : undefined;
	});
	readonly #bodyEdit = $derived(
		this.bodyId === undefined
			? undefined
			: readStudyPlacementEdit(this.doc, this.bodyId, this.graphNodes)
	);
	readonly bodyShape = $derived(this.#bodyEdit?.placement ?? bodyPlacementDefaults);
	readonly bodyFrame = $derived(this.#bodyEdit?.frame);

	/** The document with the edited body's fill and setback changed. */
	readShapeDoc(shape: Pick<BodyPlacementParameters, 'fill' | 'setbackM'>): GraphDoc {
		const id = this.bodyId;
		return id === undefined ? this.doc : createShapeEditDoc(this.doc, id, this.bodyShape, shape);
	}

	/** The document with the edited body's frame turned or shifted. */
	readFrameDoc(change: Partial<Pick<BodyFrameParameters, 'offsetM' | 'yawRad'>>): GraphDoc {
		const body = this.geometry.bodies.find(({ id }) => id === this.bodyId);
		if (!body) return this.doc;
		return createFrameEditDoc(this.doc, body, this.bodyFrame, change, this.graphNodes);
	}

	setBodyShape(shape: Pick<BodyPlacementParameters, 'fill' | 'setbackM'>) {
		this.doc = this.readShapeDoc(shape);
	}

	setBodyFrame(change: Partial<Pick<BodyFrameParameters, 'offsetM' | 'yawRad'>>) {
		this.doc = this.readFrameDoc(change);
	}

	#canonicalFor(doc: GraphDoc, parameters: StudyParameters) {
		return doc === this.#initialDoc
			? this.#initialDoc
			: createStudyDoc(parameters, this.#generated?.house.growth);
	}

	#inputsFor(doc: GraphDoc, parameters: StudyParameters) {
		return this.#readInputs({
			doc,
			parameters,
			plan: this.#plan,
			canonical: this.#canonicalFor(doc, parameters),
			storeyCap: this.#capOf(parameters.lattice, parameters.basement ?? false),
			house: this.#generatedPlan,
			sessions: this.#sessions
		});
	}

	#prepareChange(doc: GraphDoc) {
		const effective = clampStudyStoreys(doc, this.#capOf);
		const parameters = readStudyParameters(effective, initialParameters, choices);
		const inputs = this.#inputsFor(effective, parameters);
		const next = { doc, effective, parameters, inputs };
		if (
			!inputs.ok ||
			!readPlacements(this.doc).length ||
			readExecutionKey(effective) === readExecutionKey(this.effectiveDoc)
		)
			return next;
		const prior = this.#liveInputs;
		if (!prior.ok) return next;
		const previous = this.#liveRun;
		const before = previous.ok
			? { ok: true as const, value: previous.value.occupancy }
			: this.#runner.readOccupancy(this.effectiveDoc, prior.value.bindings);
		const after = this.#runner.readOccupancy(effective, inputs.value.bindings);
		if (!before.ok || !after.ok) return next;
		const kept = pruneStudyPlacements(doc, this.doc, before.value, after.value);
		return {
			...next,
			doc: kept,
			effective: kept === doc ? effective : clampStudyStoreys(kept, this.#capOf)
		};
	}

	/** Whether the candidate evaluates with the addressing and session it will commit. */
	isValid(doc: GraphDoc): boolean {
		const { effective, parameters, inputs } = this.#prepareChange(doc);
		return inputs.ok && this.#readRun(effective, parameters, inputs.value).ok;
	}

	/** Commits graph edits, dropping existing placement edits only when their owners disappear. */
	setDoc(doc: GraphDoc) {
		this.doc = this.#prepareChange(doc).doc;
	}

	/** Moves one number setting from its current value toward the request and stops at the last
	 * value the validity checks accept (#300). A study that already fails takes the request. */
	setLimited(from: number, to: number, step: number, build: (value: number) => GraphDoc) {
		const next = build(to);
		if (next === this.doc) return;
		const fits = (doc: GraphDoc) =>
			this.isValid(this.system === 'frame' ? setStudyParameter(doc, 'system', 'stack') : doc);
		if (this.diagnostics.length || fits(next)) {
			this.setDoc(next);
			return;
		}
		const value = limitNumberEdit(from, to, step, (candidate) => fits(build(candidate)));
		if (value !== from) this.setDoc(build(value));
	}

	#readRun(doc: GraphDoc, parameters: StudyParameters, input: StudyInputs) {
		return this.#runner.readRun(doc, input.bindings, {
			canonical: input.canonical
				? {
						site: input.rawSite,
						occupancy: input.manualSeed,
						edits: input.growthEdits,
						placed: input.placed,
						presetBodies: input.presetBodies,
						system: parameters.system,
						suggestions: parameters.suggestions,
						growth: {
							branchStoreys: graphDefaults.growthBranchStoreys,
							...this.#generated?.house.growth,
							steps: parameters.steps
						}
					}
				: undefined
		});
	}

	setSession({ state, ...selection }: StudySession) {
		const { sessionKey: key, mode, session, edits, rawSite } = this.#input;
		const sessions = this.#sessions?.key === key ? this.#sessions : {};
		const previous = this.current.state;
		if (state.occupancy !== previous.occupancy)
			this.doc = pruneStudyPlacements(this.doc, this.doc, previous.occupancy, state.occupancy);
		this.#sessions = {
			...sessions,
			key,
			[mode]: {
				selection,
				edits: recordStudyEdits(edits, previous.occupancy, state.occupancy, rawSite.space),
				placed: state.placed === previous.placed ? session?.placed : state.placed,
				counter: state.counter
			}
		};
	}

	get appliedSeed() {
		return this.#generated?.house.seed;
	}

	generateHouse(seed: string) {
		if (
			this.#generated?.doc === this.doc &&
			this.appliedSeed === readHouseSeed(seed) &&
			!this.#input.session
		)
			return;
		const house = generateStudyHouse(seed);
		const doc = createStudyDoc(
			{
				lattice: house.lattice,
				storeys: house.storeys,
				basement: house.basement,
				steps: house.growth.steps,
				suggestions: house.suggestions,
				system: house.run.system
			},
			house.growth
		);
		this.#generated = { house, doc };
		this.grid = house.grid;
		this.subdivision = house.subdivision ?? 'none';
		this.doc = doc;
		this.#sessions = undefined;
	}

	reset() {
		const { sessionKey, mode } = this.#input;
		this.doc = createBodyPlacementDoc(this.doc, []);
		if (this.#sessions?.key === sessionKey)
			this.#sessions = { ...this.#sessions, [mode]: undefined };
	}

	#clearGeneratedPlan() {
		const generated = this.#generated;
		if (!generated) return;
		this.#generated = undefined;
		this.#sessions = undefined;
		this.doc = resetStudyGrowth(this.doc);
	}

	setGrid(value: string | number) {
		const next = planGridChoices.find((choice) => choice.id === value)?.id;
		if (next && next !== this.grid) {
			this.#clearGeneratedPlan();
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.grid = next;
		}
	}

	setSubdivision(value: string | number) {
		const next = subdivisions.find((choice) => choice === value);
		if (next && next !== this.subdivision) {
			this.#clearGeneratedPlan();
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.subdivision = next;
		}
	}

	setParameter<K extends keyof StudyParameters>(key: K, value: StudyParameters[K]) {
		this.setDoc(setStudyParameter(this.doc, key, value));
	}

	/** The one height control: sets the address space and, while the tower grows, its growth. */
	setStoreys(value: number) {
		const storeys = Math.min(value, this.storeyCap);
		const doc = setStudyParameter(this.doc, 'storeys', storeys);
		const { storeys: previous, steps } = this.parameters;
		this.setDoc(steps > 0 && storeys !== previous ? setStudyParameter(doc, 'steps', storeys) : doc);
	}

	/** Grows the tower up to the current height, or returns to the manual preset. */
	setGrowth(grow: boolean) {
		this.setParameter('steps', grow ? this.parameters.storeys : 0);
	}

	setLattice(value: string | number) {
		const next = latticeChoices.find((choice) => choice === value);
		if (next && next !== this.lattice) {
			this.doc = createBodyPlacementDoc(this.doc, []);
			this.setParameter('lattice', next);
		}
	}

	setSystem(value: string | number) {
		const next = structuralSystems.ids.find((id) => id === value);
		if (next) this.setParameter('system', next);
	}
}
