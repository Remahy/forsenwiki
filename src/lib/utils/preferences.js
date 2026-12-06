export const THEMES = /** @type {const} */ (['system', 'light', 'dark']);

export const TEXT_SIZES = /** @type {const} */ (['default', 'large', 'larger', 'largest']);

/** @typedef {typeof THEMES[number]} Theme */
/** @typedef {typeof TEXT_SIZES[number]} TextSize */

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

/**
 * @template {string} T
 * @param {readonly T[]} allowed
 * @param {string | undefined} value
 * @returns {T}
 */
const getAllowed = (allowed, value) =>
	allowed.includes(/** @type {T} */ (value)) ? /** @type {T} */ (value) : allowed[0];

/**
 * The server renders the page with them on the first paint.
 * @param {{ get: (name: string) => string | undefined }} cookies
 */
export const getPreferences = (cookies) => ({
	theme: getAllowed(THEMES, cookies.get('theme')),
	textSize: getAllowed(TEXT_SIZES, cookies.get('text-size')),
});

/**
 * @param {'theme' | 'text-size'} name
 * @param {string} value
 */
export const savePreference = (name, value) => {
	document.cookie = `${name}=${value}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
	document.documentElement.setAttribute(`data-${name}`, value);
};
