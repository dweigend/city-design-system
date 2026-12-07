import { projectFocus, type View } from '$lib/scene/stage';
import type { Frame, StageMetadata } from './types';

export function readStage(frame: Frame, view: View, fallback: () => StageMetadata) {
	const { fit, points, ...props } = frame.stage ?? fallback();
	return {
		...props,
		fit: fit && points ? { ...fit, subject: projectFocus(view, fit, points) } : fit
	};
}
