/** Module: Edits TypeScript source and navigates to diagnostics. */
/** Mounts a browser-only TypeScript editor with controlled source and diagnostics. */
export { default as CodeEditor } from './CodeEditor.svelte';
/** One message and its optional source offsets. */
export type { Diagnostic } from './types';

import { defaults } from '../../../config/code-editor';

/** Column count shared by the preset formatter and inspector layout. */
export const { codeColumns } = defaults;
