import type { BotCommand } from './types.js';

export const idCommand: BotCommand = {
  name: 'id',
  description: 'Menampilkan ID chat atau grup.',
  async execute(ctx) {
    const text = [
      `Chat ID: ${ctx.chatId}`,
      `Sender ID: ${ctx.senderId}`,
      `Tipe: ${ctx.isGroup ? 'Grup' : 'Private'}`
    ].join('\n');

    await ctx.sock.sendMessage(ctx.chatId, { text }, { quoted: ctx.message });
  }
};
