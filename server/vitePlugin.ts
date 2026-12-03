import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleMriApi } from './api';

async function apiMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) {
  if (!req.url?.startsWith('/api/')) {
    next();
    return;
  }
  try {
    await handleMriApi(req, res);
  } catch (error) {
    console.error('[mri-api] middleware failure', error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: {
            code: 'INTERNAL',
            message: '연구소 서버에 문제가 생겼어요.',
            retryable: true,
            requestId: 'req_middleware',
          },
        }),
      );
    }
  }
}

export function mriApiPlugin(): Plugin {
  return {
    name: 'wrong-answer-mri-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void apiMiddleware(req, res, next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void apiMiddleware(req, res, next);
      });
    },
  };
}
