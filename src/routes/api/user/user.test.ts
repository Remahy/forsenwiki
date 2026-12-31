import { beforeEach, expect, test, vi } from 'vitest';

import { DELETE } from './+server';

const kappa = vi.hoisted(() => ({ ACCOUNT_URL: null as string | null }));
const anonymizeUser = vi.hoisted(() => vi.fn());
const findSession = vi.hoisted(() => vi.fn());

vi.mock('#lib/kappa.server.js', () => kappa);
vi.mock('#lib/db/user/anonymize.js', () => ({ anonymizeUser }));
vi.mock('#lib/prisma.server.js', () => ({ default: { session: { findFirst: findSession } } }));

const HOUR = 60 * 60 * 1000;

const deleteAccount = async (loginAge: number) => {
	findSession.mockResolvedValue({
		userId: 'user',
		sessionToken: 'token',
		createdAt: new Date(Date.now() - loginAge),
	});

	return DELETE({
		locals: { auth: async () => ({ user: { id: 'user', name: 'forsen' } }) },
	} as never);
};

beforeEach(() => {
	vi.clearAllMocks();
	kappa.ACCOUNT_URL = null;
});

test('someone who just logged in can delete their account', async () => {
	expect((await deleteAccount(HOUR)).status).toBe(204);
	expect(anonymizeUser).toHaveBeenCalledWith('user', 'token');
});

test('someone who logged in more than a day ago has to log in again first', async () => {
	await expect(deleteAccount(25 * HOUR)).rejects.toMatchObject({ status: 401 });
	expect(anonymizeUser).not.toHaveBeenCalled();
});

test('with KappaWiki, accounts can only be deleted there', async () => {
	kappa.ACCOUNT_URL = 'https://kappa.wiki';

	await expect(deleteAccount(HOUR)).rejects.toMatchObject({
		status: 403,
		body: { message: 'Accounts are deleted on kappa.wiki.' },
	});
	expect(anonymizeUser).not.toHaveBeenCalled();
});
