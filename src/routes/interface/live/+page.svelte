<script lang="ts">
	import { onDestroy } from 'svelte';
	import { createGui } from '$lib/core/gui';
	import { defineInput, resolveInput } from '$lib/core/params';
	import StageViewer from '../../StageViewer.svelte';
	import DemoShell from '../../_inspector/DemoShell.svelte';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import { createSessionTarget, readInspectorGroups } from '../../_inspector/gui-adapter';
	import { toStage } from '../../_inspector/session';
	import { createDemoSession } from '../../_inspector/session.svelte';
	import type { Frame, Input, Preset } from '../../_inspector/types';

	const schema = defineInput({
		height: { label: 'Height', unit: 'm', min: 2, max: 16, step: 1, default: 6 }
	});

	const presets: readonly Preset[] = (
		[
			['low', 'Low block', 6],
			['tall', 'Tall block', 12]
		] as const
	).map(([id, label, height]) => ({
		id,
		label,
		input: { height },
		source: `// Change height to resize the block in meters.
const height: number = ${height};
export default { kind: 'request', input: { height } };
`
	}));

	function produce(input: Input): Frame {
		const { height } = resolveInput(schema, input);
		return {
			kind: 'frame',
			input: { height },
			drawables: [
				{
					id: 'block',
					color: '--ground-sage',
					finish: 'matte',
					shape: { kind: 'box', center: [0, 0, height / 2], size: [10, 8, height], rotation: 0 }
				}
			],
			readings: [{ id: 'volume', label: 'Volume', value: 10 * 8 * height, unit: 'm³' }]
		};
	}

	const session = createDemoSession({
		schema,
		presets,
		initialView: 'iso',
		initialFrame: produce(presets[0].input),
		produce
	});
	const gui = createGui(createSessionTarget(session, { id: 'block', label: 'Block' }));
	const groups = $derived(readInspectorGroups(gui));
	onDestroy(() => {
		gui.delete();
		session.close();
	});
</script>

<svelte:head>
	<title>Live preset · City Design System</title>
</svelte:head>

<ChapterHeader title="Live preset" />

<DemoShell {session} {groups} heroLabel="Preset block">
	{#snippet stage()}
		<StageViewer {...toStage(session.snapshot)} display="normal" label="Preset block" />
	{/snippet}
</DemoShell>
