import { getContext, setContext } from 'svelte';

const key = Symbol('camera-reset');

/** The camera reset of the stage inside a demo shell, offered in its sidebar. */
export class CameraReset {
	reset = $state.raw<(() => void) | undefined>();
}

/** Lets a StageViewer below this component hand its camera reset to the host. */
export function provideCameraReset(): CameraReset {
	return setContext(key, new CameraReset());
}

/** The host's camera reset slot, or undefined outside a demo shell. */
export function readCameraReset(): CameraReset | undefined {
	return getContext<CameraReset | undefined>(key);
}
