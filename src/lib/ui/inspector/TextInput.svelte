<script lang="ts">
	interface Props {
		label: string;
		name: string;
		value: string;
		onInput: (value: string) => void;
	}

	const { label, name, value, onInput }: Props = $props();
</script>

<label class="control-text-field">
	<span class="label">{label}</span>
	<input
		class="control-text-input"
		type="text"
		{name}
		{value}
		oninput={(event) => onInput(event.currentTarget.value)}
		autocomplete="off"
		autocapitalize="off"
		spellcheck={false}
	/>
</label>
