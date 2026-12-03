import { createSupportedFrame } from '../../domain/structure';
import { frameStudy, projectFrameStudy } from './index';

/** A supported span between two roof hosts with one plug-in room. */
export function example() {
	return projectFrameStudy(createSupportedFrame(frameStudy));
}
