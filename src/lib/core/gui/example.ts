import { createGui, createObjectTarget, type GuiSnapshot } from './index';

export function example(): GuiSnapshot {
	const height = { label: 'Height', unit: 'm', min: 1, max: 3, step: 0.5, default: 1 };
	const target = createObjectTarget({ height }, { height: 2 }, { id: 'example', label: 'Demo' });
	const gui = createGui(target);
	const data = gui.read();
	gui.delete();
	return data;
}
