import { json } from '@sveltejs/kit';
import { anonymizeUser } from '$lib/db/user/anonymize';
import { verifyAccountPurged } from '$lib/kappa.server';
import prisma from '$lib/prisma.server';

// KappaWiki calls this when someone deletes their account there.
export async function POST({ request }) {
	let purge;

	try {
		purge = await verifyAccountPurged(await request.text());
	} catch (err) {
		console.warn('Refused an account deletion message:', err);

		// https://www.rfc-editor.org/rfc/rfc8935#section-2.3
		return json(
			{ err: 'invalid_request', description: 'The token could not be verified.' },
			{ status: 400, headers: { 'Content-Language': 'en' } }
		);
	}

	const account = await prisma.account.findFirst({
		where: {
			provider: 'kappa',
			providerAccountId: purge.kappaId,
			// The message can arrive late, after someone has come back.
			linkedAt: { lte: purge.requestedAt },
		},
		select: { userId: true },
	});

	if (account) {
		await anonymizeUser(account.userId);
	}

	return new Response(null, { status: 202 });
}
