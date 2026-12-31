import { DOMAIN } from '#lib/environment/environment.js';

export function GET() {
	return new Response(
		`# https://www.robotstxt.org/robotstxt.html
User-agent: *
Disallow:
Disallow: /w/*/history/*

Sitemap: ${DOMAIN}/sitemap.xml
`,
		{ headers: { 'Content-Type': 'text/plain' } }
	);
}
