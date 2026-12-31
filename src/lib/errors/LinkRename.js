import { error } from '@sveltejs/kit';

export const LinkRenameError = () => {
	error(400, 'Links cannot be renamed.');
};
