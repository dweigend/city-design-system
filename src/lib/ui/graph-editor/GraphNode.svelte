<script lang="ts">
	import { Handle, Position } from '@xyflow/svelte';
	import { Icon } from '../icon';
	import type { GraphEditorNodeView } from './types';

	let { data }: { data: { node: GraphEditorNodeView } } = $props();
	const node = $derived(data.node);
	const issues = $derived(new Set(node.portIssues));

	function shown(parameter: NonNullable<GraphEditorNodeView['parameters']>[number]) {
		if (parameter.kind === 'boolean') return parameter.value ? 'on' : 'off';
		if (parameter.kind === 'number')
			return parameter.unit ? `${parameter.value} ${parameter.unit}` : String(parameter.value);
		return (
			parameter.options.find(({ value }) => value === parameter.value)?.label ?? parameter.value
		);
	}

	function portName(name: string, kind?: string, optional?: boolean) {
		return [name, kind && `(${kind})`, optional && 'optional'].filter(Boolean).join(' ');
	}
</script>

<div
	class="graph-node"
	data-role={node.role ?? 'operation'}
	data-status={node.status}
	data-idle={node.idle || undefined}
	role="group"
	aria-label={`${node.label}, ${node.op}`}
	title={node.description}
>
	<header class="graph-node-header">
		<span class="graph-node-title">{node.label}</span>
		{#if node.op !== node.label}<span class="graph-node-op">{node.op}</span>{/if}
		{#if node.status === 'error'}
			<span class="graph-node-badge" role="img" aria-label="Has diagnostics">
				<Icon name="circle-alert" />
			</span>
		{/if}
	</header>
	{#if node.inputs.length}
		<ul class="graph-node-ports" aria-label="Inputs">
			{#each node.inputs as port (port.name)}
				<li
					class="graph-node-port"
					data-issue={issues.has(port.name) || undefined}
					data-optional={port.optional || undefined}
					title={portName(port.name, port.kind, port.optional)}
				>
					<Handle
						type="target"
						position={Position.Left}
						id={port.name}
						class="graph-node-handle"
						aria-label={`Input ${portName(port.name, port.kind, port.optional)}`}
					/>
					<span>{port.name}</span>
				</li>
			{/each}
		</ul>
	{/if}
	{#if node.outputs.length}
		<ul class="graph-node-ports" data-side="out" aria-label="Outputs">
			{#each node.outputs as port (port.name)}
				<li
					class="graph-node-port"
					data-issue={issues.has(port.name) || undefined}
					data-optional={port.optional || undefined}
					title={portName(port.name, port.kind, port.optional)}
				>
					<span>{port.name}</span>
					<Handle
						type="source"
						position={Position.Right}
						id={port.name}
						class="graph-node-handle"
						aria-label={`Output ${portName(port.name, port.kind, port.optional)}`}
					/>
				</li>
			{/each}
		</ul>
	{/if}
	{#if node.parameters?.length}
		<dl class="graph-node-parameters">
			{#each node.parameters as parameter (parameter.id)}
				<div>
					<dt>{parameter.label}</dt>
					<dd>{shown(parameter)}</dd>
				</div>
			{/each}
		</dl>
	{/if}
	{#if node.idle}
		<p class="graph-node-idle">Feeds no result</p>
	{/if}
	{#each node.messages as message, index (index)}
		<p class="graph-node-message">{message}</p>
	{/each}
</div>
