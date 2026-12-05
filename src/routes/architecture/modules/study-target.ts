import type { GraphDoc } from '../../../lib/core/dataflow';
import { bounds } from '../../../lib/core/geometry';
import { readLoopCenter } from '../../../lib/domain/address-space';
import { encodeKey } from '../../../lib/core/ref';
import {
	worldBodyFrame,
	type BodyFrameParameters,
	type BodyPlacementParameters,
	type ModuleBody
} from '../../../lib/domain/module-body';
import { createEditedStudyPlacementDoc } from '../../../lib/world/architecture-studies';

/** The body the Body and Frame controls edit until the reader picks one: the one with the
 * largest bounding volume, which no neighbour hides from the study camera (#296). */
export function readDefaultBody(bodies: readonly ModuleBody[]): ModuleBody | undefined {
	let best: { body: ModuleBody; volume: number } | undefined;
	for (const body of bodies) {
		const box = bounds(body.patches.flatMap(({ inset }) => inset));
		if (!box) continue;
		const volume = [0, 1, 2].reduce((product, i) => product * (box.max[i] - box.min[i]), 1);
		if (!best || volume > best.volume) best = { body, volume };
	}
	return best?.body;
}

type Shape = Pick<BodyPlacementParameters, 'fill' | 'setbackM'>;

/** The document with one body's fill and setback changed, or the same document when nothing
 * changes. */
export function createShapeEditDoc(doc: GraphDoc, body: string, current: Shape, shape: Shape) {
	const setbackChanged = shape.setbackM !== current.setbackM;
	const fillChanged = shape.fill.some((ratio, axis) => ratio !== current.fill[axis]);
	if (!setbackChanged && !fillChanged) return doc;
	return createEditedStudyPlacementDoc(doc, body, {
		...(setbackChanged && { setbackM: shape.setbackM }),
		...(fillChanged && { fill: shape.fill })
	});
}

const editFrameId = (body: string) => encodeKey(['module-study', 'frame', body]);

/** The document with one body's frame turned or shifted. A body without a frame of its own gets
 * one about its centre; a frame back at the identity returns the body to the world frame. */
export function createFrameEditDoc(
	doc: GraphDoc,
	body: ModuleBody,
	current: BodyFrameParameters | undefined,
	change: Partial<Pick<BodyFrameParameters, 'offsetM' | 'yawRad'>>,
	graphNodes?: Readonly<Record<string, unknown>>
): GraphDoc {
	const editable = current ?? {
		frame: editFrameId(body.id),
		parent: worldBodyFrame.frame,
		pivotM: readLoopCenter(body.patches.flatMap(({ loop }) => loop)),
		offsetM: worldBodyFrame.originM,
		yawRad: worldBodyFrame.yawRad
	};
	const next = { ...editable, ...change };
	const identity =
		next.frame === editFrameId(body.id) &&
		next.yawRad === worldBodyFrame.yawRad &&
		next.offsetM.every((value) => value === 0);
	if (identity && !current) return doc;
	return createEditedStudyPlacementDoc(
		doc,
		body.id,
		{ frame: identity ? worldBodyFrame.frame : next.frame },
		identity ? undefined : next,
		graphNodes
	);
}
