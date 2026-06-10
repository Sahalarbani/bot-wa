import { downloadMediaMessage } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import type { BotCommand } from './types.js';

export const stickerCommand: BotCommand = {
  name: 'sticker',
  aliases: ['s', 'stiker'],
  description: 'Ubah gambar menjadi sticker.',
  async execute(ctx) {
    const msg = ctx.message.message;

    const imageMsg =
      msg?.imageMessage ??
      msg?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;

    if (!imageMsg) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Kirim atau reply gambar dengan caption /sticker' },
        { quoted: ctx.message }
      );
      return;
    }

    try {
      const downloadMsg = imageMsg === msg?.imageMessage
        ? ctx.message
        : {
            ...ctx.message,
            message: { imageMessage: imageMsg }
          };

      const buffer = await downloadMediaMessage(
        downloadMsg as Parameters<typeof downloadMediaMessage>[0],
        'buffer',
        {}
      );

      const webpBuffer = await sharp(buffer as Buffer)
        .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 80 })
        .toBuffer();

      await ctx.sock.sendMessage(
        ctx.chatId,
        {
          sticker: webpBuffer,
          mimetype: 'image/webp'
        },
        { quoted: ctx.message }
      );
    } catch {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Gagal membuat sticker. Coba gambar lain.' },
        { quoted: ctx.message }
      );
    }
  }
};
