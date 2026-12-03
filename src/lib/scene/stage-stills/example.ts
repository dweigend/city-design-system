import { createStageStills, type StillScene } from './index';

const scene: StillScene = {
	drawables: [],
	view: 'iso',
	display: 'normal',
	label: 'Empty fixture scene'
};

/** Plays a fixed visit to three stills without a page: two scenes load and the third fails, the
 * reader explores the second still and returns to its image. */
export function example() {
	const stills = createStageStills(['ground', 'water', 'strip']);
	const read = () => ({ phase: stills.phase, live: stills.live, states: stills.states });
	const idle = read();
	stills.setNear(true);
	stills.setScene('ground', scene);
	stills.setScene('water', scene);
	stills.setScene('strip', new Error('No valley'));
	const warming = read();
	stills.activate('water');
	const live = read();
	stills.release();
	return { idle, warming, live, released: read() };
}
