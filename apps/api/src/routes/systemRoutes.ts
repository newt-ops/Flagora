import fs from 'node:fs';
import express, { type Request, type Response } from 'express';

export interface SystemRouteOptions {
  version?: string;
  botUsername?: string;
  miniAppUrl?: string;
}

export interface RootStatusPayload {
  service: string;
  status: 'operational';
  version: string;
  uptimeSeconds: number;
  links: {
    health: string;
    telegramStatus: string;
    miniApp: string;
    telegramBot: string;
  };
  timestamp: string;
}

let cachedVersion: string | null = null;

export function getApiVersion(): string {
  if (cachedVersion) {
    return cachedVersion;
  }
  try {
    const raw = fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim().length > 0) {
      cachedVersion = parsed.version.trim();
      return cachedVersion;
    }
  } catch {
    void 0;
  }
  cachedVersion = '2.3.0';
  return cachedVersion;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m ${secs}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  }
  return `${secs}s`;
}

function resolveSystemConfig(options?: SystemRouteOptions) {
  const version = options?.version ?? getApiVersion();
  const rawBotUsername =
    options?.botUsername ??
    process.env.TELEGRAM_BOT_USERNAME ??
    process.env.BOT_USERNAME ??
    'flagora_bot';
  const botUsername = rawBotUsername.replace(/^@+/, '').trim() || 'flagora_bot';
  const miniAppUrl =
    options?.miniAppUrl ??
    process.env.CLIENT_URL ??
    process.env.FRONTEND_URL ??
    'https://flagora-delta.vercel.app';
  return { version, botUsername, miniAppUrl };
}

export function buildRootPayload(options?: SystemRouteOptions): RootStatusPayload {
  const { version, botUsername, miniAppUrl } = resolveSystemConfig(options);
  return {
    service: 'Flagora API',
    status: 'operational',
    version,
    uptimeSeconds: Math.floor(process.uptime()),
    links: {
      health: '/health',
      telegramStatus: '/api/telegram/status',
      miniApp: miniAppUrl,
      telegramBot: `https://t.me/${botUsername}`,
    },
    timestamp: new Date().toISOString(),
  };
}

export function renderRootHtml(payload: RootStatusPayload): string {
  const version = escapeHtml(payload.version);
  const uptime = escapeHtml(formatUptime(payload.uptimeSeconds));
  const miniAppUrl = escapeHtml(payload.links.miniApp);
  const telegramBotUrl = escapeHtml(payload.links.telegramBot);
  const botHandle = escapeHtml(`@${payload.links.telegramBot.replace('https://t.me/', '')}`);
  const timestamp = escapeHtml(payload.timestamp);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Flagora API &middot; Operational</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0f17;
      --surface: #131a26;
      --border: rgba(255, 255, 255, 0.09);
      --text: #f3f6fc;
      --muted: #93a1b8;
      --accent: #3390ec;
      --accent-soft: rgba(51, 144, 236, 0.14);
      --ok: #22c55e;
      --ok-soft: rgba(34, 197, 94, 0.14);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background:
        radial-gradient(680px 360px at 50% 0%, rgba(51, 144, 236, 0.16), transparent 70%),
        var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      width: 100%;
      max-width: 540px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 28px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .logo {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      background: var(--accent-soft);
      border: 1px solid rgba(51, 144, 236, 0.3);
      font-size: 20px;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--muted);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border-radius: 999px;
      background: var(--ok-soft);
      color: #86efac;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid rgba(34, 197, 94, 0.25);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--ok);
      box-shadow: 0 0 10px var(--ok);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin: 20px 0;
    }
    .metric {
      padding: 12px 14px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid var(--border);
    }
    .metric-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .metric-value {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
      word-break: break-word;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 20px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity 0.15s ease;
    }
    .btn:hover { opacity: 0.9; }
    .btn-primary {
      background: var(--accent);
      color: #ffffff;
    }
    .btn-secondary {
      background: rgba(255, 255, 255, 0.06);
      color: var(--text);
      border: 1px solid var(--border);
    }
    .footer {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    @media (max-width: 480px) {
      .grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="header">
      <div class="brand">
        <div class="logo" aria-hidden="true">&#127988;</div>
        <div>
          <h1>Flagora API</h1>
          <p class="subtitle">Telegram Mini App Backend &amp; Realtime Engine</p>
        </div>
      </div>
      <span class="badge"><span class="dot"></span>Operational</span>
    </div>

    <div class="grid">
      <div class="metric">
        <div class="metric-label">Version</div>
        <div class="metric-value">v${version}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Uptime</div>
        <div class="metric-value">${uptime}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Telegram Bot</div>
        <div class="metric-value">${botHandle}</div>
      </div>
      <div class="metric">
        <div class="metric-label">Endpoints</div>
        <div class="metric-value">REST &middot; Socket.IO</div>
      </div>
    </div>

    <div class="actions">
      <a class="btn btn-primary" href="${miniAppUrl}" target="_blank" rel="noopener noreferrer">Open Mini App</a>
      <a class="btn btn-secondary" href="${telegramBotUrl}" target="_blank" rel="noopener noreferrer">Launch Bot</a>
      <a class="btn btn-secondary" href="/health">Health JSON</a>
    </div>

    <div class="footer">
      <span>Status: 200 OK</span>
      <span>${timestamp}</span>
    </div>
  </main>
</body>
</html>`;
}

export function createSystemRouter(options?: SystemRouteOptions): express.Router {
  const router = express.Router();

  router.get('/', (req: Request, res: Response) => {
    const payload = buildRootPayload(options);
    if (req.accepts(['json', 'html']) === 'html') {
      res.status(200).type('html').send(renderRootHtml(payload));
      return;
    }
    res.status(200).json(payload);
  });

  router.get('/health', (_req: Request, res: Response) => {
    const { version } = resolveSystemConfig(options);
    res.status(200).json({
      status: 'ok',
      service: 'Flagora API',
      version,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: 'Not found',
    message: `Route ${req.method} ${req.path} does not exist`,
  });
}
