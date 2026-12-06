import { isSimplePolygon, measureOffsetDot, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import type { BodyPatch, ModuleBody } from './body';
import { physicalPatch } from './physical-face';
import { prismRemnantKey } from './prism-face-key';
import {
	expandedPlanes,
	prismIntersects,
	quantizeCut,
	readMaterialPlanes,
	subtractPrism
} from './prism-material';
import { readPrismPath, type PrismCutParameters } from './prism-path';
import { quantizedProjection, readOpenings, survivingPorts } from './prism-ports';

export function readPrismEnvelope(body: ModuleBody) {
	const envelope = body.physical?.envelope ?? body.patches.map(({ inset }) => inset);
	if (body.carved && !body.physical?.envelope)
		throw new RangeError('Convex prism cuts require an uncut convex envelope');
	const points = envelope.flat();
	if (
		readMaterialPlanes(envelope).some(({ origin, normal }) =>
			points.some((point) => quantizeCut(measureOffsetDot(normal, origin, point)) > 0)
		)
	)
		throw new RangeError('Convex prism cuts require a convex host');
	return envelope;
}

function readFace({ patches }: ModuleBody, key: string) {
	const patch = patches.find(({ id, physical }) => id === key || physical?.source === key);
	if (!patch || patch.physical?.pocket) throw new RangeError(`Unknown exterior cut face ${key}`);
	return patch;
}

function remnant(patch: BodyPatch, ring: readonly Vec3[], id: string) {
	const { id: face, ...provenance } = prismRemnantKey(patch, id, ring.length);
	const holes = [...(patch.holes ?? []), ring];
	const project = quantizedProjection(patch);
	if (!isSimplePolygon(project(patch.inset), holes.map(project)))
		throw new RangeError('Cut overlaps another opening or reaches its face boundary');
	return {
		...physicalPatch(face, patch.inset, holes, patch),
		physical: { ...provenance, cut: id }
	};
}

function readCutKey(body: ModuleBody, entry: BodyPatch, operation: string) {
	const id = encodeKey([operation, body.id, entry.physical?.source ?? entry.id]);
	if (body.physical?.voids?.some((cut) => cut.id === id))
		throw new RangeError(`Duplicate authored cut ${id}`);
	return id;
}

function sourceOf(patch: BodyPatch) {
	return patch.physical?.source ?? patch.id;
}

function readPanelEnvelope(body: ModuleBody, entry: BodyPatch, exit?: BodyPatch) {
	const panels = body.physical?.panels;
	if (!panels) return;
	const panel = panels.find(({ skins }) => skins.includes(sourceOf(entry)));
	if (panel && (!exit || panel.skins.includes(sourceOf(exit)))) return panel.envelope;
	throw new RangeError('A folded cut must stay between skins of the same panel');
}

function prepareCut(body: ModuleBody, spec: PrismCutParameters, operation: string) {
	const entry = readFace(body, spec.face);
	const exit = spec.mode === 'pierce' ? readFace(body, spec.exit) : undefined;
	if (entry === exit) throw new RangeError('Cut entry and exit must be distinct');
	const panel = readPanelEnvelope(body, entry, exit);
	const envelope = panel ?? readPrismEnvelope(body);
	const id = readCutKey(body, entry, operation);
	const { margin, voidFaces, front, back, pocket } = readPrismPath(spec, envelope, entry, exit);
	const planes = readMaterialPlanes(voidFaces);
	for (const old of body.physical?.voids ?? []) {
		if (prismIntersects(old.faces, expandedPlanes(planes, Math.max(margin, old.marginM))))
			throw new RangeError('Cut violates the web between hollows');
	}
	return { id, entry, exit, envelope, panel, margin, voidFaces, front, back, pocket, planes };
}

function readCutEnds(
	entry: BodyPatch,
	exit: BodyPatch | undefined,
	front: readonly Vec3[],
	back?: readonly Vec3[]
) {
	const ends = new Map([[entry, front]]);
	if (exit && back) ends.set(exit, back);
	return ends;
}

export function buildPrismCut(body: ModuleBody, spec: PrismCutParameters, operation: string) {
	const { id, entry, exit, envelope, panel, margin, voidFaces, front, back, pocket, planes } =
		prepareCut(body, spec, operation);
	const ends = readCutEnds(entry, exit, front, back);
	const replacements = new Map([...ends].map(([face, ring]) => [face, remnant(face, ring, id)]));
	const { records, ports } = survivingPorts(body, replacements, operation);
	const openings = readOpenings(body, ends, id);
	const walls = pocket.map((face, i) => ({
		...physicalPatch(encodeKey([id, 'cut-face', String(i)]), face.toReversed(), [], entry),
		across: null,
		dockable: false,
		physical: {
			source: entry.physical?.source ?? entry.id,
			cut: operation,
			opening: openings.openings[0].id,
			pocket: true as const
		}
	}));
	const pieces = (body.physical?.pieces ?? [envelope]).flatMap((piece) =>
		panel && !prismIntersects(piece, planes) ? [piece] : subtractPrism(piece, planes)
	);
	const resolved: ModuleBody = {
		...body,
		carved: true,
		patches: [...body.patches.map((patch) => replacements.get(patch) ?? patch), ...walls],
		ports: [...ports, ...openings.ports],
		physical: {
			...body.physical,
			...(!panel && { envelope }),
			pieces,
			voids: [...(body.physical?.voids ?? []), { id, faces: voidFaces, marginM: margin }]
		}
	};
	return { body: resolved, cutPorts: records, openings: openings.openings, voidFaces };
}
