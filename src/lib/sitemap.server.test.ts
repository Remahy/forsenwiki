import { expect, test, vi } from 'vitest';

vi.mock('#lib/environment/environment.js', () => ({
	DOMAIN: 'https://forsen.wiki',
	STATIC_DOMAIN: 'https://cdn.forsen.wiki',
}));

const upload = (id: string, time: number, type = 'video', description: unknown = null) => ({
	id,
	type,
	hash: `${id}hash`,
	createdTimestamp: new Date(time),
	description,
});

const contents = vi.hoisted(() => [] as unknown[]);

vi.mock('#lib/prisma.server.js', () => ({
	default: {
		yPost: {
			findMany: vi.fn(async () => [{ title: 'forsen', lastUpdated: new Date(2000) }]),
		},
		content: { findMany: vi.fn(async () => contents) },
	},
}));

contents.push(
	upload('described', 0, 'image', { lastUpdated: new Date(3000), outRelations: [] }),
	upload('bare', 1000, 'image'),
	upload('nsfw', 0, 'image', { lastUpdated: new Date(0), outRelations: [{ toPostId: 'nsfw' }] }),
	...Array.from({ length: 50_000 }, (_, index) => upload(`upload${index}`, 0))
);

const { GET: getIndex } = await import('../routes/sitemap.xml/+server');
const { GET: getPage } = await import('../routes/sitemap-[page].xml/+server');
const { GET: getRobots } = await import('../routes/robots.txt/+server');

const readPage = async (page: string) => (await getPage({ params: { page } } as never)).text();

const url = (...lines: string[]) =>
	['\t<url>', ...lines.map((line) => `\t\t${line}`), '\t</url>'].join('\n');

test('the index lists a sitemap per 50,000 urls, each dated by its newest entry', async () => {
	const xml = await (await getIndex()).text();

	expect(xml.match(/<sitemap>/g)).toHaveLength(2);
	expect(xml).toContain(
		`<loc>https://forsen.wiki/sitemap-1.xml</loc>\n\t\t<lastmod>${new Date(3000).toISOString()}</lastmod>`
	);
	expect(xml).toContain('<loc>https://forsen.wiki/sitemap-2.xml</loc>');
});

test('pages split the urls between them, and static pages have no date', async () => {
	const [first, second] = await Promise.all([readPage('1'), readPage('2')]);

	expect(first.match(/<url>/g)).toHaveLength(50_000);
	// 1 article, 50,003 content pages and 7 static pages.
	expect(second.match(/<url>/g)).toHaveLength(11);
	expect(second).toContain(url('<loc>https://forsen.wiki/dmca</loc>'));
});

test('content pages are dated by their description, and list their image unless NSFW', async () => {
	const xml = await readPage('1');

	expect(xml).toContain('<loc>https://forsen.wiki/w/forsen</loc>');
	expect(xml).toContain(
		url(
			'<loc>https://forsen.wiki/content/described</loc>',
			`<lastmod>${new Date(3000).toISOString()}</lastmod>`,
			'<image:image><image:loc>https://cdn.forsen.wiki/describedhash</image:loc></image:image>'
		)
	);
	expect(xml).toContain(
		url(
			'<loc>https://forsen.wiki/content/bare</loc>',
			`<lastmod>${new Date(1000).toISOString()}</lastmod>`,
			'<image:image><image:loc>https://cdn.forsen.wiki/barehash</image:loc></image:image>'
		)
	);
	expect(xml).toContain(
		url(
			'<loc>https://forsen.wiki/content/nsfw</loc>',
			`<lastmod>${new Date(0).toISOString()}</lastmod>`
		)
	);
	expect(xml).not.toContain('upload0hash');
});

test('pages that do not exist are not found', async () => {
	for (const page of ['0', '3', '01', 'x']) {
		await expect(getPage({ params: { page } } as never)).rejects.toMatchObject({ status: 404 });
	}
});

test('robots.txt points to the sitemap', async () => {
	expect(await getRobots().text()).toContain('\nSitemap: https://forsen.wiki/sitemap.xml\n');
});
