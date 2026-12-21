import { handleJobs } from '../handleJobs.js';
import { toHTMLWorker } from './toHTML.js';

export * from './toHTML.js';

handleJobs(toHTMLWorker);
