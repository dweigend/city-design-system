import type { PresetId, ValleyRequest } from './descriptor';
import type { Frame } from '../_inspector/types';
import meander from './presets/meander';
import overview from './presets/overview';
import relief from './presets/relief';
import sideLake from './presets/side-lake';

type Output = { kind: 'request'; input: ValleyRequest } | Frame;

export const shippedPresets = {
	overview,
	meander,
	relief,
	'side-lake': sideLake
} satisfies Record<PresetId, (input: ValleyRequest, onGenerated?: () => void) => Output>;
