<script lang="ts">
	import type { InspectorParameter } from './types';
	let {
		label = 'Parameter reference',
		parameters
	}: { label?: string; parameters: readonly InspectorParameter[] } = $props();
</script>

<table class="inspector-parameter-table" aria-label={label}>
	<thead>
		<tr>
			{#each ['Name', 'Type', 'Default', 'Description'] as heading (heading)}
				<th scope="col">{heading}</th>
			{/each}
		</tr>
	</thead>
	<tbody>
		{#each parameters as parameter (parameter.id)}
			<tr>
				<th scope="row"><code translate="no">{parameter.id}</code></th>
				<td>
					<code translate="no">{parameter.kind}</code>
					{#if parameter.kind === 'number'}
						<div>{parameter.min}–{parameter.max} · step {parameter.step}</div>
					{:else if parameter.kind === 'choice'}
						<div class="inspector-table-options">
							{#each parameter.options as { value }, index (value)}
								<span>
									<code translate="no">{JSON.stringify(value)}</code
									>{#if index < parameter.options.length - 1},{/if}
								</span>
							{/each}
						</div>
					{/if}
				</td>
				<td>
					<code translate="no">{JSON.stringify(parameter.default)}</code
					>{#if parameter.kind === 'number' && parameter.unit}&nbsp;{parameter.unit}{/if}
				</td>
				<td>{parameter.description ?? '—'}</td>
			</tr>
		{/each}
	</tbody>
</table>
