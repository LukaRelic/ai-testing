import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));

async function waitForListening(port: string | undefined): Promise<string> {
  const env = { ...process.env };
  if (port === undefined) {
    delete env.PORT;
  } else {
    env.PORT = port;
  }

  const child = spawn(process.execPath, ['src/main.ts'], { cwd: root, env });
  let output = '';
  const closed = once(child, 'close');

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Timed out waiting for the server to start')),
        5000,
      );
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        output += chunk;
        if (output.includes('Listening on ')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.stderr.on('data', (chunk: string) => {
        output += chunk;
      });
      child.once('error', reject);
      child.once('close', (code, signal) => {
        clearTimeout(timeout);
        reject(
          new Error(
            `Server exited before starting (code ${code}, signal ${signal}): ${output}`,
          ),
        );
      });
    });
    return output;
  } finally {
    if (child.exitCode === null) {
      child.kill();
    }
    await closed;
  }
}

test('starts with a valid PORT', async () => {
  const output = await waitForListening('0');
  assert.match(output, /Listening on http:\/\/localhost:0/);
});

test('rejects invalid PORT values', () => {
  for (const port of ['', '1.5', '65536']) {
    const result = spawnSync(process.execPath, ['src/main.ts'], {
      cwd: root,
      env: { ...process.env, PORT: port },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.ok(
      result.stderr.includes(`Invalid PORT value: ${JSON.stringify(port)}`),
    );
  }
});

test('defaults to port 3000 when PORT is missing', async () => {
  const output = await waitForListening(undefined);
  assert.match(output, /Listening on http:\/\/localhost:3000/);
});
