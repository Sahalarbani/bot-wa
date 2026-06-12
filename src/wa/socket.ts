import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  type WASocket,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import { EventEmitter } from 'node:events';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import QRCode from 'qrcode';
import qrcode from 'qrcode-terminal';
import { Boom } from '@hapi/boom';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { addRuntimeLog } from '../lib/runtime-log.js';
import { handleIncomingMessage } from './handler.js';
import { getSettings, updateSessionPhone } from '../services/settings.service.js';

export type SessionState = {
  sessionId: string;
  label: string;
  status: 'starting' | 'connecting' | 'open' | 'close';
  statusCode?: number;
  restartAttempt: number;
  nextRestartAt?: string;
  qr?: string;
  qrDataUrl?: string;
  pairingCode?: string;
  phoneNumber?: string;
  lastError?: string;
  updatedAt: string;
};

type SessionInstance = {
  id: string;
  label: string;
  sock: WASocket | undefined;
  state: SessionState;
  isStarting: boolean;
  restartAttempt: number;
  restartTimer: NodeJS.Timeout | undefined;
  manualDisconnect: boolean;
};

const sessions = new Map<string, SessionInstance>();

export const botEvents = new EventEmitter();

function authDir(sessionId: string): string {
  return join(env.authDir, sessionId);
}

function makeDefaultState(sessionId: string, label: string): SessionState {
  return {
    sessionId,
    label,
    status: 'starting',
    restartAttempt: 0,
    updatedAt: new Date().toISOString()
  };
}

function updateState(inst: SessionInstance, next: Partial<SessionState>): void {
  inst.state = {
    ...inst.state,
    ...next,
    updatedAt: new Date().toISOString()
  };
  botEvents.emit('connection.update', getAllSessionStates());
}

export function getAllSessionStates(): SessionState[] {
  return Array.from(sessions.values()).map((s) => ({ ...s.state }));
}

export function getSessionState(sessionId: string): SessionState | undefined {
  const inst = sessions.get(sessionId);
  return inst ? { ...inst.state } : undefined;
}

export function getFirstConnectedSocket(): WASocket | undefined {
  for (const inst of sessions.values()) {
    if (inst.sock && inst.state.status === 'open') {
      return inst.sock;
    }
  }
  return undefined;
}

export function getSessionSocket(sessionId: string): WASocket | undefined {
  return sessions.get(sessionId)?.sock;
}

