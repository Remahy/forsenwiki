import { expect, test, vi } from 'vitest';

import { load } from './+page.server';

const blockedFiles = [{ hash: 'a'.repeat(64), reason: 'Spam' }];

vi.mock('#lib/prisma.server.js', () => ({
	default: { blockedFile: { findMany: async () => blockedFiles } },
}));

const loadPage = (isModerator: boolean) =>
	load({ locals: { isModerator, auth: async () => ({ user: { id: 'user' } }) } } as never);

test('only moderators can see the blocked files', async () => {
	await expect(loadPage(false)).rejects.toMatchObject({ status: 401 });
	await expect(loadPage(true)).resolves.toEqual({ blockedFiles });
});
