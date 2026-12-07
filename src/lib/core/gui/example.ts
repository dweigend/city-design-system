import { createGui, createObjectTarget, type GuiSnapshot } from './index';

export function example(): GuiSnapshot {
	const target = createObjectTarget(
		{
			height: { label: 'Height', unit: 'm', min: 1, max: 3, step: 0.5, default: 1 }
		},
		{ height: 2 },
		{ id: 'example', label: 'Demo' }
	);
	const gui = createGui(target);
	const data = gui.read();
	gui.delete();
	return data;
}
