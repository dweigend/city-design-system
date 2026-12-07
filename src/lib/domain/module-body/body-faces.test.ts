import { expect, test } from 'bun:test';
import type { Vec3 } from '../../core/geometry';
import {
	readAttachmentFaces,
	readBodyFaces,
	readShellFaces,
	type BodyPatch,
	type ShellGeometry
} from './index';
import { example } from './example';

test('body patches retain their loop references and publish pockets under the pocket slot', () => {
	const [body] = example();
	const [patch] = body.patches;
	const holes = [patch.inset.toReversed()];
	const pocket: BodyPatch = {
		...patch,
		id: 'pocket-face',
		holes,
		physical: { source: patch.id, cut: 'opening-cut', opening: 'aperture', pocket: true }
	};
	const [exterior, resolvedPocket] = readBodyFaces(
		{ id: body.id, patches: [patch, pocket] },
		{ frame: 'placed', slot: 'guest', pocketSlot: 'pocket' }
	);

	expect(exterior).toMatchObject({ role: 'exterior', slot: 'guest', opening: null, holesM: [] });
	expect(Object.hasOwn(exterior, 'cut')).toBe(false);
	expect(resolvedPocket).toMatchObject({
		id: { body: body.id, face: pocket.id },
		source: { body: body.id, face: patch.id },
		slot: 'pocket',
		role: 'pocket',
		frame: 'placed',
		opening: 'aperture',
		cut: 'opening-cut'
	});
	expect(resolvedPocket.outerM).toBe(patch.inset);
	expect(resolvedPocket.holesM).toBe(holes);
});

test('shell faces preserve cut-chain addresses and exposed piece order', () => {
	const outerM: readonly Vec3[] = [
		[0, 0, 0],
		[1, 0, 0],
		[1, 0, 1],
		[0, 0, 1]
	];
	const holesM = [outerM.toReversed()];
	const geometry: ShellGeometry = {
		body: 'shell-body',
		frame: 'shell-frame',
		outlineLocal: [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1]
		],
		thicknessM: 0.1,
		baseZ: 0,
		rimZ: 1,
		pieces: [
			{
				id: 'plate',
				kind: 'plate',
				facesM: [
					{ face: 'cap', outerM, exposed: false },
					{ face: 'outer', outerM, holesM, exposed: true, cuts: ['first', 'second'] }
				]
			},
			{
				id: 'collar',
				kind: 'collar',
				opening: 'aperture',
				facesM: [{ face: 'rim', outerM, exposed: true }]
			}
		],
		legsM: [],
		openings: []
	};
	const faces = readShellFaces(geometry);
	expect(faces).toHaveLength(2);
	const [plate, collar] = faces;
	expect(plate).toMatchObject({
		id: { face: '["plate/outer","first","second"]' },
		source: { face: 'plate/outer' },
		cut: 'second',
		opening: null,
		role: 'shell'
	});
	expect(plate.outerM).toBe(outerM);
	expect(plate.holesM).toBe(holesM);
	expect(collar).toMatchObject({ id: { face: 'collar/rim' }, role: 'collar', opening: 'aperture' });
	expect(collar.id).toBe(collar.source);
	expect(Object.hasOwn(collar, 'cut')).toBe(false);
});

test('attachment faces preserve key order', () => {
	const firstLoop: readonly Vec3[] = [
		[0, 0, 0],
		[1, 0, 0],
		[1, 1, 0],
		[0, 1, 0]
	];
	const secondLoop: readonly Vec3[] = [
		[0, 0, 1],
		[1, 0, 1],
		[1, 1, 1],
		[0, 1, 1]
	];
	const attachmentFaces = readAttachmentFaces(
		{ body: 'span-1', facesM: [firstLoop, secondLoop], faceKeys: ['bottom', 'top'] },
		'support'
	);
	expect(attachmentFaces.map((face) => [face.id.face, face.source.face, face.role])).toEqual([
		['bottom', 'bottom', 'support'],
		['top', 'top', 'support']
	]);
});

test('attachment faces require one face key per loop', () => {
	const loop: readonly Vec3[] = [
		[0, 0, 0],
		[1, 0, 0],
		[1, 1, 0],
		[0, 1, 0]
	];
	for (const faceKeys of [[], ['bottom', 'top']]) {
		expect(() => readAttachmentFaces({ body: 'span-1', facesM: [loop], faceKeys }, 'span')).toThrow(
			RangeError
		);
	}
});
