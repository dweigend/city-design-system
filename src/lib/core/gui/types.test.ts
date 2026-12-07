import { defineInput, type InputSchema } from '../params';
import { height, material, show } from './fixtures.test';
import { createGui, createObjectTarget, type GuiContainer, type GuiSelection } from './index';

// Compiled by tsconfig.bun.json. These calls only assert the public TypeScript surface.
export function checkTypes() {
	const target = createObjectTarget(defineInput({ height, show, material }), undefined, {
		actions: { reroll: () => {} }
	});
	const gui = createGui(target, { height: 'ignored' });
	createGui(target, { omit: ['height'] });
	gui.add(target, { omit: ['show'] });
	// @ts-expect-error Literal schemas only accept known omitted keys.
	createGui(target, { omit: ['typo'] });
	// @ts-expect-error The same omit contract applies to gui.add.
	gui.add(target, { omit: ['typo'] });
	const folder = gui.addFolder('Building');
	folder.add(target, 'height').onChange((value: number) => value);
	gui.add(target, 'show').onFinishChange((value: boolean) => value);
	folder.add(target, 'material').name('Finish').options(['clay']);
	folder.addAction(target, 'reroll').hide().show();
	// @ts-expect-error Literal schemas only accept known keys.
	gui.add(target, 'missing');
	// @ts-expect-error Lookup also checks literal keys.
	gui.controller(target, 'missing');
	// @ts-expect-error Numeric controls have no options method.
	folder.add(target, 'height').options([]);
	// @ts-expect-error Boolean controls have no options method.
	gui.add(target, 'show').options([]);
	// @ts-expect-error Action keys come from the target.
	folder.addAction(target, 'missing');
	// @ts-expect-error The GUI has the same action key contract.
	gui.addAction(target, 'missing');
	// @ts-expect-error Choice subsets contain only schema values.
	gui.controller(target, 'material')?.options(['metal']);
}

export function checkDynamicTypes(schema: InputSchema) {
	const target = createObjectTarget(schema);
	const gui = createGui(target, { omit: ['runtimeKey'] });
	gui.add(target, { omit: ['otherRuntimeKey'] });
	gui.controller(target, 'runtimeKey')?.options(['wood', 1]);
	// @ts-expect-error Dynamic schema keys still have to be strings.
	const invalid: Extract<GuiSelection, { readonly omit: readonly string[] }> = { omit: [1] };
	void invalid;
	const container: GuiContainer = {
		id: 'scene',
		label: 'Scene',
		children: () => [{ gui: target, implicit: true }],
		subscribe: () => () => {}
	};
	createGui(container).add(target, 'runtimeKey');
	// @ts-expect-error Container creation takes no selection.
	createGui(container, { omit: ['runtimeKey'] });
	// @ts-expect-error A child needs a GUI target.
	createGui({ ...container, children: () => [target] });
}
