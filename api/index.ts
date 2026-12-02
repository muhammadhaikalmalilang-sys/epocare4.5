import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './_app.js';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const rewrittenPath = parsed.searchParams.get('__vercel_path');
      if (rewrittenPath !== null) {
        parsed.searchParams.delete('__vercel_path');
      }
      if (
        parsed.pathname === '/api/index' ||
        parsed.pathname === '/api/index/' ||
        (parsed.pathname === '/api' && rewrittenPath)
      ) {
        const cleanSubpath = rewrittenPath ? `/${rewrittenPath.replace(/^\/+/, '')}` : '';
        parsed.pathname = `/api${cleanSubpath}`;
      }
      req.url = `${parsed.pathname}${parsed.search}`;
    } catch {
      // Biarkan req.url apa adanya jika gagal diparsing
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
