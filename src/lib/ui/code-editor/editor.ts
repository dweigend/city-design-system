import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { syntaxHighlighting } from '@codemirror/language';
import { setDiagnostics } from '@codemirror/lint';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import type { Diagnostic } from './types';

export function openEditor(
	parent: HTMLElement,
	source: string,
	onChange: (source: string) => void
) {
	function state(doc: string) {
		return EditorState.create({
			doc,
			extensions: [
				lineNumbers(),
				EditorView.lineWrapping,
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
				view.dispatch({
					selection: { anchor: point(from), head: point(to ?? from) },
					scrollIntoView: true
				});
			}
			view.focus();
		},
		close() {
			view.destroy();
		}
	};
}
