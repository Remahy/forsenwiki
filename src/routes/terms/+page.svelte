<script>
	import Container from '$lib/components/Container.svelte';
	import { HOST, KAPPA_NAME } from '$lib/environment/wiki';
</script>

<svelte:head>
	<title>Terms & Conditions</title>
	<meta name="description" content="{HOST} Terms & Conditions" />
</svelte:head>

<Container class="p-8">
	<section class="prose prose-lg dark:prose-invert w-full max-w-[unset]">
		<h1>Terms & Conditions</h1>
		<p>Effective date: January 31, 2027</p>

		<hr />
		<p>{HOST} is a user-generated content platform.</p>
		<hr />

		<ol>
			<li
				data-content="Primum non nocere."
				class="change-me relative whitespace-pre after:absolute after:bottom-4 after:left-1 after:-z-10 after:pl-1 after:opacity-15 after:content-[attr(data-content)]"
			>
				Do no harm.
			</li>
			<li>Your account can be terminated for any reason.</li>
			<li>Your content may be changed and/or deleted for any reason.</li>
			<li>Your edits and uploads stay when you delete your account, without your name.</li>
		</ol>

		<p>
			<strong>
				These terms may change at any time, especially if contributors create negative controversy.
			</strong>
		</p>

		<hr />

		<h2>Registration policy</h2>

		<p>
			{HOST} currently <strong class="underline decoration-4">does not</strong> accept account creation
			from Twitch accounts that
		</p>
		<ul>
			<li><strong>are younger than 2 years</strong>.</li>
		</ul>

		<h2>Bans</h2>

		<p>
			If you are banned, you can still log in, browse the wiki and see your ban reason. You can't
			change anything, however.
		</p>
		{#if KAPPA_NAME}
			<ul>
				<li>A ban on a wiki only counts on that wiki.</li>
				<li>A ban on {KAPPA_NAME} counts on every wiki.</li>
			</ul>
		{/if}

		<h2>Age</h2>

		<p>{HOST} does not knowingly address anyone under the age of 18.</p>

		<h2>Other websites</h2>

		<p>
			{HOST} may contain links to websites that are not operated by us. We have no control over and assume
			no responsibility for the content, privacy policies or practices of any third party websites or
			services.
		</p>
	</section>
</Container>
