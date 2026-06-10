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
  getAllSessionStates,
  getSessionState,
  getSessionSocket,
  refreshLoginQr,
  requestPairingCode,
  startSession,
  disconnectSession,
  logoutSession,
  deleteSession
} from '../wa/socket.js';
import {
  getSettings,
  updateSettings,
  addOwnerNumber,
  removeOwnerNumber,
  addAllowedGroup,
  removeAllowedGroup,
  addSession as addSessionConfig,
  removeSession as removeSessionConfig
} from '../services/settings.service.js';
import { listAgenda, addAgenda, deleteAgenda } from '../services/agenda.service.js';
import { listAbsensi } from '../services/absensi.service.js';
import { listPengumuman, addPengumuman, deletePengumuman } from '../services/pengumuman.service.js';
import { listAnggota, addAnggota, deleteAnggota } from '../services/anggota.service.js';
import { getKasSummary, addKasEntry, deleteKasEntry } from '../services/kas.service.js';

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

  // ===== Status / Health =====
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

  // ===== Sessions =====
  app.get('/api/sessions', (_req, res) => {
    res.json(getAllSessionStates());
  });

  app.post('/api/sessions', async (req, res) => {
    try {
      const label = String(req.body?.label ?? 'Bot Baru');
      const sessionConfig = await addSessionConfig(label);
      await startSession(sessionConfig.id, sessionConfig.label);
      res.json(sessionConfig);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menambah session.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/sessions/:id/start', async (req, res) => {
    try {
      const sessionId = req.params.id;
      const state = getSessionState(sessionId);
      await startSession(sessionId, state?.label ?? sessionId);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal start session.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/sessions/:id/disconnect', async (req, res) => {
    try {
      await disconnectSession(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal disconnect.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/sessions/:id/logout', async (req, res) => {
    try {
      await logoutSession(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal logout.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/sessions/:id', async (req, res) => {
    try {
      await deleteSession(req.params.id);
      await removeSessionConfig(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal hapus session.';
      res.status(400).json({ error: message });
    }
  });

  // ===== Pairing & QR =====
  app.post('/api/pairing-code', async (req, res) => {
    try {
      const phoneNumber = String(req.body?.phoneNumber ?? '');
      const sessionId = String(req.body?.sessionId ?? 'default');
      const code = await requestPairingCode(phoneNumber, sessionId);
      const state = getSessionState(sessionId);
      res.json({ code, phoneNumber: state?.phoneNumber, sessionId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal meminta pairing code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/refresh-qr', async (req, res) => {
    try {
      const sessionId = String(req.body?.sessionId ?? 'default');
      const state = await refreshLoginQr(sessionId);
      res.json(state);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal refresh QR.';
      res.status(400).json({ error: message });
    }
  });

  // ===== Settings =====
  app.get('/api/settings', async (_req, res) => {
    try {
      const settings = await getSettings();
      res.json(settings);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengambil settings.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/settings', async (req, res) => {
    try {
      const updated = await updateSettings(req.body ?? {});
      res.json(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal update settings.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/settings/owner', async (req, res) => {
    try {
      const phone = String(req.body?.phone ?? '');
      if (!phone) { res.status(400).json({ error: 'phone diperlukan.' }); return; }
      const updated = await addOwnerNumber(phone);
      res.json(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menambah owner.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/settings/owner/:phone', async (req, res) => {
    try {
      const updated = await removeOwnerNumber(req.params.phone);
      res.json(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menghapus owner.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/settings/group', async (req, res) => {
    try {
      const groupId = String(req.body?.groupId ?? '');
      if (!groupId) { res.status(400).json({ error: 'groupId diperlukan.' }); return; }
      const updated = await addAllowedGroup(groupId);
      res.json(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menambah group.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/settings/group/:groupId', async (req, res) => {
    try {
      const updated = await removeAllowedGroup(req.params.groupId);
      res.json(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal menghapus group.';
      res.status(500).json({ error: message });
    }
  });

  // ===== Send Message from Web =====
  app.post('/api/send-message', async (req, res) => {
    try {
      const { sessionId, chatId, text } = req.body ?? {};
      const sid = sessionId ?? 'default';
      const sock = getSessionSocket(sid);

      if (!sock) {
        res.status(400).json({ error: `Session ${sid} tidak terhubung.` });
        return;
      }

      if (!chatId || !text) {
        res.status(400).json({ error: 'chatId dan text diperlukan.' });
        return;
      }

      await sock.sendMessage(chatId, { text });
      res.json({ ok: true, chatId, sessionId: sid });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengirim pesan.';
      res.status(500).json({ error: message });
    }
  });

  // ===== Agenda =====
  app.get('/api/agenda', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const items = await listAgenda(chatId);
      res.json(items);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengambil agenda.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/agenda', async (req, res) => {
    try {
      const { chatId, title, scheduledAt, location, note } = req.body ?? {};
      if (!chatId || !title || !scheduledAt) {
        res.status(400).json({ error: 'chatId, title, dan scheduledAt diperlukan.' }); return;
      }
      const item = await addAgenda({ chatId, title, scheduledAt, location, note, createdBy: 'web' });
      res.json(item);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menambah agenda.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/agenda/:id', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      const id = Number(req.params.id);
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const deleted = await deleteAgenda(chatId, id);
      if (!deleted) { res.status(404).json({ error: 'Agenda tidak ditemukan.' }); return; }
      res.json(deleted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghapus agenda.';
      res.status(500).json({ error: msg });
    }
  });

  // ===== Absensi =====
  app.get('/api/absensi', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      const agendaId = Number(req.query.agendaId ?? 0);
      if (!chatId || !agendaId) { res.status(400).json({ error: 'chatId dan agendaId diperlukan.' }); return; }
      const items = await listAbsensi(chatId, agendaId);
      res.json(items);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengambil absensi.';
      res.status(500).json({ error: msg });
    }
  });

  // ===== Pengumuman =====
  app.get('/api/pengumuman', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const items = await listPengumuman(chatId);
      res.json(items);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengambil pengumuman.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/pengumuman', async (req, res) => {
    try {
      const { chatId, title, body } = req.body ?? {};
      if (!chatId || !title || !body) {
        res.status(400).json({ error: 'chatId, title, dan body diperlukan.' }); return;
      }
      const item = await addPengumuman({ chatId, title, body, createdBy: 'web' });
      res.json(item);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menambah pengumuman.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/pengumuman/:id', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      const id = Number(req.params.id);
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const deleted = await deletePengumuman(chatId, id);
      if (!deleted) { res.status(404).json({ error: 'Pengumuman tidak ditemukan.' }); return; }
      res.json(deleted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghapus pengumuman.';
      res.status(500).json({ error: msg });
    }
  });

  // ===== Anggota =====
  app.get('/api/anggota', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const items = await listAnggota(chatId);
      res.json(items);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengambil data anggota.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/anggota', async (req, res) => {
    try {
      const { chatId, name, phone, role } = req.body ?? {};
      if (!chatId || !name) { res.status(400).json({ error: 'chatId dan name diperlukan.' }); return; }
      const item = await addAnggota({ chatId, name, phone, role, createdBy: 'web' });
      res.json(item);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menambah anggota.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/anggota/:id', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      const id = Number(req.params.id);
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const deleted = await deleteAnggota(chatId, id);
      if (!deleted) { res.status(404).json({ error: 'Anggota tidak ditemukan.' }); return; }
      res.json(deleted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghapus anggota.';
      res.status(500).json({ error: msg });
    }
  });

  // ===== Kas =====
  app.get('/api/kas', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const summary = await getKasSummary(chatId);
      res.json(summary);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengambil data kas.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/kas', async (req, res) => {
    try {
      const { chatId, type, amount, description } = req.body ?? {};
      if (!chatId || !type || !amount || !description) {
        res.status(400).json({ error: 'chatId, type, amount, dan description diperlukan.' }); return;
      }
      const item = await addKasEntry({ chatId, type, amount: Number(amount), description, createdBy: 'web' });
      res.json(item);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menambah kas.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/kas/:id', async (req, res) => {
    try {
      const chatId = String(req.query.chatId ?? '');
      const id = Number(req.params.id);
      if (!chatId) { res.status(400).json({ error: 'chatId diperlukan.' }); return; }
      const deleted = await deleteKasEntry(chatId, id);
      if (!deleted) { res.status(404).json({ error: 'Transaksi tidak ditemukan.' }); return; }
      res.json(deleted);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghapus transaksi.';
      res.status(500).json({ error: msg });
    }
  });

  // ===== Socket.io =====
  io.on('connection', (client) => {
    client.emit('connection.update', getConnectionState());
    client.emit('sessions.update', getAllSessionStates());
    client.emit('logs.snapshot', getRuntimeLogs());
  });

  botEvents.on('connection.update', (sessions) => {
    io.emit('connection.update', getConnectionState());
    io.emit('sessions.update', sessions);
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
