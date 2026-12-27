<script>
	import { ScaleIcon, XIcon } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import Button from './Button.svelte';
	import Box from './Box.svelte';

	const STORAGE_KEY = 'privacy-update-january-2027';

	let hasSeenPrivacyUpdateNotice = $state(
		globalThis?.localStorage ? localStorage.getItem(STORAGE_KEY) !== null : true
	);

	const dismiss = () => {
		localStorage.setItem(STORAGE_KEY, 'true');
		hasSeenPrivacyUpdateNotice = true;
	};
</script>

{#if !hasSeenPrivacyUpdateNotice}
	<Box class="rounded-none! bg-yellow-900/20! dark:bg-yellow-300/10!">
		<div class="container mx-auto flex items-center gap-4 p-4">
			<ScaleIcon class="hidden size-8 lg:block" />
			<div class="grow">
				<a href={resolve('/privacy')}>
					<p>
						(December 2026) Privacy policy has been updated. Please take a moment to read it before
						its effective date <strong>January 31, 2027</strong>.
					</p>

					<p>
						<strong>Changes:</strong>
						<span
							>Added a section about bans. If you are banned, we store your Twitch ID with the ban,
							and keep it after you delete your account.</span
						>
					</p>
				</a>
			</div>

			<Button class="p-0!" title="Dismiss" onclick={dismiss}>
				<XIcon class="inline min-w-4 py-1" />
			</Button>
		</div>
	</Box>
{/if}
