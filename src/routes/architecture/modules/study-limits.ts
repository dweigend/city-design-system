import type { GraphDoc } from '../../../lib/core/dataflow';
import type { GraphEditorChange } from '../../../lib/ui/graph-editor';
import { readNodeParameters } from '../../../lib/world/architecture-studies';
import { applyStudyChange, readEditorRef } from './study-editor';

/** The requested value when it is valid. Otherwise the valid value nearest to it on the step
 * grid between the current, valid value and the request, found by bisection: a control stops at
 * the last setting the validity checks accept instead of failing (#300). Validity is taken to
 * hold up to one limit on the way, as overlap and slot crossing grow with the change. */
export function limitNumberEdit(
	from: number,
	to: number,
	step: number,
	valid: (value: number) => boolean
): number {
	if (to === from || valid(to)) return to;
	const distance = Math.abs(to - from);
	const direction = Math.sign(to - from);
	const at = (steps: number) => from + direction * Math.min(steps * step, distance);
	let good = 0;
	let bad = Math.ceil(distance / step);
	while (bad - good > 1) {
		const middle = Math.floor((good + bad) / 2);
		if (valid(at(middle))) good = middle;
		else bad = middle;
	}
	return at(good);
}

/** Applies an editor change. A number parameter that would turn a valid study invalid stops at
 * the nearest valid value instead, and a change that has no valid step leaves the document as it
 * is. Every other change applies as it is. */
export function applyLimitedChange(
	doc: GraphDoc,
	change: GraphEditorChange,
	kinds: Parameters<typeof applyStudyChange>[2],
	valid?: (doc: GraphDoc) => boolean,
	results?: Readonly<Record<string, unknown>>
): GraphDoc {
	const next = applyStudyChange(doc, change, kinds);
	if (!valid || change.kind !== 'parameter' || typeof change.value !== 'number') return next;
	if (next === doc || valid(next) || !valid(doc)) return next;
	const ref = readEditorRef(change.nodeId);
	const node = ref?.kind === 'op' ? doc.nodes.find(({ id }) => id === ref.id) : undefined;
	const current =
		node &&
		readNodeParameters(node, results?.[node.id]).find(({ id }) => id === change.parameterId);
	if (current?.kind !== 'number') return next;
	const edit = (value: number) => applyStudyChange(doc, { ...change, value }, kinds);
	const from = current.value as number;
	const value = limitNumberEdit(from, change.value, current.step, (v) => valid(edit(v)));
	return value === from ? doc : edit(value);
}
