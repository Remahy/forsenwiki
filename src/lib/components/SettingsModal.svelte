<script>
	import { XIcon } from '@lucide/svelte';
	import { page } from '$app/state';
	import { modal } from '#lib/stores/modal.js';
	import { saveUserSettings } from '#lib/api/usersettings/index.js';
	import { savePreference } from '#lib/utils/preferences.js';
	import Button from './Button.svelte';
	import Select from './Select.svelte';

	let streamerMode = $state(page.data.session?.user?.userSettings?.streamerMode);
	let loading = $state(false);

	let theme = $state(document.documentElement.dataset.theme);
	let textSize = $state(document.documentElement.dataset.textSize);

	/**
	 * @param {boolean} [streamerMode]
	 */
	async function saveStreamerMode(streamerMode) {
		loading = true;

		const response = await saveUserSettings({ streamerMode });

		if (!response.ok) {
			console.error('Failed to save user settings.');
			loading = false;
		} else {
			window.location.reload();
		}
	}

	const cancel = () => {
		$modal.isOpen = false;
	};
</script>

<div class="modal-color pointer-events-auto relative p-0">
	<header class="forsen-wiki-theme-border flex items-center justify-between border-b p-6">
		<h1 class="text-xl font-semibold lg:text-2xl">Settings</h1>
		<Button
			disabled={loading}
			class="ml-auto inline-flex items-center rounded-lg"
			on:click={cancel}
			title="Close"
		>
			<XIcon />
		</Button>
	</header>

	<main class="forsen-wiki-theme-border flex flex-col gap-6 overflow-hidden border-b p-6">
		<section class="flex flex-col gap-4">
			<label class="flex items-center justify-between gap-4">
				<span>Theme</span>
				<Select
					bind:value={theme}
					onchange={() => savePreference('theme', theme ?? 'system')}
					class="h-auto!"
				>
					<option value="system">System</option>
					<option value="light">Light</option>
					<option value="dark">Dark</option>
				</Select>
			</label>

			<label class="flex items-center justify-between gap-4">
				<span>Text size</span>
				<Select
					bind:value={textSize}
					onchange={() => savePreference('text-size', textSize ?? 'default')}
					class="h-auto!"
				>
					<option value="default">Default</option>
					<option value="large">Large</option>
					<option value="larger">Larger</option>
					<option value="largest">Largest</option>
				</Select>
			</label>
		</section>

		{#if page.data.session?.user}
			<section class="flex flex-col gap-4">
				<label class="flex items-baseline gap-2">
					<input
						type="checkbox"
						name="type"
						bind:checked={streamerMode}
						disabled={loading}
						onchange={() => saveStreamerMode(streamerMode)}
					/>
					<span>Streamer mode</span>
				</label>
			</section>
		{/if}
	</main>
</div>
