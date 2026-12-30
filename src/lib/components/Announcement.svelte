<script>
	import { ScaleIcon, XIcon } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { KAPPA_NAME } from '$lib/environment/wiki';
	import Button from './Button.svelte';
	import Box from './Box.svelte';

	const STORAGE_KEY = 'privacy-and-terms-update-january-2027';

	let hasSeenNotice = $state(
		globalThis?.localStorage ? localStorage.getItem(STORAGE_KEY) !== null : true
	);

	const dismiss = () => {
		localStorage.setItem(STORAGE_KEY, 'true');
		hasSeenNotice = true;
	};
</script>

{#if !hasSeenNotice}
	<Box class="rounded-none! bg-yellow-900/20! dark:bg-yellow-300/10!">
		<div class="container mx-auto flex items-center gap-4 p-4">
			<ScaleIcon class="hidden size-8 lg:block" />
			<div class="grow">
				<p>
					The <a class="underline" href={resolve('/privacy')}>Privacy Policy</a> and
					<a class="underline" href={resolve('/terms')}>Terms & Conditions</a> change on
					<strong>January 31, 2027</strong>.
				</p>
				{#if KAPPA_NAME}
					<p>Logins will move to {KAPPA_NAME}, still with your Twitch account.</p>
				{/if}
			</div>

			<Button class="p-0!" title="Dismiss" onclick={dismiss}>
				<XIcon class="inline min-w-4 py-1" />
			</Button>
		</div>
	</Box>
{/if}
