import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { foldGutter, foldService, syntaxHighlighting, unfoldEffect } from '@codemirror/language';
import { setDiagnostics } from '@codemirror/lint';
import { EditorState, Transaction, type Range } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	keymap,
	lineNumbers,
	MatchDecorator,
	ViewPlugin,
	type ViewUpdate
} from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import { defaults } from '../../../config/code-editor';
import { readSections } from './sections';
import type { Diagnostic } from './types';

const tokens = new MatchDecorator({
	regexp: /(['"])[^\s'"\\]+\1/g,
	decoration: Decoration.mark({ class: 'code-editor-token' })
});

function visibleIndents(view: EditorView) {
	const lines: Range<Decoration>[] = [];
	for (const { from, to } of view.visibleRanges) {
		let position = from;
		while (position <= to) {
			const line = view.state.doc.lineAt(position);
			const indentation = /^\s*/.exec(line.text)?.[0] ?? '';
			const columns = indentation.replaceAll('\t', ' '.repeat(defaults.codeTabSize)).length;
			lines.push(
				Decoration.line({
					class: 'code-editor-line',
					attributes: {
						'data-code-indent': String(
							Math.min(columns, defaults.codeMaxIndentColumns) + defaults.codeContinuationColumns
						)
					}
				}).range(line.from)
			);
			position = line.to + 1;
		}
	}
	return lines;
}

const presetLayout = ViewPlugin.fromClass(
	class {
		decorations;
		constructor(view: EditorView) {
			this.decorations = tokens.createDeco(view).update({ add: visibleIndents(view), sort: true });
		}
		update({ view, docChanged, viewportChanged }: ViewUpdate) {
			if (docChanged || viewportChanged)
				this.decorations = tokens.createDeco(view).update({
					add: visibleIndents(view),
					sort: true
				});
		}
	},
	{ decorations: (plugin) => plugin.decorations }
);

function sectionFold(state: EditorState, from: number, to: number) {
	if (!readSections(state.sliceDoc(from, to)).length) return null;
	const next = readSections(state.sliceDoc(to))[0];
	const end = next ? to + next.from : state.doc.length;
	return end > to + 1 ? { from: to, to: end - 1 } : null;
}

export function openEditor(
	parent: HTMLElement,
	source: string,
	onChange: (source: string) => void,
	modulePreset = false
) {
	function state(doc: string) {
		return EditorState.create({
			doc,
			extensions: [
				lineNumbers(),
				EditorView.lineWrapping,
				...(modulePreset
					? [
							EditorState.tabSize.of(defaults.codeTabSize),
							presetLayout,
							foldService.of(sectionFold),
							foldGutter()
						]
					: []),
				history(),
				keymap.of([...defaultKeymap, ...historyKeymap]),
				javascript({ typescript: true }),
				syntaxHighlighting(classHighlighter),
				EditorView.contentAttributes.of({ 'aria-label': 'TypeScript source', spellcheck: 'false' }),
				EditorView.updateListener.of((update) => {
					if (
						update.docChanged &&
						update.transactions.some((transaction) => transaction.annotation(Transaction.userEvent))
					)
						onChange(update.state.doc.toString());
				})
			]
		});
	}

	const view = new EditorView({ parent, state: state(source) });
	const point = (at: number) => Math.min(view.state.doc.length, Math.max(0, at));

	return {
		setSource(next: string) {
			if (!view.state.doc.eq(view.state.toText(next))) view.setState(state(next));
		},
		setDiagnostics(diagnostics: readonly Diagnostic[]) {
			view.dispatch(
				setDiagnostics(
					view.state,
					diagnostics.flatMap(({ from, to, message }) =>
						from === undefined
							? []
							: [
									{
										from: point(from),
										to: Math.max(
											point(from),
											point(
												to ??
													from +
														/* Exact arithmetic: underline one code unit at a point diagnostic. */ 1
											)
										),
										message,
										severity: 'error' as const
									}
								]
					)
				)
			);
		},
		jump({ from, to }: Diagnostic) {
			if (from !== undefined) {
				const anchor = point(from);
				const range = modulePreset
					? sectionFold(view.state, anchor, view.state.doc.lineAt(anchor).to)
					: null;
				view.dispatch({
					selection: { anchor, head: point(to ?? from) },
					effects: range
						? [unfoldEffect.of(range), EditorView.scrollIntoView(anchor, { y: 'start' })]
						: [],
					scrollIntoView: !range
				});
			}
			view.focus();
		},
		close() {
			view.destroy();
		}
	};
}
