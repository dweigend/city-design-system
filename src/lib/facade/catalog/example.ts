import { createScene } from './index';

/** Creates and reads a fixed-seed scene with one courtyard house and a user cut. */
export function example() {
	const scene = createScene({ seed: 7 });
	const house = scene.addHouse({ typology: 'courtyard', style: 'memphis' });
	const part = house.add('cut', { type: 'loggia', on: 'wing-1', story: 2 });
	return { scene: scene.toJSON(), result: house.read(), part: part.read() };
}
