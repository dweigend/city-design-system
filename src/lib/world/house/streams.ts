import { Random } from '../../core/random';
import type { HouseDocument, HouseId, PartId } from './contract';

export function readHouseSeed(id: HouseId, sceneSeed?: number): number {
	return Random.create({ seed: sceneSeed }).derive(`house/${id}`).seed;
}

function createHouseStream({ seed }: HouseDocument): Random {
	return Random.create({ seed });
}

/** The typology receives this stream and derives each body and purpose from it. */
export function createTypologyStream(document: HouseDocument): Random {
	return createHouseStream(document).derive(`typology/${document.typology}/${document.variation}`);
}

/** Dress derives body, face, story and purpose keys from this stream. */
export function createDressStream(document: HouseDocument): Random {
	return createHouseStream(document).derive(`dress/${document.style}/${document.variation}`);
}

/** A user part derives its purposes from this stream, optionally scoped to a body. */
export function createPartStream(document: HouseDocument, partId: PartId): Random {
	return createHouseStream(document).derive(`part/${partId}`);
}
