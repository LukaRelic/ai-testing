import { readFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const ALLOWED_METHODS = 'GET, HEAD';

/**
 * Sends a JSON response. For HEAD requests only the headers are sent, with
 * the same content-length a GET would get.
 */
function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(json)),
    ...headers,
  });
  res.end(res.req.method === 'HEAD' ? undefined : json);
}

const routes: Record<string, () => unknown> = {
  '/health': () => ({ status: 'ok' }),
  '/time': () => ({ time: new Date().toISOString() }),
  '/version': () => ({ version }),
};

/** Builds the HTTP server without listening, so tests can choose the port. */
export function createApp(): Server {
  return createServer((req, res) => {
    const path = (req.url ?? '/').split('?', 1)[0] ?? '/';
    const route = Object.hasOwn(routes, path) ? routes[path] : undefined;

    if (!route) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(
        res,
        405,
        { error: 'Method not allowed' },
        { allow: ALLOWED_METHODS },
      );
      return;
    }
    sendJson(res, 200, route());
  });
}
