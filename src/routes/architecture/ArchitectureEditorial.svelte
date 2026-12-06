<script lang="ts">
	import {
		generativeMethods,
		historicalCardProvenance,
		historicalCards,
		illustrationNote,
		operationSheetNote,
		principleBands
	} from './editorial';
</script>

<section class="stack" aria-labelledby="architectural-principles">
	<h2 id="architectural-principles">Architectural principles</h2>
	<table class="small" aria-labelledby="architectural-principles">
		<thead>
			<tr>
				<th scope="col">Theme</th>
				<th scope="col">Rule and status</th>
			</tr>
		</thead>
		<tbody>
			{#each principleBands as band (band.id)}
				<tr>
					<th scope="row">
						<span class="data">{band.id}</span>
						{band.title}
					</th>
					<td>
						<p class="data" translate="no">{band.principles.join(' · ')}</p>
						<p>{band.rule}</p>
						<p><strong>{band.status}</strong> · {band.evidence}</p>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<section class="stack" aria-labelledby="grammar-bible">
	<h2 id="grammar-bible">Grammar Bible</h2>
	<section class="stack" aria-labelledby="generative-methods">
		<h3 id="generative-methods">Generative methods</h3>
		<p class="small">
			Primary library pillars are B for combinatorial assembly, C for structural mechanics and
			networks, and E for surface grammar and projection.
		</p>
		<table class="small" aria-labelledby="generative-methods">
			<thead>
				<tr>
					<th scope="col">Method</th>
					<th scope="col">Operation and tracking</th>
				</tr>
			</thead>
			<tbody>
				{#each generativeMethods as method (method.title)}
					<tr>
						<th scope="row">{method.title}</th>
						<td>
							<p><span class="data">{method.pillar}</span> · {method.operation}</p>
							<p class="data" translate="no">{method.tracking}</p>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>
	<section class="stack" aria-labelledby="historical-principle-cards">
		<h3 id="historical-principle-cards">Historical principle cards</h3>
		<p class="small">{historicalCardProvenance}</p>
		<div class="panel small">
			<p>{operationSheetNote}</p>
			<p>{illustrationNote}</p>
		</div>
		<table class="small" aria-labelledby="historical-principle-cards">
			<thead>
				<tr>
					<th scope="col">Card</th>
					<th scope="col">Caption and revised reading</th>
				</tr>
			</thead>
			<tbody>
				{#each historicalCards as card (card.id)}
					<tr>
						<th scope="row">
							<span class="data">{card.id}</span>
							{card.title}
						</th>
						<td>
							<p class="data" translate="no">{card.caption}</p>
							<p>{card.operation}</p>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>
</section>
