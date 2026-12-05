import { expect, test } from 'bun:test';
import { encodeGraphDoc, readGraphDoc } from '../../../lib/core/dataflow';
import { bodyPlacementDefaults } from '../../../lib/domain/module-body';
import {
	createBodyPlacementDoc,
	type BodyModelGeometry
} from '../../../lib/world/architecture-graph';
import {
	createEditedStudyPlacementDoc,
	readArchitectureStudyGraph,
	readPierceStudy,
	readSpanStudy
} from '../../../lib/world/architecture-studies';
import { createStudyDoc, normalizeStudyDoc } from './study-graph';

function roundTrip(doc: Parameters<typeof encodeGraphDoc>[0]) {
	const read = readGraphDoc(JSON.parse(encodeGraphDoc(doc)));
	if (!read.ok) throw new Error(read.message);
	return read.value;
}

test('importing and editing a body preserves attachment nodes and their wiring on export', () => {
	const span = readSpanStudy(1, { mode: 'deck' });
	const pierce = readPierceStudy(1, { core: 'tower', selection: 'rule' });
	const link = span.geometry.links.find(({ role }) => role === 'deck');
	if (!link || !pierce.layout.inserts?.length) throw new Error('Expected span and pierce evidence');
	const target = { ...bodyPlacementDefaults, body: 'west' };
	const source = createBodyPlacementDoc(
		createStudyDoc({ lattice: 'box', storeys: 3, steps: 0, suggestions: false, system: 'stack' }),
		[target],
		pierce.layout.frames,
		pierce.layout.inserts,
		[{ mode: 'deck', ends: link.ends }],
		[{ seat: link.ends[0], bearing: link.ends[1] }],
		[pierce.shell]
	);
	const imported = normalizeStudyDoc(roundTrip(source));
	const exported = roundTrip(
		createEditedStudyPlacementDoc(imported, target.body, { setbackM: 0.1 })
	);
	const attachmentOps = ['body-span', 'body-shell', 'body-insert', 'body-support'];
	const attachments = imported.nodes.filter(({ op }) => attachmentOps.includes(op));
	expect(new Set(attachments.map(({ op }) => op))).toEqual(new Set(attachmentOps));
	expect(pierce.layout.inserts.some(({ mode }) => mode === 'pierce')).toBe(true);
	expect(exported.nodes.filter(({ op }) => attachmentOps.includes(op))).toEqual(attachments);
	expect(exported.edges).toEqual(imported.edges);
	expect(exported.outputs).toEqual(imported.outputs);
	expect(exported.nodes.find(({ op }) => op === 'body-placement')?.params).toMatchObject({
		body: 'west',
		setbackM: 0.1
	});
});

test('a seeded span keeps its graph and its other placement settings when a body is edited', () => {
	const seed = 1;
	const original = readSpanStudy(seed, { mode: 'deck' });
	const imported = normalizeStudyDoc(roundTrip(original.doc));
	const edited = roundTrip(createEditedStudyPlacementDoc(imported, 'west', { setbackM: 0.05 }));
	expect(edited.edges).toEqual(imported.edges);
	expect(edited.nodes.filter(({ op }) => op !== 'place-study-bodies')).toEqual(
		imported.nodes.filter(({ op }) => op !== 'place-study-bodies')
	);
	const run = readArchitectureStudyGraph(edited, { seed, inputs: original.inputs });
	if (!run.ok) throw new Error(run.message);
	const geometry = run.value.outputs.geometry as BodyModelGeometry;
	expect(geometry.links.find(({ role }) => role === 'deck')?.ends).toEqual(
		original.geometry.links.find(({ role }) => role === 'deck')?.ends
	);
	expect(geometry.faces.filter(({ parent }) => parent === 'west')).not.toEqual(
		original.geometry.faces.filter(({ parent }) => parent === 'west')
	);
	const frames = (faces: BodyModelGeometry['faces']) =>
		new Set(faces.filter(({ parent }) => parent === 'west').map(({ frame }) => frame));
	expect(frames(geometry.faces)).toEqual(frames(original.geometry.faces));
});
