import http from 'node:http';
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  buildRootPayload,
  createSystemRouter,
  notFoundHandler,
  renderRootHtml,
} from '../../src/routes/systemRoutes.js';

describe('systemRoutes', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    const app = express();
    app.use(
      createSystemRouter({
        version: '2.3.0',
        botUsername: '@flagora_bot',
        miniAppUrl: 'https://flagora-delta.vercel.app',
      }),
    );
    app.use(notFoundHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('returns structured JSON on GET / for API and curl clients', async () => {
    const res = await fetch(`${baseUrl}/`, {
      headers: { Accept: 'application/json' },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.service, 'Flagora API');
    assert.equal(body.status, 'operational');
    assert.equal(body.version, '2.3.0');
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.deepEqual(body.links, {
      health: '/health',
      telegramStatus: '/api/telegram/status',
      miniApp: 'https://flagora-delta.vercel.app',
      telegramBot: 'https://t.me/flagora_bot',
    });
  });

  it('defaults GET / to JSON when Accept is wildcard */*', async () => {
    const res = await fetch(`${baseUrl}/`, {
      headers: { Accept: '*/*' },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.service, 'Flagora API');
  });

  it('serves a styled HTML status page on GET / for browsers', async () => {
    const res = await fetch(`${baseUrl}/`, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /text\/html/);
    const html = await res.text();
    assert.match(html, /Flagora API/);
    assert.match(html, /Operational/);
    assert.match(html, /v2\.3\.0/);
    assert.match(html, /@flagora_bot/);
  });

  it('returns ok status and metadata on GET /health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'Flagora API');
    assert.equal(body.version, '2.3.0');
  });

  it('returns structured JSON 404 instead of Cannot GET on unknown routes', async () => {
    const res = await fetch(`${baseUrl}/unknown-route`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.error, 'Not found');
    assert.equal(body.message, 'Route GET /unknown-route does not exist');
  });

  it('escapes HTML characters in rendered root HTML', () => {
    const payload = buildRootPayload({
      version: '2.3.0<script>',
      botUsername: 'bot"xss',
      miniAppUrl: 'https://example.com/?a=1&b=2',
    });
    const html = renderRootHtml(payload);
    assert.equal(html.includes('<script>'), false);
    assert.match(html, /2\.3\.0&lt;script&gt;/);
    assert.match(html, /https:\/\/example\.com\/\?a=1&amp;b=2/);
  });
});
