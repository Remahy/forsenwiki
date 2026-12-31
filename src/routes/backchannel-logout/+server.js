import { verifyLogoutToken } from '#lib/kappa.server.js';
import prisma from '#lib/prisma.server.js';

const headers = { 'Cache-Control': 'no-store' };

// KappaWiki calls this when someone logs out there or on another wiki.
export async function POST({ request }) {
	let kappaSessionId;

	try {
		const formData = await request.formData();
		kappaSessionId = await verifyLogoutToken(String(formData.get('logout_token')));
	} catch (err) {
		console.warn('Refused a logout message:', err);

		return Response.json({ error: 'invalid_request' }, { status: 400, headers });
	}

	await prisma.session.deleteMany({ where: { kappaSessionId } });

	return new Response(null, { headers });
}