export function getConnectionState(): SessionState & { sessions: SessionState[] } {
  const all = getAllSessionStates();
  const primary = all[0] ?? makeDefaultState('default', 'Bot Utama');
  return { ...primary, sessions: all };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function normalizePhoneNumber(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

function isValidIndonesianPhoneNumber(phoneNumber: string): boolean {
  return /^62\d{8,13}$/.test(phoneNumber);
}

export async function requestPairingCode(
  phoneNumber: string,
  sessionId?: string
): Promise<string> {
  const normalized = normalizePhoneNumber(phoneNumber);

  if (!normalized) throw new Error('Nomor WhatsApp wajib diisi.');
  if (!isValidIndonesianPhoneNumber(normalized)) {
    throw new Error('Format nomor harus nomor Indonesia. Contoh: 6281234567890.');
  }

  const sid = sessionId ?? 'default';
  let inst = sessions.get(sid);

  if (inst && inst.state.status === 'open') {
    throw new Error('Bot sudah terhubung. Pairing code tidak diperlukan.');
  }

  await resetLoginSession(sid, 'Pairing code diminta, session direset');
  await startSession(sid, inst?.label ?? 'Bot Utama');
  await sleep(1_500);

  inst = sessions.get(sid);
  if (!inst?.sock) {
    throw new Error('Socket belum siap. Tunggu sebentar lalu coba lagi.');
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const code = await inst.sock.requestPairingCode(normalized);
      addRuntimeLog('info', 'bot', `Pairing code dibuat [${sid}]`, { phoneNumber: normalized, attempt });
      updateState(inst, { pairingCode: code, phoneNumber: normalized });
      await updateSessionPhone(sid, normalized);
      return code;
    } catch (error) {
      lastError = error;
      addRuntimeLog('warn', 'bot', `Gagal pairing code [${sid}]`, {
        attempt,
        error: error instanceof Error ? error.message : String(error)
      });
      await sleep(1_000);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gagal meminta pairing code.');
}

export async function refreshLoginQr(sessionId?: string): Promise<SessionState> {
  const sid = sessionId ?? 'default';
  const inst = sessions.get(sid);

  if (inst && inst.state.status === 'open') {
    return { ...inst.state };
  }

  await resetLoginSession(sid, 'Session direset untuk refresh QR');
  await startSession(sid, inst?.label ?? 'Bot Utama');

  const updated = sessions.get(sid);
  return updated ? { ...updated.state } : makeDefaultState(sid, 'Bot Utama');
}

export async function disconnectSession(sessionId: string): Promise<void> {
  const inst = sessions.get(sessionId);
  if (!inst) throw new Error(`Session ${sessionId} tidak ditemukan.`);

  inst.manualDisconnect = true;
  clearSessionRestart(inst);

  if (inst.sock) {
    const previousSock = inst.sock;
    inst.sock = undefined;
    previousSock.end(new Error('Disconnect dari dashboard'));
  }

  updateState(inst, {
    status: 'close',
    qr: undefined,
    qrDataUrl: undefined,
    pairingCode: undefined,
    lastError: 'Diputus dari dashboard'
  });

  addRuntimeLog('warn', 'bot', `Session [${sessionId}] diputus dari dashboard`);
}

export async function logoutSession(sessionId: string): Promise<void> {
  const inst = sessions.get(sessionId);
  if (!inst) throw new Error(`Session ${sessionId} tidak ditemukan.`);

  inst.manualDisconnect = true;
  clearSessionRestart(inst);

  if (inst.sock) {
    try {
      await inst.sock.logout();
    } catch {
      inst.sock.end(new Error('Logout'));
    }
    inst.sock = undefined;
  }

  await rm(authDir(sessionId), { recursive: true, force: true });

  updateState(inst, {
    status: 'close',
    qr: undefined,
    qrDataUrl: undefined,
    pairingCode: undefined,
    phoneNumber: undefined,
    lastError: 'Logged out dari dashboard'
  });

  addRuntimeLog('warn', 'bot', `Session [${sessionId}] logged out`);
}

export async function deleteSession(sessionId: string): Promise<void> {
  if (sessionId === 'default') throw new Error('Tidak bisa hapus session default.');
  await logoutSession(sessionId);
  sessions.delete(sessionId);
}

async function resetLoginSession(sessionId: string, message: string): Promise<void> {
  const inst = sessions.get(sessionId);

  if (inst) {
    inst.manualDisconnect = true;

    if (inst.sock) {
      const previousSock = inst.sock;
      inst.sock = undefined;
      previousSock.end(new Error(message));
    }

    clearSessionRestart(inst);
    inst.restartAttempt = 0;
    inst.manualDisconnect = false;
  }

  await rm(authDir(sessionId), { recursive: true, force: true });
  addRuntimeLog('warn', 'bot', `[${sessionId}] ${message}`);

  if (inst) {
    updateState(inst, {
      status: 'starting',
      statusCode: undefined,
      restartAttempt: 0,
      nextRestartAt: undefined,
      qr: undefined,
      qrDataUrl: undefined,
      pairingCode: undefined,
      phoneNumber: undefined,
      lastError: undefined
    });
  }
}

function clearSessionRestart(inst: SessionInstance): void {
  if (inst.restartTimer) {
    clearTimeout(inst.restartTimer);
    inst.restartTimer = undefined;
  }
}

function scheduleRestart(inst: SessionInstance, reason: string, statusCode?: number): void {
  if (inst.restartTimer || inst.isStarting || inst.manualDisconnect) return;

  inst.restartAttempt += 1;
  const delayMs = Math.min(30_000, 2_000 * inst.restartAttempt);
  const nextRestartAt = new Date(Date.now() + delayMs).toISOString();

  addRuntimeLog('warn', 'bot', `Auto-restart dijadwalkan [${inst.id}]`, {
    reason, statusCode, attempt: inst.restartAttempt, delayMs
  });

  updateState(inst, { restartAttempt: inst.restartAttempt, nextRestartAt });

  inst.restartTimer = setTimeout(() => {
    inst.restartTimer = undefined;
    addRuntimeLog('info', 'bot', `Auto-restart [${inst.id}]`, { attempt: inst.restartAttempt });
    void startSession(inst.id, inst.label);
  }, delayMs);
}

export async function startSession(sessionId: string, label: string): Promise<void> {
  let inst = sessions.get(sessionId);

  if (inst?.isStarting) {
    addRuntimeLog('info', 'bot', `Start [${sessionId}] diabaikan (sudah jalan)`);
    return;
  }

  if (!inst) {
    inst = {
      id: sessionId,
      label,
      sock: undefined,
      state: makeDefaultState(sessionId, label),
      isStarting: false,
      restartAttempt: 0,
      restartTimer: undefined,
      manualDisconnect: false
    };
    sessions.set(sessionId, inst);
  }

  inst.isStarting = true;
  inst.manualDisconnect = false;
  clearSessionRestart(inst);
  addRuntimeLog('info', 'bot', `Bot [${sessionId}] mulai dinyalakan`);
  updateState(inst, {
    status: 'starting',
    statusCode: undefined,
    restartAttempt: inst.restartAttempt,
    nextRestartAt: undefined,
    lastError: undefined
  });

  try {
    const { state, saveCreds } = await useMultiFileAuthState(authDir(sessionId));
    const { version } = await fetchLatestBaileysVersion();

    const settings = await getSettings();

    const waSock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      logger,
      printQRInTerminal: false,
      browser: [settings.botName, 'Chrome', '1.0.0']
    });

    inst.sock = waSock;
    inst.isStarting = false;
    addRuntimeLog('info', 'bot', `Socket [${sessionId}] dibuat, menunggu login`);
    updateState(inst, { status: 'connecting', statusCode: undefined });

    waSock.ev.on('creds.update', saveCreds);

    waSock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrcode.generate(qr, { small: true });
        const qrDataUrl = await QRCode.toDataURL(qr);
        addRuntimeLog('info', 'bot', `QR login [${sessionId}]`);
        updateState(inst!, {
          qr,
          qrDataUrl,
          pairingCode: undefined,
          phoneNumber: undefined
        });
      }

      if (connection === 'open') {
        inst!.restartAttempt = 0;
        inst!.manualDisconnect = false;
        clearSessionRestart(inst!);
        updateState(inst!, {
          status: 'open',
          statusCode: undefined,
          restartAttempt: 0,
          nextRestartAt: undefined,
          qr: undefined,
          qrDataUrl: undefined,
          pairingCode: undefined,
          lastError: undefined
        });
        addRuntimeLog('info', 'bot', `WhatsApp terhubung [${sessionId}]`);
        logger.info(`whatsapp connected [${sessionId}]`);
      }

      if (connection === 'close') {
        if (inst!.sock !== waSock) return;

        const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const errorMessage = lastDisconnect?.error?.message;

        inst!.sock = undefined;

        if (isLoggedOut) {
          await rm(authDir(sessionId), { recursive: true, force: true });
          addRuntimeLog('warn', 'bot', `Auth invalid [${sessionId}], direset`);
        }

        updateState(inst!, {
          status: 'close',
          statusCode,
          restartAttempt: inst!.restartAttempt,
          qr: undefined,
          qrDataUrl: undefined,
          lastError: errorMessage
        });

        addRuntimeLog('warn', 'bot', `WhatsApp terputus [${sessionId}]`, {
          statusCode, error: errorMessage
        });

        if (!inst!.manualDisconnect) {
          scheduleRestart(inst!, errorMessage ?? 'connection closed', statusCode);
        }
      }
    });

    waSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;

      for (const message of messages) {
        await handleIncomingMessage(waSock, message, sessionId);
      }
    });
  } catch (error) {
    inst.isStarting = false;
    const message = error instanceof Error ? error.message : 'Gagal start bot.';

    addRuntimeLog('error', 'bot', `Start [${sessionId}] gagal`, { error: message });
    updateState(inst, {
      status: 'close',
      statusCode: undefined,
      lastError: message
    });

    if (!inst.manualDisconnect) {
      scheduleRestart(inst, message);
    }
  }
}

export async function startAllSessions(): Promise<void> {
  const settings = await getSettings();

  for (const sessionConfig of settings.sessions) {
    if (sessionConfig.autoStart) {
      await startSession(sessionConfig.id, sessionConfig.label);
    }
  }
}

export async function startWhatsAppBot(): Promise<void> {
  await startAllSessions();
}
