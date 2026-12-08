import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { initDatabase, DEFAULT_DB_PATH } from './db/database.js';
import { handleApiRequest } from './routes/api.js';
import { sendError } from './utils/http.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

function serveStaticFile(req, res, pathname, publicRoot) {
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let decoded;
  try {
    decoded = decodeURIComponent(relPath);
  } catch {
    res.statusCode = 400;
    res.end('Bad request');
    return;
  }

  const targetPath = path.resolve(publicRoot, decoded);
  if (targetPath !== publicRoot && !targetPath.startsWith(publicRoot + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  fs.stat(targetPath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found');
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    if (ext === '.html') {
      res.setHeader('Cache-Control', 'no-cache');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300');
    }

    if (req.method.toUpperCase() === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(targetPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal server error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });
}

export function createApp({
  dbPath = DEFAULT_DB_PATH,
  publicDir = path.join(process.cwd(), 'public')
} = {}) {
  const db = initDatabase(dbPath);
  const publicRoot = path.resolve(publicDir);

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);

    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      return sendError(res, 400, 'Malformed URL');
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        await handleApiRequest(req, res, url, db);
      } catch (err) {
        const status = err && Number.isInteger(err.statusCode) ? err.statusCode : 500;
        const message = status >= 500 ? 'Internal server error' : err.message;
        if (status >= 500) console.error('[API Error]', err);
        if (!res.headersSent) sendError(res, status, message);
      }
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET, HEAD');
      res.end('Method not allowed');
      return;
    }

    serveStaticFile(req, res, url.pathname, publicRoot);
  });

  const close = () =>
    new Promise(resolve => {
      server.close(() => {
        try { db.close(); } catch { /* ignore */ }
        resolve();
      });
    });

  return { server, db, close };
}
