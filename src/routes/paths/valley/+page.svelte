<script lang="ts">
	import { resolve } from '$app/paths';
	import ChapterHeader from '../../ChapterHeader.svelte';
	import { chapterAt } from '../../chapters';
	import ValleyDemo from './ValleyDemo.svelte';

	const chapter = chapterAt('/paths');
	const title = 'City and valley paths';
</script>

<svelte:head>
	<title>{title} · City Design System</title>
</svelte:head>

<ChapterHeader
	number={chapter.number}
	{title}
	lead="Trace the route from a parcel entrance to a station, or follow the elevated rail along the valley."
/>

<ValleyDemo />

<div class="chapter-notes stack">
	<p>Pink lanes show the ground reserved for walking. Stairs connect them to station docks.</p>
	<a href={resolve('/paths/entrances')}>Trace a route between house entrances</a>
</div>
