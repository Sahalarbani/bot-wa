import type { BotCommand } from './types.js';

export const tagallCommand: BotCommand = {
  name: 'tagall',
  aliases: ['semua', 'everyone'],
  description: 'Mention semua anggota grup (owner only).',
  adminOnly: true,
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command ini hanya bisa dipakai di grup.' },
        { quoted: ctx.message }
      );
      return;
    }

    const customMessage = ctx.args.join(' ').trim();

    try {
      const metadata = await ctx.sock.groupMetadata(ctx.chatId);
      const mentions = metadata.participants.map((p) => p.id);
      const names = metadata.participants.map((p) => `@${p.id.split('@')[0]}`);

      const text = [
        '📣 *Tag All*',
        customMessage ? '' : undefined,
        customMessage || undefined,
        '',
        names.join(' ')
      ]
        .filter((line) => line !== undefined)
        .join('\n');

      await ctx.sock.sendMessage(
        ctx.chatId,
        { text, mentions },
        { quoted: ctx.message }
      );
    } catch {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Gagal mengambil data anggota grup.' },
        { quoted: ctx.message }
      );
    }
  }
};
