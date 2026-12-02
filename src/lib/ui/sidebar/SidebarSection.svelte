<script lang="ts">
	import { defaults } from '../../../config/sidebar';
	import { Accordion as Primitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { Icon } from '../icon';

	interface Props {
		/** Stable section ID, unique within its sidebar. */
		value: string;
		/** Section heading in words, such as "View". */
		label: string;
		disabled?: boolean;
		/** Section content. It stays mounted and hidden while the section is closed. */
		children: Snippet;
	}

	let { value, label, disabled = false, children }: Props = $props();
</script>

<Primitive.Item {value} {disabled} class="sidebar-section">
	<Primitive.Header class="control-accordion-heading" level={defaults.sectionHeadingLevel}>
		<Primitive.Trigger class="control control-accordion-trigger">
			{label}
			<Icon name="chevron-down" />
		</Primitive.Trigger>
	</Primitive.Header>
	<Primitive.Content class="control-accordion-panel">
		{@render children()}
	</Primitive.Content>
</Primitive.Item>
