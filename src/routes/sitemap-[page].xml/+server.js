import { error } from '@sveltejs/kit';
import { DOMAIN } from '#lib/environment/environment.js';
import { getSitemapPages, toXMLElement, toXMLResponse } from '#lib/sitemap.server.js';

export async function GET({ params }) {
	const pages = await getSitemapPages();
	const entries = /^[1-9]\d*$/.test(params.page) ? pages[Number(params.page) - 1] : undefined;

	if (!entries) {
		return error(404, 'Not found');
	}

	const urls = entries.map(({ path, lastUpdated, image }) =>
		toXMLElement('url', [
			`<loc>${DOMAIN}${path}</loc>`,
			lastUpdated && `<lastmod>${lastUpdated}</lastmod>`,
			image && `<image:image><image:loc>${image}</image:loc></image:image>`,
		])
	);

	return toXMLResponse(`<urlset
	xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
	xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"
>
${urls.join('\n')}
</urlset>`);
}
