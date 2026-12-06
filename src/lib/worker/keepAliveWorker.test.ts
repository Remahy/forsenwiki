import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

import { createKeepAliveWorker } from './keepAliveWorker';

const dir = mkdtempSync(join(tmpdir(), 'keep-alive-worker-'));
const workerPath = join(dir, 'worker.mjs');

writeFileSync(
	workerPath,
	`import { parentPort } from 'node:worker_threads';
parentPort.on('message', ({ id, data }) => {
	if (data === 'grow') {
		const held = [];
		for (;;) held.push(new Array(1e5).fill(held.length));
	}
	parentPort.postMessage({ id, result: data, error: null });
});`
);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('a job over the heap limit fails alone and the next job gets a new worker', async () => {
	const run = createKeepAliveWorker<string, string>(workerPath, {
		name: 'test',
		resourceLimits: { maxOldGenerationSizeMb: 32 },
	});

	await expect(run('grow')).rejects.toMatchObject({ code: 'ERR_WORKER_OUT_OF_MEMORY' });
	await expect(run('ok')).resolves.toBe('ok');
});
