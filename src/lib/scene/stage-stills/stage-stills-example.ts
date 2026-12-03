import { createStillQueue } from './queue';

/** Plays a fixed visit to three stills: both loaded scenes are captured in order, the third
 * fails to load, the reader explores the second and scrolls on until the stage is released. */
export function example() {
	const queue = createStillQueue(['ground', 'water', 'strip'], 2);
	const phases = [queue.read().phase];
	const captured: string[] = [];
	const step = (event: () => void) => {
		event();
		phases.push(queue.read().phase);
	};
	const capture = () => {
		const id = queue.read().capture;
		if (id === undefined) return;
		captured.push(id);
		queue.render(id, true);
	};
	step(() => queue.setNear(true));
	step(() => queue.setScene('ground', true));
	step(() => queue.setScene('water', true));
	step(() => queue.setScene('strip', false));
	step(capture);
	step(capture);
	step(() => queue.activate('water'));
	step(() => queue.setNear(false));
	step(() => queue.expire());
	return { phases, captured, states: queue.read().states };
}
