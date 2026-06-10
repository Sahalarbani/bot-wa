import type { WASocket, WAMessage } from '@whiskeysockets/baileys';
import { env } from '../config/env.js';
import { findCommand } from '../commands/index.js';
import { logger } from '../lib/logger.js';
import { getMessageText, getSenderId } from '../utils/message.js';

const lastCommandAt = new Map<string, number>();

function isGroupAllowed(chatId: string): boolean {
  if (env.allowedGroupIds.length === 0) {
    return true;
  }

  return env.allowedGroupIds.includes(chatId);
}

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
  if (max <= min) {
    return min;
  }

  return Math.floor(Math.random() * (max - min + 1)) + min;
}

async function showTyping(sock: WASocket, chatId: string): Promise<void> {
  if (!env.typingIndicator) {
    return;
  }

  try {
    await sock.sendPresenceUpdate('composing', chatId);
  } catch (error) {
    logger.warn({ error, chatId }, 'failed to send composing presence');
  }

  await sleep(randomBetween(env.typingDelayMinMs, env.typingDelayMaxMs));
}

async function stopTyping(sock: WASocket, chatId: string): Promise<void> {
  if (!env.typingIndicator) {
    return;
  }

  try {
    await sock.sendPresenceUpdate('paused', chatId);
  } catch (error) {
    logger.warn({ error, chatId }, 'failed to send paused presence');
  }
}

function isCoolingDown(chatId: string, senderId: string): boolean {
  if (env.commandCooldownMs === 0) {
    return false;
  }

  const key = `${chatId}:${senderId}`;
  const now = Date.now();
  const previous = lastCommandAt.get(key) ?? 0;

  if (now - previous < env.commandCooldownMs) {
    return true;
  }

  lastCommandAt.set(key, now);
  return false;
}

export async function handleIncomingMessage(sock: WASocket, message: WAMessage): Promise<void> {
  if (!message.message || message.key.fromMe) {
    return;
  }

  const chatId = message.key.remoteJid;

  if (!chatId) {
    return;
  }

  const isGroup = chatId.endsWith('@g.us');

  if (isGroup && !isGroupAllowed(chatId)) {
    return;
  }

  const body = getMessageText(message).trim();

  if (!body.startsWith(env.botPrefix)) {
    return;
  }

  const withoutPrefix = body.slice(env.botPrefix.length).trim();
  const [commandName, ...args] = withoutPrefix.split(/\s+/);

  if (!commandName) {
    return;
  }

  const command = findCommand(commandName);

  if (!command) {
    return;
  }

  const senderId = getSenderId(message);

  if (isCoolingDown(chatId, senderId)) {
    return;
  }

  const isOwner = env.ownerNumbers.includes(normalizePhone(senderId));

  if (command.adminOnly && !isOwner) {
    try {
      await showTyping(sock, chatId);
      await sock.sendMessage(chatId, { text: 'Command ini khusus admin bot.' }, { quoted: message });
    } finally {
      await stopTyping(sock, chatId);
    }

    return;
  }

  try {
    await showTyping(sock, chatId);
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
    await stopTyping(sock, chatId);
  }
}
