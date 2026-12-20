import { formatRelative } from 'date-fns';
import { enGB } from 'date-fns/locale';

/** @param {string | number | Date} date */
export const getRelativeDate = (date) => formatRelative(date, Date.now(), { locale: enGB });
