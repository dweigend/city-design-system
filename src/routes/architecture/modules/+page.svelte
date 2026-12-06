<script lang="ts">
	import StudySandbox from './StudySandbox.svelte';
	import StudyVariants from './StudyVariants.svelte';
	import StudyViewControls from './StudyViewControls.svelte';
	import { StudyView } from './study-view.svelte';

	const view = new StudyView();
</script>

<svelte:head>
	<title>Modules · City Design System</title>
	<script id="stage-gpu-startup">
		document.currentScript.stageAdapter = navigator.gpu?.requestAdapter().catch(() => undefined);
	</script>
</svelte:head>

<StudySandbox>
	{#snippet children(sandbox)}
		<StudyVariants>
			<StudyViewControls {...sandbox} {view} />
		</StudyVariants>
	{/snippet}
</StudySandbox>
