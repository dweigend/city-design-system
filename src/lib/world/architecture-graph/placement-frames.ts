import { worldBodyFrame, type BodyFrameParameters } from '../../domain/module-body';

export function parentFirst(frames: readonly BodyFrameParameters[]) {
	const byId = new Map<string, BodyFrameParameters>();
	for (const frame of frames) {
		if (frame.frame === worldBodyFrame.frame || byId.has(frame.frame))
			throw new RangeError(`Duplicate frame ${frame.frame}`);
		byId.set(frame.frame, frame);
	}
	const ordered: BodyFrameParameters[] = [];
	const done = new Set([worldBodyFrame.frame]);
	const visiting = new Set<string>();
	const visit = (id: string) => {
		if (done.has(id)) return;
		if (visiting.has(id)) throw new RangeError(`Body frame cycle at ${id}`);
		const frame = byId.get(id);
		if (!frame) throw new RangeError(`Unknown parent frame ${id}`);
		visiting.add(id);
		visit(frame.parent);
		visiting.delete(id);
		done.add(id);
		ordered.push(frame);
	};
	for (const { frame } of frames) visit(frame);
	return ordered;
}
