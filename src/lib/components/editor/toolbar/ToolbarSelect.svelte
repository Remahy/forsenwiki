<script>
	import Select from '$lib/components/Select.svelte';

	/**
	 * @typedef {Object} Props
	 * @property {import('svelte').Component<any>} icon
	 * @property {string} title
	 * @property {any} value
	 * @property {HTMLSelectElement | null} [ref]
	 * @property {boolean} [isCompact]
	 * @property {(event: Event) => void} onchange
	 * @property {(event: Event) => void} [onclick]
	 * @property {import('svelte').Snippet} children
	 */

	/** @type {Props} */
	let {
		icon: Icon,
		title,
		value = $bindable(),
		ref = $bindable(null),
		isCompact = false,
		onchange,
		onclick = () => {},
		children,
	} = $props();
</script>

{#if isCompact}
	<!-- The native select sits invisibly over the icon, so tapping it opens the system picker. -->
	<div
		class="button relative flex size-8 shrink-0 items-center justify-center p-0! has-focus-visible:outline-2"
		{title}
	>
		<Icon size="16" />

		<Select
			{title}
			bind:ref
			bind:value
			on:change={onchange}
			on:click={onclick}
			class="absolute inset-0 cursor-pointer opacity-0"
		>
			{@render children()}
		</Select>
	</div>
{:else}
	<div class="flex items-center gap-2 pl-2">
		<Icon />

		<Select
			{title}
			bind:ref
			bind:value
			on:change={onchange}
			on:click={onclick}
			class="-ml-10! px-10!"
		>
			{@render children()}
		</Select>
	</div>
{/if}
