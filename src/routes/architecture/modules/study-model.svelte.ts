export { studyInputs, subdivisions } from './study-defaults';

import { bodyPlacementDefaults } from '$lib/domain/module-body';
import type { GraphDoc } from '$lib/core/dataflow';
import type { Drawable } from '$lib/scene/surface';
import type { GraphEditorChange, GraphEditorDiagnostic } from '$lib/ui/graph-editor';
import type { CameraRay, ViewFit } from '$lib/scene/stage';
import { createStudyClient } from './study-client';
import { defaultPlanGrid } from '../../../config/module-study';
import { initialDoc, initialParameters } from './study-defaults';
import type { StudyAction, StudyDisplay, StudySnapshot } from './study-wire';

const empty: readonly Drawable[] = [];

/** Browser-side view of the worker session. Controls read the latest accepted snapshot. */
export class StudyModel {
	#published = $state.raw<StudySnapshot>();
	readonly #drawRevisions = new WeakMap<readonly Drawable[], number>();
	#view: StudyDisplay = { guide: false, tool: 'module' };
	diagnostics = $state.raw<readonly GraphEditorDiagnostic[]>([]);
	drawables = $state.raw<readonly Drawable[]>(empty);
	fit = $state.raw<ViewFit>({});
	settled = $state(0);
	readonly #client = createStudyClient((reply, drawables) => {
		this.settled = reply.revision;
		this.diagnostics = reply.diagnostic ? [reply.diagnostic] : [];
		if (!reply.ok || !reply.snapshot) return;
		this.#published = reply.snapshot;
		if (!reply.retainDrawList && drawables) {
			this.#drawRevisions.set(drawables, reply.snapshot.drawRevision);
			this.drawables = drawables;
		}
		if (JSON.stringify(this.fit) !== JSON.stringify(reply.snapshot.fit))
			this.fit = reply.snapshot.fit;
	});

	start() {
		this.#client.start();
		this.#send();
		return () => this.#client.close();
	}

	#send(action?: StudyAction) {
		this.#client.send(this.#view, action);
	}

	setView(view: StudyDisplay) {
		if (this.#view.guide === view.guide && this.#view.tool === view.tool) return;
		this.#view = view;
		this.#send();
	}

	get ready() {
		return this.#published !== undefined;
	}

	get doc() {
		return this.#published?.doc ?? initialDoc;
	}
	get effectiveDoc() {
		return this.#published?.effectiveDoc ?? initialDoc;
	}
	get canonicalDoc() {
		return this.#published?.canonicalDoc ?? initialDoc;
	}
	get grid() {
		return this.#published?.grid ?? defaultPlanGrid;
	}
	get subdivision() {
		return this.#published?.subdivision ?? 'none';
	}
	get canSubdivide() {
		return this.#published?.canSubdivide ?? false;
	}
	get parameters() {
		return this.#published?.parameters ?? initialParameters;
	}
	get system() {
		return this.parameters.system;
	}
	get suggestions() {
		return this.parameters.suggestions;
	}
	get lattice() {
		return this.parameters.lattice;
	}
	get basement() {
		return this.parameters.basement ?? false;
	}
	get storeyCap() {
		return this.#published?.storeyCap ?? initialParameters.storeys;
	}
	get bodyId() {
		return this.#published?.bodyId;
	}
	get bodyShape() {
		return this.#published?.bodyShape ?? bodyPlacementDefaults;
	}
	get bodyFrame() {
		return this.#published?.bodyFrame;
	}
	get preview() {
		return this.#published?.preview;
	}
	get pending() {
		return this.#client.pending;
	}
	get graphNodes() {
		return this.#published?.graphNodes;
	}
	get appliedSeed() {
		return this.#published?.appliedSeed;
	}

	setDoc(doc: GraphDoc) {
		this.#send({ kind: 'doc', doc });
	}
	editGraph(change: GraphEditorChange) {
		this.#send({ kind: 'graph-edit', change });
	}
	setGrid(value: string | number) {
		this.#send({ kind: 'grid', value });
	}
	setSubdivision(value: string | number) {
		this.#send({ kind: 'subdivision', value });
	}
	setLattice(value: string | number) {
		this.#send({ kind: 'lattice', value });
	}
	setStoreys(value: number) {
		this.#send({ kind: 'storeys', value });
	}
	setGrowth(value: boolean) {
		this.#send({ kind: 'growth', value });
	}
	setParameter(key: 'basement' | 'suggestions', value: boolean) {
		this.#send({ kind: 'parameter', key, value });
	}
	setSystem(value: string) {
		this.#send({ kind: 'parameter', key: 'system', value });
	}
	generateHouse(seed: string) {
		this.#send({ kind: 'house', seed });
	}
	reset() {
		this.#send({ kind: 'reset' });
	}
	pick(ray: CameraRay, tool: StudyDisplay['tool'], displayed?: readonly Drawable[]) {
		const displayedRevision = displayed && this.#drawRevisions.get(displayed);
		if (displayedRevision !== undefined) this.#send({ kind: 'pick', ray, tool, displayedRevision });
	}
	setLimited(parameterId: string, startValue: number, targetValue: number, step: number) {
		const nodeId = this.bodyId;
		if (!nodeId) return;
		this.#send({
			kind: 'limit',
			edit: { target: { nodeId, parameterId }, startValue, targetValue, step }
		});
	}
}
