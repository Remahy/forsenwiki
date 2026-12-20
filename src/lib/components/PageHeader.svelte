<script>
	import SuggestionBox from '$lib/components/SuggestionBox.svelte';
	import RandomButton from '$lib/components/RandomButton.svelte';

	/** @type {{ children?: import('svelte').Snippet }} */
	let { children } = $props();
</script>

<SuggestionBox>
	<header>
		<div class="flex w-full gap-2">
			<div class="flex grow items-center overflow-hidden">
				<p class="m-0 text-center leading-10">
					forsen.wiki is currently <span class="font-bold">work in progress</span>.
				</p>
			</div>

			<div class="flex shrink-0 items-start gap-2">
				<RandomButton />
				{@render children?.()}
			</div>
		</div>
	</header>
</SuggestionBox>
