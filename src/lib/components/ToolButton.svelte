<script>
	/* eslint-disable svelte/no-navigation-without-resolve */
	import Button from '$lib/components/Button.svelte';

	/** @type {{ href?: string, children: import('svelte').Snippet, [key: string]: any }} */
	let { href, children, ...rest } = $props();

	const className = 'mt-2 min-h-[unset] min-w-[unset] p-1! text-xs';
</script>

{#if href}
	<a {...rest} {href} class="button {className}">{@render children()}</a>
{:else}
	<Button {...rest} class={className}>{@render children()}</Button>
{/if}
