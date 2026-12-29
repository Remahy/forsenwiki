<script>
	import { ScaleIcon, XIcon } from '@lucide/svelte';
	import { resolve } from '$app/paths';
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
					(December 2026) The <a class="underline" href={resolve('/privacy')}>Privacy Policy</a> and
					<a class="underline" href={resolve('/terms')}>Terms & Conditions</a> have been updated.
					Please take a moment to read them before their effective date
					<strong>January 31, 2027</strong>.
				</p>

				<p>
					<strong>Privacy:</strong>
					Logins go through KappaWiki, still with your Twitch account. It stores your account and shares
					it with the wikis you log in to. If you are banned, we store your Twitch ID with the ban, and
					keep it after you delete your account.
				</p>
				<p>
					<strong>Terms:</strong>
					There are new sections about bans, age and other websites. Your edits and uploads stay when
					you delete your account, with your details anonymized.
				</p>
			</div>

			<Button class="p-0!" title="Dismiss" onclick={dismiss}>
				<XIcon class="inline min-w-4 py-1" />
			</Button>
		</div>
	</Box>
{/if}
