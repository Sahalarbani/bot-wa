import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { addRuntimeLog, getRuntimeLogs, runtimeLogEvents } from '../lib/runtime-log.js';
import {
  botEvents,
  getConnectionState,
  refreshLoginQr,
  requestPairingCode
} from '../wa/socket.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export function startWebServer(): void {
  const app = express();
  const server = createServer(app);
  const io = new Server(server);
  const publicDir = join(__dirname, 'public');

  app.disable('etag');
  app.use(express.json());
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    const startedAt = Date.now();

    res.on('finish', () => {
      if (req.path.startsWith('/api')) {
        const level = res.statusCode >= 400 ? 'warn' : 'info';
        addRuntimeLog(level, 'api', `${req.method} ${req.path}`, {
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt
        });
      }
    });

    next();
  });
  app.use(express.static(publicDir));

  app.get('/api/status', (_req, res) => {
    res.json(getConnectionState());
  });

  app.get('/api/health', (_req, res) => {
    const state = getConnectionState();

    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      botStatus: state.status,
      restartAttempt: state.restartAttempt,
      nextRestartAt: state.nextRestartAt,
      lastError: state.lastError,
      updatedAt: new Date().toISOString()
    });
  });

  app.get('/api/logs', (_req, res) => {
    res.json(getRuntimeLogs());
  });

  app.post('/api/pairing-code', async (req, res) => {
    try {
      const phoneNumber = String(req.body?.phoneNumber ?? '');
      const code = await requestPairingCode(phoneNumber);
      const state = getConnectionState();

      res.json({ code, phoneNumber: state.phoneNumber });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal meminta pairing code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/refresh-qr', async (_req, res) => {
    try {
      const state = await refreshLoginQr();

      res.json(state);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal refresh QR.';
      res.status(400).json({ error: message });
    }
  });

  io.on('connection', (client) => {
    client.emit('connection.update', getConnectionState());
    client.emit('logs.snapshot', getRuntimeLogs());
  });

  botEvents.on('connection.update', (state) => {
    io.emit('connection.update', state);
  });

  runtimeLogEvents.on('log.created', (entry) => {
    io.emit('log.created', entry);
  });

  server.listen(env.webPort, () => {
    addRuntimeLog('info', 'web', 'Dashboard web siap', {
      url: `http://localhost:${env.webPort}`
    });
    logger.info(`web dashboard ready at http://localhost:${env.webPort}`);
  });
}
