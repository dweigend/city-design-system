import type { GraphDoc, GraphInputs } from '../../../lib/core/dataflow';
import {
	createStudyRunner,
	readExecutionKey,
	readNodeParameters,
	type StudyResult
} from '../../../lib/world/architecture-studies';
import { readStudyDiagnostic } from './study-editor';
import { setEditorParameter } from './study-graph';

export type BodyStudy = Readonly<{
	doc: GraphDoc;
	seed: number;
	inputs: GraphInputs;
	run: StudyResult;
}>;

type StudyDraft = Readonly<{
	seed: number;
	recipeKey: string;
	scopeKey?: string;
	recipeOp?: string;
	baseDoc: GraphDoc;
	inputs: GraphInputs;
	doc: GraphDoc;
	lastGood: Readonly<{ seed: number; result: StudyResult }>;
}>;

/** Holds a recipe's edited graph and evaluated model while the graph panel opens and closes. */
export class BodyStudyGraph {
	readonly #runner = createStudyRunner();
	readonly #base: () => BodyStudy | undefined;
	readonly #prepare: (doc: GraphDoc, previous: GraphDoc) => GraphDoc;
	readonly #readSeed?: () => number;
	readonly #readScopeKey?: () => string;
	#draft = $state.raw<StudyDraft>();

	constructor(
		base: () => BodyStudy | undefined,
		prepare: (doc: GraphDoc, previous: GraphDoc) => GraphDoc = (doc: GraphDoc) => doc,
		readSeed?: () => number,
		readScopeKey?: () => string
	) {
		this.#base = base;
		this.#prepare = prepare;
		this.#readSeed = readSeed;
		this.#readScopeKey = readScopeKey;
	}

	readonly base = $derived.by(() => this.#base());
	// A seed replaces the evaluated base while its authored recipe and draft stay in place.
	readonly #recipeKey = $derived(this.base && readExecutionKey(this.base.doc));
	readonly #scopeKey = $derived(this.#readScopeKey?.());
	readonly #activeDraft = $derived(
		this.#draft &&
			(this.base !== undefined
				? this.#draft.recipeKey === this.#recipeKey
				: this.#scopeKey !== undefined && this.#draft.scopeKey === this.#scopeKey)
			? this.#draft
			: undefined
	);
	readonly #seed = $derived(this.#readSeed?.() ?? this.base?.seed ?? this.#activeDraft?.seed);
	readonly #inputs = $derived(this.base?.inputs ?? this.#activeDraft?.inputs);
	readonly canonicalDoc = $derived(this.base?.doc ?? this.#activeDraft?.baseDoc);
	readonly doc = $derived(this.#activeDraft?.doc ?? this.base?.doc);
	readonly #result = $derived.by(() => {
		const { base, doc } = this;
		if (doc && this.#inputs && this.#seed !== undefined)
			return this.#evaluate(base, doc, this.#inputs, this.#seed);
	});
	readonly run = $derived.by(() => {
		if (this.#result?.ok) return this.#result.value;
		const draft = this.#activeDraft;
		return draft && draft.lastGood.seed === this.#seed ? draft.lastGood.result : this.base?.run;
	});
	readonly diagnostics = $derived(
		this.#result && !this.#result.ok ? [readStudyDiagnostic(this.#result)] : []
	);

	#evaluate(base: BodyStudy | undefined, doc: GraphDoc, inputs: GraphInputs, seed: number) {
		if (
			base &&
			seed === base.seed &&
			(doc === base.doc || readExecutionKey(doc) === readExecutionKey(base.doc))
		)
			return { ok: true as const, value: base.run };
		return this.#runner.readRun(doc, inputs, { seed, requireGeometry: true });
	}

	readonly #recipe = $derived.by(() => {
		const { base, doc } = this;
		if (!doc) return;
		const initial = base?.doc.outputs.choices?.node;
		const op = base?.doc.nodes.find(({ id }) => id === initial)?.op ?? this.#activeDraft?.recipeOp;
		if (!op) return;
		const active = doc.outputs.choices?.node ?? initial;
		const recipes = doc.nodes.filter((node) => node.op === op);
		return (
			recipes.find(({ id }) => id === active) ?? (recipes.length === 1 ? recipes[0] : undefined)
		);
	});
	/** Evaluated output of the active recipe node. */
	readonly recipeResult = $derived(this.#recipe && this.run?.graphNodes?.[this.#recipe.id]);
	readonly #choices = $derived(
		this.#recipe ? readNodeParameters(this.#recipe, this.recipeResult) : []
	);

	/** Resolves the same choice value and parameter bounds shown in the graph inspector. */
	readChoiceParameter(name: string) {
		return this.#choices.find(({ id }) => id === `choices.${name}`);
	}

	/** Shows the recipe's resolved choice in its sidebar control. */
	readChoice(name: string) {
		return this.readChoiceParameter(name)?.value;
	}

	/** Edits the same recipe node from the sidebar and the graph inspector. */
	setChoice(name: string, value: string | number | boolean) {
		if (!this.doc || !this.#recipe) return false;
		this.setDoc(setEditorParameter(this.doc, this.#recipe.id, `choices.${name}`, value));
		return true;
	}

	isValid(doc: GraphDoc) {
		const previous = this.doc ?? this.base?.doc;
		if (!previous || !this.#inputs || this.#seed === undefined) return false;
		return this.#evaluate(this.base, this.#prepare(doc, previous), this.#inputs, this.#seed).ok;
	}

	setDoc(doc: GraphDoc) {
		const { base } = this;
		const draft = this.#activeDraft;
		const recipeKey = this.#recipeKey ?? draft?.recipeKey;
		const baseDoc = base?.doc ?? draft?.baseDoc;
		const inputs = this.#inputs;
		const seed = this.#seed;
		const previous = this.doc ?? base?.doc;
		const lastGood =
			this.#result?.ok && seed !== undefined
				? { seed, result: this.#result.value }
				: draft && draft.lastGood.seed === seed
					? draft.lastGood
					: base
						? { seed: base.seed, result: base.run }
						: draft?.lastGood;
		if (
			!previous ||
			!baseDoc ||
			!inputs ||
			seed === undefined ||
			recipeKey === undefined ||
			!lastGood
		)
			return;
		this.#draft = {
			seed,
			recipeKey,
			scopeKey: this.#scopeKey ?? draft?.scopeKey,
			recipeOp: this.#recipe?.op ?? draft?.recipeOp,
			baseDoc,
			inputs,
			doc: this.#prepare(doc, previous),
			lastGood
		};
	}
}
