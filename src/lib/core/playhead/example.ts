import { Playhead } from './index';

/** A twelve-second loop played for fifteen seconds, paused, scrubbed back and played on. */
export function example() {
	const playhead = Playhead.create({ durationS: 12, playing: true });
	playhead.advance(15);
	const wrapped = playhead.read();
	playhead.setPlaying(false);
	playhead.advance(5);
	playhead.setTime(1.5);
	const scrubbed = playhead.read();
	playhead.setPlaying(true);
	playhead.advance(0.5);
	return { wrapped, scrubbed, resumed: playhead.read() };
}
