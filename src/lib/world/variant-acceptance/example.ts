import { boxFaces, solidBox, specimen, windowOn } from './box.evidence';
import { readVariantAcceptance } from './index';

export function cleanSpecimen(widthM = 6) {
	const envelope = [0, widthM, 0, 4, 0, 4] as const;
	const opening = windowOn('front-window', 'house', '-y', [2, 4, 0, 0, 1, 3]);
	const pieces = [
		solidBox('house', [0, 2, 0, 4, 0, 4]),
		solidBox('house', [4, widthM, 0, 4, 0, 4]),
		solidBox('house', [2, 4, 0, 4, 0, 1]),
		solidBox('house', [2, 4, 0, 4, 3, 4])
	];
	const faces = boxFaces('house', envelope).map((face) =>
		face.id.face === '-y' || face.id.face === '+y'
			? {
					...face,
					holesM: [windowOn('window', 'house', face.id.face, [2, 4, 0, 4, 1, 3]).rimM.toReversed()]
				}
			: face
	);
	return specimen(faces, pieces, [opening], 'clean-example/1');
}

export function variantAcceptanceExample() {
	return readVariantAcceptance({
		generate: (seed, { widthM }) => cleanSpecimen(widthM + seed),
		seeds: [0, 1],
		paramChanges: [{ label: 'Windowed house', params: { widthM: 6 } }]
	});
}

if (import.meta.main) console.log(JSON.stringify(variantAcceptanceExample()));
