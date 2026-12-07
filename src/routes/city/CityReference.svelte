<script lang="ts">
	import { Button } from '$lib/ui/button';
	import example from './growth-example.ts?raw';
	import { parameters } from './parameter-reference';

	let { onRun, disabled }: { onRun: () => void; disabled: boolean } = $props();
</script>

<section class="chapter-notes stack" aria-labelledby="city-parameters">
	<h2 id="city-parameters">City parameters</h2>
	<table class="city-parameters small">
		<thead>
			<tr
				><th scope="col">Parameter</th><th scope="col">Default and range</th><th scope="col"
					>Effect</th
				></tr
			>
		</thead>
		<tbody>
			{#each parameters as row (row.name)}
				<tr>
					<th scope="row">{row.label}<br /><code>{row.name}</code></th>
					<td><strong>{row.default}</strong><br />{row.values}</td>
					<td>{row.description}</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<h2>Grow a city from library inputs</h2>
	<p>
		Resolve the site controls, build the valley and found the first holdings. Advance by one budget
		interval, then replay each committed event. Run <code
			>bun src/routes/city/growth-example.ts</code
		>
		from the repository root to print the first expansion, or play the full run on the canvas above.
	</p>
	<p>
		Growth shows terrain, water, settled buildings, lanes, crossings and rail on the same canvas.
		Seed, city size, plan grid, meander, relief and runoff shape the run. The remaining controls
		apply to the four city studies.
	</p>
	<div><Button label="Run growth example" {disabled} onclick={onRun} /></div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (The scrollable code region needs keyboard access.) -->
	<div class="city-example" role="region" tabindex="0" aria-label="City growth TypeScript example">
		<pre><code>{example}</code></pre>
	</div>
</section>
