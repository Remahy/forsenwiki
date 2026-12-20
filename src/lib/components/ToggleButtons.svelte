<script>
	import Button from './Button.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {Array<{ value: string, label: string }>} options
	 * @property {string} value
	 * @property {string} label
	 * @property {string} [buttonClass]
	 */

	/** @type {Props} */
	let { options, value = $bindable(), label, buttonClass = '' } = $props();
</script>

<div class="flex" role="group" aria-label={label}>
	{#each options as option, index (option.value)}
		<Button
			aria-pressed={value === option.value}
			on:click={() => (value = option.value)}
			class="{buttonClass} {index ? 'rounded-l-none!' : ''} {index < options.length - 1
				? 'rounded-r-none!'
				: ''} {value === option.value ? '' : 'opacity-50'}"
		>
			{option.label}
		</Button>
	{/each}
</div>
