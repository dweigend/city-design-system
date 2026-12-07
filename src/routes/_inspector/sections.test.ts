import { expect, test } from 'bun:test';
import { codeSection, groupSection, readOpenSections, writeOpenSections } from './gui-adapter';

// #351: a parameter group with the domain ID `code` shared the editor's accordion value, so
// opening the group opened the code editor and closing it closed the editor.
test('opening a parameter group named code leaves the code editor closed', () => {
	const opened = readOpenSections([groupSection('code')]);
	expect(opened.codeOpen).toBe(false);
	expect(opened.sections).toEqual([groupSection('code')]);
});

test('closing a parameter group named code keeps an open code editor open', () => {
	const open = writeOpenSections([groupSection('code')], true);
	const closed = readOpenSections(open.filter((value) => value !== groupSection('code')));
	expect(closed).toEqual({ sections: [], codeOpen: true });
});

test('the code section round-trips beside chapter sections and groups', () => {
	const sections = ['display', groupSection('terrain')];
	expect(readOpenSections(writeOpenSections(sections, true))).toEqual({ sections, codeOpen: true });
	expect(readOpenSections(writeOpenSections(sections, false))).toEqual({
		sections,
		codeOpen: false
	});
	expect(codeSection).not.toBe(groupSection('code'));
});
