import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  type WASocket,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import { EventEmitter } from 'node:events';
import { rm } from 'node:fs/promises';
import QRCode from 'qrcode';
import qrcode from 'qrcode-terminal';
import { Boom } from '@hapi/boom';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { addRuntimeLog } from '../lib/runtime-log.js';
import { handleIncomingMessage } from './handler.js';

export type BotConnectionState = {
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

let sock: WASocket | undefined;
let isStarting = false;
let restartTimer: NodeJS.Timeout | undefined;
let restartAttempt = 0;
let connectionState: BotConnectionState = {
  status: 'starting',
  restartAttempt: 0,
  updatedAt: new Date().toISOString()
};

export const botEvents = new EventEmitter();

function updateConnectionState(next: Partial<BotConnectionState>): void {
  connectionState = {
    ...connectionState,
    ...next,
    updatedAt: new Date().toISOString()
  };

  botEvents.emit('connection.update', getConnectionState());
}

export function getConnectionState(): BotConnectionState {
  return { ...connectionState };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function normalizePhoneNumber(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, '');

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

function isValidIndonesianPhoneNumber(phoneNumber: string): boolean {
  return /^62\d{8,13}$/.test(phoneNumber);
}

export async function requestPairingCode(phoneNumber: string): Promise<string> {
  const normalized = normalizePhoneNumber(phoneNumber);

  if (!normalized) {
    throw new Error('Nomor WhatsApp wajib diisi.');
  }

  if (!isValidIndonesianPhoneNumber(normalized)) {
    throw new Error('Format nomor harus nomor Indonesia dengan kode negara. Contoh: 6281234567890.');
  }

  if (connectionState.status === 'open') {
    throw new Error('Bot sudah terhubung. Pairing code tidak diperlukan.');
  }

  await resetLoginSession('Pairing code diminta, session login dibuat ulang');
  await startWhatsAppBot();
  await sleep(1_500);

  if (!sock) {
    throw new Error('Socket WhatsApp belum siap. Tunggu sebentar lalu coba lagi.');
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const code = await sock.requestPairingCode(normalized);

      addRuntimeLog('info', 'bot', 'Pairing code dibuat', { phoneNumber: normalized, attempt });
      updateConnectionState({
        pairingCode: code,
        phoneNumber: normalized
      });

      return code;
    } catch (error) {
      lastError = error;
      addRuntimeLog('warn', 'bot', 'Gagal membuat pairing code, mencoba ulang', {
        phoneNumber: normalized,
        attempt,
        error: error instanceof Error ? error.message : String(error)
      });
      await sleep(1_000);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gagal meminta pairing code.');
}

export async function refreshLoginQr(): Promise<BotConnectionState> {
  if (connectionState.status === 'open') {
    return getConnectionState();
  }

  await resetLoginSession('Session login direset untuk refresh QR');
  await startWhatsAppBot();

  return getConnectionState();
}

async function resetLoginSession(message: string): Promise<void> {
  const previousSock = sock;

  if (previousSock) {
    sock = undefined;
    previousSock.end(new Error(message));
  }

  clearScheduledRestart();
  restartAttempt = 0;
  await rm(env.authDir, { recursive: true, force: true });
  addRuntimeLog('warn', 'bot', message);
  updateConnectionState({
    status: 'starting',
    statusCode: undefined,
    restartAttempt,
    nextRestartAt: undefined,
    qr: undefined,
    qrDataUrl: undefined,
    pairingCode: undefined,
    phoneNumber: undefined,
    lastError: undefined
  });
}

function clearScheduledRestart(): void {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = undefined;
  }
}

function scheduleRestart(reason: string, statusCode?: number): void {
  if (restartTimer || isStarting) {
    return;
  }

  restartAttempt += 1;
  const delayMs = Math.min(30_000, 2_000 * restartAttempt);
  const nextRestartAt = new Date(Date.now() + delayMs).toISOString();

  addRuntimeLog('warn', 'bot', 'Auto-restart dijadwalkan', {
    reason,
    statusCode,
    restartAttempt,
    delayMs
  });

  updateConnectionState({
    restartAttempt,
    nextRestartAt
  });

  restartTimer = setTimeout(() => {
    restartTimer = undefined;
    addRuntimeLog('info', 'bot', 'Auto-restart bot dimulai', { restartAttempt });
    void startWhatsAppBot();
  }, delayMs);
}

export async function startWhatsAppBot(): Promise<void> {
  if (isStarting) {
    addRuntimeLog('info', 'bot', 'Start bot diabaikan karena proses start masih berjalan');
    return;
  }

  isStarting = true;
  clearScheduledRestart();
  addRuntimeLog('info', 'bot', 'Bot WhatsApp mulai dinyalakan');
  updateConnectionState({
    status: 'starting',
    statusCode: undefined,
    restartAttempt,
    nextRestartAt: undefined,
    lastError: undefined
  });

  try {
    const { state, saveCreds } = await useMultiFileAuthState(env.authDir);
    const { version } = await fetchLatestBaileysVersion();

    const waSock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      logger,
      printQRInTerminal: false,
      browser: [env.botName, 'Chrome', '1.0.0']
    });

    sock = waSock;
    isStarting = false;
    addRuntimeLog('info', 'bot', 'Socket WhatsApp dibuat, menunggu login');
    updateConnectionState({
      status: 'connecting',
      statusCode: undefined
    });

    waSock.ev.on('creds.update', saveCreds);

    waSock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        qrcode.generate(qr, { small: true });
        const qrDataUrl = await QRCode.toDataURL(qr);
        addRuntimeLog('info', 'bot', 'QR login baru diterima');
        updateConnectionState({
          qr,
          qrDataUrl,
          pairingCode: undefined,
          phoneNumber: undefined
        });
      }

      if (connection === 'open') {
        restartAttempt = 0;
        clearScheduledRestart();
        updateConnectionState({
          status: 'open',
          statusCode: undefined,
          restartAttempt,
          nextRestartAt: undefined,
          qr: undefined,
          qrDataUrl: undefined,
          pairingCode: undefined,
          phoneNumber: undefined,
          lastError: undefined
        });
        addRuntimeLog('info', 'bot', 'WhatsApp terhubung');
        logger.info('whatsapp connected');
      }

      if (connection === 'close') {
        if (sock !== waSock) {
          return;
        }

        const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const shouldReconnect = true;
        const errorMessage = lastDisconnect?.error?.message;

        sock = undefined;
        if (isLoggedOut) {
          await rm(env.authDir, { recursive: true, force: true });
          addRuntimeLog('warn', 'bot', 'Session auth invalid, auth direset otomatis');
        }

        updateConnectionState({
          status: 'close',
          statusCode,
          restartAttempt,
          qr: undefined,
          qrDataUrl: undefined,
          lastError: errorMessage
        });

        addRuntimeLog('warn', 'bot', 'WhatsApp terputus', {
          statusCode,
          shouldReconnect,
          error: errorMessage
        });
        logger.warn({ statusCode, shouldReconnect }, 'whatsapp disconnected');

        if (shouldReconnect) {
          scheduleRestart(errorMessage ?? 'connection closed', statusCode);
        }
      }
    });

    waSock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') {
        return;
      }

      for (const message of messages) {
        await handleIncomingMessage(waSock, message);
      }
    });
  } catch (error) {
    isStarting = false;
    const message = error instanceof Error ? error.message : 'Gagal start bot.';

    addRuntimeLog('error', 'bot', 'Start bot gagal', { error: message });
    updateConnectionState({
      status: 'close',
      statusCode: undefined,
      lastError: message
    });
    scheduleRestart(message);
  }
}
