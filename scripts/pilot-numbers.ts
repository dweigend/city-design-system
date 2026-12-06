import { readFileSync } from 'node:fs';
import ts from 'typescript';

const structural = new Set([0, 1, -1, 2]);

function isConfig(node: ts.Node) {
	return (
		ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && /config$/i.test(node.name.text)
	);
}

function literalValue(node: ts.NumericLiteral) {
	const prefix = node.parent;
	const negative =
		ts.isPrefixUnaryExpression(prefix) && prefix.operator === ts.SyntaxKind.MinusToken;
	return Number(node.text) * (negative ? -1 : 1);
}

/** Counts authored free numbers for L8. Pass the count into the acceptance input. */
export function readPilotNumberCount(source: string) {
	const root = ts.createSourceFile('recipe.ts', source, ts.ScriptTarget.Latest, true);
	let count = 0;
	const visit = (node: ts.Node) => {
		const trivia = source.slice(node.getFullStart(), node.getStart(root));
		if (isConfig(node) || /\/\*\s*Exact arithmetic:/.test(trivia)) return;
		if (ts.isForStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node)) {
			visit(node.statement);
			return;
		}
		if (ts.isNumericLiteral(node) && !structural.has(literalValue(node))) count++;
		ts.forEachChild(node, visit);
	};
	visit(root);
	return count;
}

if (import.meta.main) {
	const paths = process.argv.slice(2);
	if (!paths.length) throw new RangeError('Provide at least one TypeScript recipe path');
	for (const path of paths)
		console.log(
			JSON.stringify({ path, freeNumbers: readPilotNumberCount(readFileSync(path, 'utf8')) })
		);
}
