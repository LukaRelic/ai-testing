import { createServer, type Server, type ServerResponse } from 'node:http';

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

/** Builds the HTTP server without listening, so tests can choose the port. */
export function createApp(): Server {
  return createServer((req, res) => {
    const path = (req.url ?? '/').split('?', 1)[0];

    if (path !== '/health') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, { allow: 'GET' });
      return;
    }
    sendJson(res, 200, { status: 'ok' });
  });
}
