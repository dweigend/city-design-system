import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import ts from 'typescript';
import {
	bounds,
	crossProduct,
	dotProduct,
	readLoopAreaVector,
	size,
	type Vec3
} from '../src/lib/core/geometry';
import type { readVariantAcceptance } from '../src/lib/world/variant-acceptance';
import { sheet } from './config/variant-contact-sheet';

type Run = ReturnType<typeof readVariantAcceptance>;
type Panel = Run['contactSheet'][number];

/** Counts free numeric literals in generator TypeScript, excluding config declarations and loop scaffolding. */
export function countFreeNumbers(source: string) {
	const code = ts.createSourceFile('generator.ts', source, ts.ScriptTarget.Latest, true);
	let count = 0;
	function visit(node: ts.Node) {
		if (
			ts.isVariableDeclaration(node) &&
			ts.isIdentifier(node.name) &&
			/config$/i.test(node.name.text)
		)
			return;
		if (ts.isForStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node)) {
			visit(node.statement);
			return;
		}
		if (ts.isNumericLiteral(node)) {
			const unary =
				ts.isPrefixUnaryExpression(node.parent) &&
				node.parent.operator === ts.SyntaxKind.MinusToken;
			const value = Number(node.text) * (unary ? -1 : 1);
			// Arithmetic identities and the common pair count are outside this source metric.
			if (![0, 1, -1, 2].includes(value)) count++;
		}
		ts.forEachChild(node, visit);
	}
	visit(code);
	return count;
}

const escape = (label: string) =>
	label.replace(
		/[&<>"']/g,
		(value) =>
			({
				'&': '&amp;',
				'<': '&lt;',
				'>': '&gt;',
				'"': '&quot;',
				"'": '&apos;'
			})[value] ?? value
	);

const {
	contactSheetColumns: columns,
	contactSheetPanelWidthPx: panelWidthPx,
	contactSheetPanelHeightPx: panelHeightPx,
	contactSheetPaddingPx: paddingPx,
	contactSheetHeaderHeightPx: headerHeightPx,
	contactSheetLineHeightPx: lineHeightPx
} = sheet;
const view: Vec3 = [
	Math.cos(sheet.contactSheetYawRad) * Math.cos(sheet.contactSheetElevationRad),
	Math.sin(sheet.contactSheetYawRad) * Math.cos(sheet.contactSheetElevationRad),
	Math.sin(sheet.contactSheetElevationRad)
];
const right: Vec3 = [-Math.sin(sheet.contactSheetYawRad), Math.cos(sheet.contactSheetYawRad), 0];
const up = crossProduct(view, right);
const project = (point: Vec3): Vec3 => [
	dotProduct(point, right),
	dotProduct(point, up),
	dotProduct(point, view)
];
const tones = ['#d3d9df', '#c4ccd5', '#b6c1cc', '#9eaebb'];

function panelExtent({ faces, openings }: Panel) {
	return bounds(
		[...faces.flatMap(({ outerM }) => outerM), ...openings.flatMap(({ rimM }) => rimM)].map(project)
	);
}

function panelDrawing(panel: Panel, scale: number) {
	const extent = panelExtent(panel);
	if (!extent) return '';
	const [width, height] = size(extent);
	const [left, top] = [extent.min[0], extent.max[1]];
	function path(ring: readonly Vec3[]) {
		const points = ring.map((point) => {
			const [u, v] = project(point);
			const x = (panelWidthPx - width * scale) / 2 + (u - left) * scale;
			const y =
				headerHeightPx + (panelHeightPx - headerHeightPx - height * scale) / 2 + (top - v) * scale;
			return `${x.toFixed(2)},${y.toFixed(2)}`;
		});
		return `M${points.join('L')}Z`;
	}
	const stacks = panel.faces
		.filter(({ outerM }) => dotProduct(readLoopAreaVector(outerM), view) > 0)
		.map((face) => ({
			face,
			depth:
				face.outerM.reduce((total, point) => total + dotProduct(point, view), 0) /
				face.outerM.length
		}))
		.sort((a, b) => a.depth - b.depth);
	const bodies = [...new Set(panel.faces.map(({ parent }) => parent))];
	return stacks
		.map(({ face }) => {
			const openings = panel.openings.filter(
				({ host }) =>
					(host.body === face.id.body && host.face === face.id.face) ||
					(host.body === face.source.body && host.face === face.source.face)
			);
			return (
				`<path d="${[face.outerM, ...face.holesM].map(path).join('')}" fill="${tones[bodies.indexOf(face.parent) % tones.length]}" fill-rule="evenodd" stroke="#667788"/>` +
				openings
					.map(({ rimM }) => `<path d="${path(rimM)}" fill="#43556a" stroke="#334457"/>`)
					.join('')
			);
		})
		.join('');
}

/** Draws an SVG contact sheet with one common orthographic scale for every variant. */
export function renderVariantContactSheet(panels: Run['contactSheet']) {
	const extents = panels.flatMap((panel) => {
		const extent = panelExtent(panel);
		return extent ? [size(extent)] : [];
	});
	const maxWidth = Math.max(1, ...extents.map(([width]) => width));
	const maxHeight = Math.max(1, ...extents.map(([, height]) => height));
	const scale = Math.min(
		(panelWidthPx - paddingPx * 2) / maxWidth,
		(panelHeightPx - headerHeightPx - paddingPx * 2) / maxHeight
	);
	const width = Math.max(1, Math.min(columns, panels.length)) * panelWidthPx;
	const height = Math.max(1, Math.ceil(panels.length / columns)) * panelHeightPx;
	const content = panels
		.map((panel, index) => {
			const x = (index % columns) * panelWidthPx;
			const y = Math.floor(index / columns) * panelHeightPx;
			const status = panel.coherent ? 'Coherent' : `Failed · ${panel.rules.join(', ')}`;
			return `<svg x="${x}" y="${y}" width="${panelWidthPx}" height="${panelHeightPx}">
<title>${escape(`${panel.label}, seed ${panel.seed}. ${status}`)}</title>
<rect width="${panelWidthPx}" height="${panelHeightPx}" fill="#f3f5f7" stroke="#c4ccd5"/>
<text x="${paddingPx}" y="${paddingPx + lineHeightPx}" fill="#192d43" font-weight="bold">${escape(panel.label)} · Seed ${panel.seed}</text>
<text x="${paddingPx}" y="${paddingPx + 2 * lineHeightPx}" fill="${panel.coherent ? '#21634a' : '#9a351f'}">${panel.coherent ? 'Coherent' : `Failed · ${panel.rules.length} ${panel.rules.length === 1 ? 'rule' : 'rules'}`}</text>
${panelDrawing(panel, scale)}
</svg>`;
		})
		.join('\n');
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif" font-size="${lineHeightPx}" role="img">
<title>Variant acceptance contact sheet</title>
${content || '<text x="16" y="32">No variants</text>'}
</svg>\n`;
}

if (import.meta.main) {
	const [input, outputDir] = process.argv.slice(2);
	if (!input || !outputDir)
		throw new Error('Usage: bun scripts/variant-acceptance.ts <run.json> <output-dir>');
	const { report, contactSheet } = JSON.parse(await readFile(input, 'utf8')) as Run;
	await mkdir(outputDir, { recursive: true });
	await Promise.all([
		writeFile(join(outputDir, 'report.json'), JSON.stringify(report, null, 2) + '\n'),
		writeFile(join(outputDir, 'contact-sheet.svg'), renderVariantContactSheet(contactSheet))
	]);
}
