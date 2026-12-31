<script>
	import Box from '#lib/components/Box.svelte';
	import Link from '#lib/components/Link.svelte';
	import { SITE_NAME } from '#lib/environment/wiki.js';
</script>

<svelte:head>
	<title>Authentication Error - {SITE_NAME}</title>
	<meta name="description" content="Errors for ants." />
</svelte:head>

<div class="container mx-auto flex grow p-4 lg:py-12">
	<Box class="bg-error-color grow p-4 py-12">
		<section class="prose prose-lg dark:prose-invert w-full max-w-[unset]">
			<h1>Uuuuuh...</h1>

			<p>Something went wrong.</p>

			<p>
				If you got here after trying to login, it is possible you did not read the <Link
					href="/terms">Terms & Conditions</Link
				>.
			</p>
		</section>
	</Box>
</div>
