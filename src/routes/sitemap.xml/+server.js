import {
	getSitemapPagePath,
	getSitemapPages,
	toXMLElement,
	toXMLResponse,
} from '#lib/sitemap.server.js';

export async function GET() {
	const pages = await getSitemapPages();

	const sitemaps = pages.map((entries, index) => {
		const lastUpdated = entries.reduce(
			(last, { lastUpdated = '' }) => (lastUpdated > last ? lastUpdated : last),
			''
		);

		return toXMLElement('sitemap', [
			`<loc>${getSitemapPagePath(index + 1)}</loc>`,
			lastUpdated && `<lastmod>${lastUpdated}</lastmod>`,
		]);
	});

	return toXMLResponse(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.join('\n')}
</sitemapindex>`);
}
