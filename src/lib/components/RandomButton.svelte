<script>
	import { page } from '$app/stores';
	import { Dice4Icon } from '@lucide/svelte';

	import LinkButton from '$lib/components/LinkButton.svelte';
	import Spinner from '$lib/components/Spinner.svelte';

	let randomIsSpinning = $derived(false);

	const hasRandomParameter = $page.url.searchParams.has('random');
</script>

{#if hasRandomParameter}
	<LinkButton
		href="/random"
		reload
		class="flex items-center gap-2 text-sm whitespace-nowrap {randomIsSpinning
			? 'pointer-events-none opacity-50'
			: ''}"
		onclick={() => (randomIsSpinning = true)}
	>
		<Dice4Icon size="16" /><span class="hidden md:inline">Random</span>
		{#if randomIsSpinning}
			<Spinner size={16} />
		{/if}
	</LinkButton>
{/if}
