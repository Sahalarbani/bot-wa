import type { WASocket, WAMessage } from '@whiskeysockets/baileys';
import { findCommand } from '../commands/index.js';
import { logger } from '../lib/logger.js';
import { getMessageText, getSenderId } from '../utils/message.js';
import { getSettings } from '../services/settings.service.js';

const lastCommandAt = new Map<string, number>();

function normalizePhone(jid: string): string {
  const digits = (jid.split('@')[0] ?? jid).replace(/\D/g, '');

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function randomBetween(min: number, max: number): number {
  if (max <= min) return min;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function showTyping(
  sock: WASocket,
  chatId: string,
  settings: { typingIndicator: boolean; typingDelayMinMs: number; typingDelayMaxMs: number }
): Promise<void> {
  if (!settings.typingIndicator) return;

  try {
    await sock.sendPresenceUpdate('composing', chatId);
  } catch (error) {
    logger.warn({ error, chatId }, 'failed to send composing presence');
  }

  await sleep(randomBetween(settings.typingDelayMinMs, settings.typingDelayMaxMs));
}

async function stopTyping(
  sock: WASocket,
  chatId: string,
  settings: { typingIndicator: boolean }
): Promise<void> {
  if (!settings.typingIndicator) return;

  try {
    await sock.sendPresenceUpdate('paused', chatId);
  } catch (error) {
    logger.warn({ error, chatId }, 'failed to send paused presence');
  }
}

function isCoolingDown(chatId: string, senderId: string, cooldownMs: number): boolean {
  if (cooldownMs === 0) return false;

  const key = `${chatId}:${senderId}`;
  const now = Date.now();
  const previous = lastCommandAt.get(key) ?? 0;

  if (now - previous < cooldownMs) return true;

  lastCommandAt.set(key, now);
  return false;
}

export async function handleIncomingMessage(
  sock: WASocket,
  message: WAMessage,
  _sessionId?: string
): Promise<void> {
  if (!message.message || message.key.fromMe) return;

  const chatId = message.key.remoteJid;
  if (!chatId) return;

  const settings = await getSettings();

  const isGroup = chatId.endsWith('@g.us');

  if (isGroup && settings.allowedGroupIds.length > 0 && !settings.allowedGroupIds.includes(chatId)) {
    return;
  }

  const body = getMessageText(message).trim();

  if (!body.startsWith(settings.botPrefix)) return;

  const withoutPrefix = body.slice(settings.botPrefix.length).trim();
  const [commandName, ...args] = withoutPrefix.split(/\s+/);
  if (!commandName) return;

  const command = findCommand(commandName);
  if (!command) return;

  const senderId = getSenderId(message);

  if (isCoolingDown(chatId, senderId, settings.commandCooldownMs)) return;

  const isOwner = settings.ownerNumbers.includes(normalizePhone(senderId));

  if (command.adminOnly && !isOwner) {
    try {
      await showTyping(sock, chatId, settings);
      await sock.sendMessage(chatId, { text: 'Command ini khusus admin bot.' }, { quoted: message });
    } finally {
      await stopTyping(sock, chatId, settings);
    }
    return;
  }

  try {
    await showTyping(sock, chatId, settings);
    await command.execute({
      sock,
      message,
      chatId,
      senderId,
      body,
      args,
      isGroup,
      isOwner
    });
  } catch (error) {
    logger.error({ error, command: command.name }, 'command failed');
    await sock.sendMessage(chatId, { text: 'Maaf, command sedang error.' }, { quoted: message });
  } finally {
    await stopTyping(sock, chatId, settings);
  }
}
