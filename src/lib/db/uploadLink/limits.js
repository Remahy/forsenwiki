import { addDays, addHours, formatDistanceStrict, subHours } from 'date-fns';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

/**
 * @typedef {{ hash: string, size: number, createdTimestamp: Date }} CountedLink
 * @typedef {{ filesPerHour: number, bytesPerDay: number }} UploadLimits
 */

/** @param {number} count */
const formatCount = (count) => `${count} ${count === 1 ? 'file' : 'files'}`;

/**
 * @param {number} bytes
 * @param {(value: number) => number} round
 */
const formatSize = (bytes, round) => {
	const [unit, name] = bytes >= GIB ? [GIB, 'GiB'] : [MIB, 'MiB'];

	return `${round((bytes / unit) * 100) / 100} ${name}`;
};

/**
 * @param {Date} date
 * @param {Date} now
 */
const formatWait = (date, now) =>
	`Try again in ${formatDistanceStrict(date, now, { roundingMethod: 'ceil' })}.`;

/**
 * @param {CountedLink[]} links
 * @param {number} asked
 * @param {number} max
 * @param {Date} now
 */
const getFilesError = (links, asked, max, now) => {
	const excess = links.length + asked - max;

	if (excess <= 0) {
		return null;
	}

	if (asked > max) {
		return `You can upload ${formatCount(max)} per hour, but this is ${formatCount(asked)}. Upload fewer at once.`;
	}

	const left = Math.max(0, max - links.length);

	return `You can upload ${formatCount(max)} per hour and have ${left} left, but this is ${formatCount(asked)}. ${formatWait(addHours(links[excess - 1].createdTimestamp, 1), now)}`;
};

/**
 * @param {CountedLink[]} links
 * @param {{ hash: string, size: number }[]} files
 * @param {number} max
 * @param {Date} now
 */
const getSizeError = (links, files, max, now) => {
	const asked = new Map(files.filter(({ size }) => size).map(({ hash, size }) => [hash, size]));
	const askedSize = [...asked.values()].reduce((sum, size) => sum + size, 0);

	if (!askedSize) {
		return null;
	}

	/** @type {Map<string, CountedLink>} */
	const others = new Map();
	for (const link of links) {
		if (link.size && !asked.has(link.hash)) {
			others.delete(link.hash);
			others.set(link.hash, link);
		}
	}

	let used = [...others.values()].reduce((sum, { size }) => sum + size, 0);

	if (used + askedSize <= max) {
		return null;
	}

	const perDay = `You can upload ${formatSize(max, Math.floor)} per day`;
	const askedText = `this is ${formatSize(askedSize, Math.ceil)}`;

	if (askedSize > max) {
		return `${perDay}, but ${askedText}. Upload less at once.`;
	}

	const left = formatSize(Math.max(0, max - used), Math.floor);

	let freeAt = now;
	for (const { size, createdTimestamp } of others.values()) {
		if (used + askedSize <= max) {
			break;
		}

		used -= size;
		freeAt = addDays(createdTimestamp, 1);
	}

	return `${perDay} and have ${left} left, but ${askedText}. ${formatWait(freeAt, now)}`;
};

/**
 * @param {CountedLink[]} links
 * @param {{ hash: string, size: number }[]} files
 * @param {UploadLimits} limits
 * @param {Date} now
 * @returns {string | null}
 */
export const getUploadLimitError = (links, files, { filesPerHour, bytesPerDay }, now) => {
	const hourAgo = subHours(now, 1);
	const lastHour = links.filter(({ createdTimestamp }) => createdTimestamp > hourAgo);

	return (
		getFilesError(lastHour, files.length, filesPerHour, now) ??
		getSizeError(links, files, bytesPerDay, now)
	);
};
