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
	planGridChoices,
	type ParcelSubdivision
} from '../../../lib/world/architecture-site';
import { defaultPlanGrid } from '../../../config/module-study';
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

import { initialDoc, initialParameters, subdivisions } from './study-defaults';
import type { StudySessionState } from './study-wire';

const choices = { lattices: latticeChoices, systems: structuralSystems.ids };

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
	readonly #initialDoc = initialDoc;
	readonly #cached = new Map<string, unknown>();
	#grid: string = defaultPlanGrid;
	#subdivision: ParcelSubdivision | 'none' = 'none';
	#doc = this.#initialDoc;
	readonly #runner = createStudyRunner();
	#generated?: Readonly<{
		house: ReturnType<typeof generateStudyHouse>;
		doc: GraphDoc;
		run: ReturnType<typeof readStudyHouseRun>;
	}>;
	#sessions?: StudySessions;
	readonly #readInputs = createStudyInputReader(this.#runner);

	readState(): StudySessionState {
		return {
			// The default document keeps its identity with the initial or generated study on restore.
			doc: this.doc === (this.#generated?.doc ?? this.#initialDoc) ? undefined : this.doc,
			grid: this.grid,
			subdivision: this.subdivision,
			seed: this.appliedSeed,
			sessions: this.#sessions
		};
	}

	restore({ doc, grid, subdivision, seed, sessions }: StudySessionState) {
		if (seed !== undefined) this.generateHouse(String(seed));
		this.grid = grid;
		this.subdivision = subdivision;
		if (doc) this.doc = doc;
		this.#sessions = sessions;
		this.#cached.clear();
	}

	#read<T>(key: string, compute: () => T): T {
		if (!this.#cached.has(key)) this.#cached.set(key, compute());
		return this.#cached.get(key) as T;
	}

	get grid() {
		return this.#grid;
	}
	set grid(value: string) {
		if (value === this.#grid) return;
		this.#grid = value;
		this.#cached.clear();
	}
	get subdivision() {
		return this.#subdivision;
	}
	set subdivision(value: ParcelSubdivision | 'none') {
		if (value === this.#subdivision) return;
		this.#subdivision = value;
		this.#cached.clear();
	}
	get doc() {
		return this.#doc;
	}
	set doc(value: GraphDoc) {
		if (value === this.#doc) return;
		this.#doc = value;
		this.#cached.clear();
	}

	get #generatedPlan() {
		return this.#read('#generatedPlan', () => {
			const house = this.#generated?.house;
			if (house?.grid === this.grid && house.subdivision === this.#planSubdivision) return house;
		});
	}

	get #requested() {
		return this.#read('#requested', () =>
			readStudyParameters(this.doc, initialParameters, choices)
		);
	}
	get lattice() {
		return this.#requested.lattice;
	}
	get canSubdivide() {
		return this.#read('canSubdivide', () =>
			planGridChoices.some(({ id, kind }) => id === this.grid && kind === 'carrier')
		);
	}
	get #planSubdivision() {
		return this.#read('#planSubdivision', () =>
			this.canSubdivide && this.subdivision !== 'none' ? this.subdivision : undefined
		);
	}
	#cachedPlan?: {
		key: string;
		house: ReturnType<typeof generateStudyHouse> | undefined;
		plan: { revision: string; value: ReturnType<typeof createStudyPlan> };
		cap: ReturnType<typeof createStoreyCaps>;
	};
	get #planState() {
		const key = `${this.grid}/${this.#planSubdivision ?? 'none'}`;
		const house = this.#generatedPlan;
		if (this.#cachedPlan?.key !== key || this.#cachedPlan.house !== house) {
			const value = house?.plan ?? createStudyPlan(this.grid, undefined, this.#planSubdivision);
			this.#cachedPlan = {
				key,
				house,
				plan: { revision: key, value },
				cap: createStoreyCaps(value, choices.lattices)
			};
		}
		return this.#cachedPlan;
	}
	get #plan() {
		return this.#planState.plan;
	}

	/** Storey caps on this plan, measured once per lattice and basement choice. */
	get #capOf() {
		const { house, cap } = this.#planState;
		return (lattice: unknown, basement: boolean) =>
			house && house.lattice === lattice && house.basement === basement
				? house.cap
				: cap(lattice, basement);
	}
	/** Tallest address space the cell budget allows on this plan, lattice and basement. */
	get storeyCap() {
		return this.#read('storeyCap', () =>
			this.#capOf(this.lattice, this.#requested.basement ?? false)
		);
	}
	/** The document with every address node's height clamped to its cap. The stage, the
	 * sidebar, the graph editor and the export all read it. */
	get effectiveDoc() {
		return this.#read('effectiveDoc', () => clampStudyStoreys(this.doc, this.#capOf));
	}
	get parameters() {
		return this.#read('parameters', () =>
			readStudyParameters(this.effectiveDoc, initialParameters, choices)
		);
	}
	get basement() {
		return this.parameters.basement ?? false;
	}
	get system() {
		return this.parameters.system;
	}
	get suggestions() {
		return this.parameters.suggestions;
	}
	get canonicalDoc() {
		return this.#read('canonicalDoc', () => this.#canonicalFor(this.effectiveDoc, this.parameters));
	}
	get #liveInputs() {
		return this.#read('#liveInputs', () => this.#inputsFor(this.effectiveDoc, this.parameters));
	}
	get #canonicalInputs() {
		return this.#read('#canonicalInputs', () =>
			this.canonicalDoc === this.effectiveDoc
				? this.#liveInputs
				: this.#inputsFor(this.canonicalDoc, this.parameters)
		);
	}
	get #liveRun() {
		return this.#read('#liveRun', () => {
			const generated = this.#generated;
			const inputs = this.#liveInputs;
			if (!inputs.ok) return inputs;
			const run = generated?.run;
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
	}
	get #activeInputs() {
		return this.#read('#activeInputs', () =>
			this.#liveRun.ok ? this.#liveInputs : this.#canonicalInputs
		);
	}
	get #input() {
		return this.#read('#input', () => {
			if (!this.#activeInputs.ok) throw new RangeError(this.#activeInputs.message);
			return this.#activeInputs.value;
		});
	}
	get #addressedSite() {
		return this.#input.rawSite;
	}
	#displaySite?: ReturnType<typeof readStudySite>;
	#rawSite?: StudyInputs['rawSite'];
	get site() {
		const raw = this.#addressedSite;
		const previous = this.#displaySite;
		if (raw === this.#rawSite && previous?.latticeVariant === this.lattice) return previous;
		this.#rawSite = raw;
		return (this.#displaySite = readStudySite(raw, this.#plan.value, this.lattice));
	}
	get run() {
		return this.#read('run', () => {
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
	}
	/** The graph's actual occupancy also drives drawing, picking and placement. */
	get current(): StudySession {
		return this.#read('current', () => ({
			...(this.#input.session?.selection ?? {}),
			state: {
				occupancy: this.run?.occupancy ?? this.#input.manualSeed,
				placed: this.run?.placed ?? this.#input.placed,
				counter: this.#input.session?.counter ?? this.#input.preset.counter
			}
		}));
	}
	#resolvedGeometry?: {
		site: ReturnType<typeof readStudySite>;
		run: ModuleStudy['run'];
		drawing: ReturnType<typeof readStudyGeometry>;
	};
	get geometry() {
		const site = this.site;
		const run = this.run;
		if (!run)
			return this.#read('fallbackGeometry', () =>
				readStudyGeometry(site, {
					occupancy: this.current.state.occupancy,
					bodies: [],
					foundations: []
				})
			);
		if (this.#resolvedGeometry?.site !== site || this.#resolvedGeometry.run !== run)
			this.#resolvedGeometry = { site, run, drawing: readStudyGeometry(site, run) };
		return this.#resolvedGeometry.drawing;
	}

	get diagnostics() {
		return this.#read('diagnostics', () => {
			return this.#liveRun.ok ? [] : [readStudyDiagnostic(this.#liveRun)];
		});
	}

	/** The body the Body and Frame controls edit: the picked one, else the body edited last, so
	 * shrinking it keeps it the target, else the largest. */
	get bodyId() {
		return this.#read(
			'bodyId',
			() => this.markedBodyId ?? readDefaultBody(this.geometry.bodies)?.id
		);
	}
	/** The body drawn as selected: only one the reader picked or edited. The untouched study keeps
	 * its calm model look, so the default target is not highlighted (#296). */
	get markedBodyId() {
		return this.#read('markedBodyId', () => {
			const { selected } = this.current;
			const { bodies } = this.geometry;
			if (selected && bodies.some(({ id }) => id === selected)) return selected;
			return readPlacements(this.doc).findLast(({ body }) => bodies.some(({ id }) => id === body))
				?.body;
		});
	}
	get graphNodes() {
		return this.#read('graphNodes', () => {
			const run = this.#liveRun;
			return run.ok && 'graphNodes' in run.value ? run.value.graphNodes : undefined;
		});
	}
	get #bodyEdit() {
		return this.#read('#bodyEdit', () =>
			this.bodyId === undefined
				? undefined
				: readStudyPlacementEdit(this.doc, this.bodyId, this.graphNodes)
		);
	}
	get bodyShape() {
		return this.#read('bodyShape', () => this.#bodyEdit?.placement ?? bodyPlacementDefaults);
	}
	get bodyFrame() {
		return this.#read('bodyFrame', () => this.#bodyEdit?.frame);
	}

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
		if (next === this.doc) return from;
		const fits = (doc: GraphDoc) =>
			this.isValid(this.system === 'frame' ? setStudyParameter(doc, 'system', 'stack') : doc);
		if (this.diagnostics.length || fits(next)) {
			this.setDoc(next);
			return to;
		}
		const value = limitNumberEdit(from, to, step, (candidate) => fits(build(candidate)));
		if (value !== from) this.setDoc(build(value));
		return value;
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
		this.#cached.clear();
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
		this.#generated = { house, doc, run: readStudyHouseRun(house) };
		this.grid = house.grid;
		this.subdivision = house.subdivision ?? 'none';
		this.doc = doc;
		this.#sessions = undefined;
		this.#cached.clear();
	}

	reset() {
		const { sessionKey, mode } = this.#input;
		this.doc = createBodyPlacementDoc(this.doc, []);
		if (this.#sessions?.key === sessionKey)
			this.#sessions = { ...this.#sessions, [mode]: undefined };
		this.#cached.clear();
	}

	#clearGeneratedPlan() {
		const generated = this.#generated;
		if (!generated) return;
		this.#generated = undefined;
		this.#sessions = undefined;
		this.#cached.clear();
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
