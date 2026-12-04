import { createStreamPlayback } from './index';

export function example() {
	const playback = createStreamPlayback(0.25);
	playback.play();
	playback.setAvailable(2);
	playback.advance(0.25);
	playback.setAvailable(3, true);
	playback.advance(0.25);
	return playback.read();
}
