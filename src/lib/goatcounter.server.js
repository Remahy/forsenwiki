import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import { _emit } from '../routes/api/adonis/frontpage/+server';
import { sanitizeTitle } from './components/editor/utils/sanitizeTitle';
import prisma from './prisma.server';

const { GOATCOUNTER_API_KEY, GOATCOUNTER_DISABLED } = env;

const GOATCOUNTER_DOMAIN = 'http://goatcounter:8080';

const headers = new Headers({
	'Content-Type': 'application/json',
	Authorization: `Bearer ${GOATCOUNTER_API_KEY}`,
});

// https://www.goatcounter.com/api2.html
const queryStrings = new URLSearchParams({
	limit: '200',
	daily: 'true',
});

/**
 * @typedef {Object} GoatCounterHit
 * @property {string} path
 * @property {string} title
 * @property {number} count
 */

// https://stackoverflow.com/a/14400861
const msToNextHour = () => {
	return 3600000 - (new Date().getTime() % 3600000);
};

/**
 * @param {GoatCounterHit[]} arr
 */
const filterArticlePages = (arr) =>
	arr.filter(({ path }) => path.startsWith('/w/') && path.split('/').length === 3);

/**
 * @param {GoatCounterHit[]} arr
 */
const parseResults = async (arr) => {
	const titles = arr
		.filter(({ title }) => typeof title === 'undefined' || title.length === 0)
		.map(({ path }) => path.split('/').pop())
		.filter((v) => typeof v !== 'undefined')
		.map((v) => sanitizeTitle(v).sanitized);

	const foundTitles = await prisma.yPost.findMany({
		where: { title: { in: titles, mode: 'insensitive' } },
		select: { title: true, rawTitle: true },
	});

	const newArr = structuredClone(arr);

	for (let index = 0; index < foundTitles.length; index++) {
		const { rawTitle, title } = foundTitles[index];
		const path = `/w/${title}`;

		const newArrIndex = newArr.findIndex(
			({ path: p }) => `/w/${sanitizeTitle(p.split('/').pop() || '').sanitized}` === path
		);

		if (newArrIndex === -1) {
			continue;
		}

		newArr[newArrIndex].title = rawTitle;
	}

	const onlyWithTitles = newArr.filter(({ title }) => title);

	return onlyWithTitles;
};

/**
 * @param {GoatCounterHit[]} arr
 */
const formattedHits = (arr) =>
	arr.map(({ count, path, title }) => ({ count, path, title })).sort((a, b) => b.count - a.count);

/**
 * @throws
 */
export const getPopularArticles = async (LIMIT = 20) => {
	const res = await fetch(`${GOATCOUNTER_DOMAIN}/api/v0/stats/hits?${queryStrings.toString()}`, {
		headers,
	});

	/**
	 * @type {{ hits: GoatCounterHit[] }}
	 */
	const data = await res.json();

	const filteredResults = filterArticlePages(data.hits || []).slice(0, LIMIT);

	const parsedResults = await parseResults(filteredResults);

	return formattedHits(parsedResults);
};

const getData = () =>
	setTimeout(async () => {
		const data = await getPopularArticles();
		_emit('articles:popular', data);
		getData();
	}, msToNextHour());

if (GOATCOUNTER_API_KEY && GOATCOUNTER_DOMAIN && !building && !GOATCOUNTER_DISABLED) {
	getData();
	console.log('Goatcounter "Popular Articles" enabled.');
} else if (building) {
	// no-op
} else {
	console.warn(
		'Environment value GOATCOUNTER_API_KEY not set or disabled via GOATCOUNTER_DISABLED. Popular articles disabled.'
	);
}
