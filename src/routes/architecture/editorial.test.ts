import { expect, test } from 'bun:test';
import * as editorial from './editorial';

test('keeps private board links and local paths out of the editorial text', async () => {
	const components = await Promise.all([
		Bun.file(new URL('./ArchitectureEditorial.svelte', import.meta.url)).text(),
		Bun.file(new URL('./SandboxSupplement.svelte', import.meta.url)).text()
	]);
	const copy = [JSON.stringify(editorial), ...components].join('\n');

	expect(copy).not.toMatch(/\/(?:home|Users|mnt|tmp)\/|file:\/\/|[a-z]:\\+Users\\+/i);
	expect(copy).not.toMatch(/(?:https?:\/\/[^\s"']*\/(?:boards|lab)\/|\.ts\.net\b|\blocalhost\b)/i);
});
