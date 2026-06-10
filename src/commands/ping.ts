import type { BotCommand } from './types.js';

export const pingCommand: BotCommand = {
  name: 'ping',
  description: 'Cek apakah bot aktif.',
  async execute(ctx) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Pong. Bot aktif.' },
      { quoted: ctx.message }
    );
  }
};
