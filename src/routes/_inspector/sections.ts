/**
 * Accordion values of the demo sidebar. Chapter sections, parameter groups and the code editor
 * share one accordion, so `group:` and `shell:` are reserved prefixes for DemoShell-owned entries:
 * a parameter group whose domain ID is `code` must not open the editor (#351). Labels and domain
 * group IDs stay unchanged.
 */

/** Accordion value of the code editor section. */
export const codeSection = 'shell:code';

/** Accordion value of the parameter group with the given domain ID. */
export function groupSection(id: string): string {
	return `group:${id}`;
}

/** Splits the open accordion values into the open sections and the code editor state. */
export function readOpenSections(values: readonly string[]): {
	sections: string[];
	codeOpen: boolean;
} {
	return {
		sections: values.filter((value) => value !== codeSection),
		codeOpen: values.includes(codeSection)
	};
}

/** Joins the open sections and the code editor state into accordion values. */
export function writeOpenSections(sections: readonly string[], codeOpen: boolean): string[] {
	return codeOpen ? [...sections, codeSection] : [...sections];
}
