<script>
	import { LogOutIcon, UploadIcon, Settings } from '@lucide/svelte';
	import { signIn, signOut } from '@auth/sveltekit/client';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Spinner from '#lib/components/Spinner.svelte';
	import { modal } from '#lib/stores/modal.js';
	import SettingsModal from '#lib/components/SettingsModal.svelte';
	import UploadContentModal from '#lib/components/Search/UploadContentModal.svelte';

	import Search from './Search/index.svelte';
	import Announcement from './Announcement.svelte';
	import Link from './Link.svelte';
	import { LOGO_URL, WIKI_NAME } from '#lib/environment/wiki.js';

	let isLoading = $state(false);

	const signInWrapper = () => {
		isLoading = true;
		signIn(page.data.loginProvider, { redirect: true });
	};

	const openSettingsModal = () => {
		modal.set({
			isOpen: true,
			component: SettingsModal,
		});
	};

	const signOutWrapper = async () => {
		isLoading = true;
		await signOut({ redirect: true });
	};

	const toggleUploadModal = () => {
		modal.set({ isOpen: true, component: UploadContentModal });
	};

	let cachedImage = $state('');

	if (page.data.session?.user?.image) {
		cachedImage = page.data.session?.user?.image;
	}
</script>

<header class="header">
	<nav class="container mx-auto flex items-center gap-4 p-4">
		<a href={resolve('/')} class="hover:text-stone-500">
			<div class="flex items-end gap-2">
				{#if LOGO_URL}
					<img src={LOGO_URL} alt="" class="size-16 object-contain" />
				{/if}
				<div class="flex flex-col justify-end">
					<small>Community</small>
					<h1 class="w-min leading-none font-semibold">{WIKI_NAME}</h1>
				</div>
			</div>
		</a>

		<div class="mt-auto flex grow items-end gap-2 px-2 lg:px-16">
			<div class="hidden grow sm:block">
				<Search inline={true} />
			</div>
		</div>

		<div class="mt-auto flex items-end">
			<div class="flex">
				{#if page.data.session?.user}
					<Button onclick={toggleUploadModal} class="mr-4 p-2!" title="Upload content">
						<UploadIcon size="18" />
					</Button>

					<div class="violet flex max-w-20 min-w-10 gap-2 overflow-hidden lg:max-w-40">
						{#if cachedImage}
							<Link
								href="/user/{page.data.session.user.id}"
								reload
								title={page.data.session.user.name}
								class="shrink-0"
							>
								<img src={cachedImage} class="h-10 w-auto" alt="Twitch avatar" />
							</Link>
						{:else}
							<Link
								href="/user/{page.data.session.user.id}"
								reload
								class="content-center overflow-hidden p-2 text-xs font-medium text-ellipsis"
								title={page.data.session.user.name}>{page.data.session.user.name}</Link
							>
						{/if}
					</div>

					<Button
						class="rounded-l-none! rounded-r-none! px-2! text-xs"
						onclick={openSettingsModal}
						title="Settings"
					>
						<Settings size="18" />
					</Button>

					<Button
						on:click={signOutWrapper}
						class="rounded-l-none! px-2! text-xs"
						disabled={isLoading}
						title="Log out"
					>
						<div class="hidden lg:block">
							{#if isLoading}
								<Spinner size="18" />
								<span>Logging out...</span>
							{:else}
								<span>Log out</span>
							{/if}
						</div>
						<div class="block lg:hidden">
							<LogOutIcon size="18" />
							<span class="hidden">Log out</span>
						</div>
					</Button>
				{:else}
					<Button
						class="rounded-r-none! px-2! text-xs"
						onclick={openSettingsModal}
						title="Settings"
					>
						<Settings size="18" />
					</Button>

					<Button
						on:click={signInWrapper}
						class="rounded-l-none! px-2! text-xs"
						disabled={isLoading}
						title="Login"
					>
						{#if isLoading}
							<Spinner size="16" />
							<span>Logging in...</span>
						{:else}
							<span>Login</span>
						{/if}
					</Button>
				{/if}
			</div>
		</div>
	</nav>

	<Announcement />
</header>
