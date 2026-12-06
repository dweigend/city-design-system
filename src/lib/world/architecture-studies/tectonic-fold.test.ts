import { expect, test } from 'bun:test';
import { interpolation, type Vec3 } from '../../core/geometry';
import { encodeKey } from '../../core/ref';
import { readLoopCenter } from '../../domain/address-space';
import { buildRibbonBody, readPhysicalVolume } from '../../domain/module-body';
import { valleyPlate } from './tectonic-fold';
import { hollow } from './tectonic-parts';
import { runTectonic } from './tectonic-run';
import { createTectonicSite } from './tectonic-site';

const segment = '2';
const source = encodeKey(['ribbon', segment, 'roof', '2']);
const exit = encodeKey(['ribbon', segment, 'edge', '4']);
const other = encodeKey(['ribbon', '3', 'edge', '4']);

function fixture() {
	const roof = valleyPlate(4, 'world');
	const plate = buildRibbonBody(roof.params);
	const skin = plate.patches.find(({ id }) => id === source);
	if (!skin) throw new RangeError('Missing valley skin');
	const center = readLoopCenter(skin.inset);
	const aperture = skin.inset.map((point) => interpolation(center, point, 0.25));
	const cut = hollow('valley-skylight', {
		body: plate.id,
		kind: 'passage',
		cut: { mode: 'pierce', face: source, exit, rimM: aperture, marginM: 0.05 }
	});
	return { roof, plate, cut, carrier: createTectonicSite(7, 3, 1) };
}

const volume = (pieces: readonly (readonly (readonly Vec3[])[])[]) =>
	pieces.reduce((sum, faces) => sum + readPhysicalVolume(faces), 0);

test('a calibrated valley cut removes only the named constant-thickness panel material', () => {
	const { roof, plate, cut, carrier } = fixture();
	const result = runTectonic(7, carrier, { bodyOperations: [roof, cut] });
	const [body] = result.bodies;
	const before = plate.physical?.pieces ?? [];
	const after = body.physical?.pieces ?? [];
	const [voidGeometry] = body.physical?.voids ?? [];
	expect(volume(after) + readPhysicalVolume(voidGeometry.faces)).toBeCloseTo(volume(before), 5);
	expect(result.geometry.openings.map(({ host }) => host.face)).toEqual([source, exit]);
	expect(body.physical?.panels).toEqual(plate.physical?.panels);
	expect(result.gravity).toMatchObject({ balanced: true, unsupported: [] });
});

test('a roof cut cannot cross a folded plate junction to an adjacent skin', () => {
	const { roof, cut, carrier } = fixture();
	const cutter = cut.params.cut;
	if (cutter.mode !== 'pierce') throw new RangeError('Expected through cut');
	expect(() =>
		runTectonic(7, carrier, {
			bodyOperations: [roof, { ...cut, params: { ...cut.params, cut: { ...cutter, exit: other } } }]
		})
	).toThrow('skins of the same panel');
});
