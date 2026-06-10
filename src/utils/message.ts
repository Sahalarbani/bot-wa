import { getContentType, jidNormalizedUser, type WAMessage } from '@whiskeysockets/baileys';

export function getMessageText(message: WAMessage): string {
  const content = message.message;

  if (!content) {
    return '';
  }

  const type = getContentType(content);

  if (!type) {
    return '';
  }

  if (type === 'conversation') {
    return content.conversation ?? '';
  }

  if (type === 'extendedTextMessage') {
    return content.extendedTextMessage?.text ?? '';
  }

  if (type === 'imageMessage') {
    return content.imageMessage?.caption ?? '';
  }

  if (type === 'videoMessage') {
    return content.videoMessage?.caption ?? '';
  }

  return '';
}

export function getSenderId(message: WAMessage): string {
  const participant = message.key.participant;
  const remoteJid = message.key.remoteJid;

  return jidNormalizedUser(participant ?? remoteJid ?? '');
}

export function getSenderName(message: WAMessage): string {
  const pushName = message.pushName;

  if (pushName) {
    return pushName;
  }

  const senderId = getSenderId(message);
  const digits = senderId.split('@')[0] ?? senderId;

  return digits;
}
