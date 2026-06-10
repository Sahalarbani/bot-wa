import { addRuntimeLog } from '../lib/runtime-log.js';
import type { BotCommand } from './types.js';

export const broadcastCommand: BotCommand = {
  name: 'broadcast',
  aliases: ['bc'],
  description: 'Broadcast pesan ke semua grup (owner only).',
  adminOnly: true,
  async execute(ctx) {
    const text = ctx.args.join(' ').trim();

    if (!text) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Format: /broadcast [isi pesan]\n\nPesan akan dikirim ke semua grup yang terdaftar.' },
        { quoted: ctx.message }
      );
      return;
    }

    const broadcastText = [
      '📢 *Broadcast*',
      '',
      text
    ].join('\n');

    let success = 0;
    let fail = 0;

    const groups = await ctx.sock.groupFetchAllParticipating();
    const groupIds = Object.keys(groups);

    for (const groupId of groupIds) {
      try {
        await ctx.sock.sendMessage(groupId, { text: broadcastText });
        success += 1;
      } catch {
        fail += 1;
      }
    }

    addRuntimeLog('info', 'bot', 'Broadcast terkirim', { success, fail, total: groupIds.length });

    await ctx.sock.sendMessage(
      ctx.chatId,
      {
        text: [
          '✅ Broadcast selesai.',
          '',
          `Berhasil: ${success} grup`,
          `Gagal: ${fail} grup`,
          `Total: ${groupIds.length} grup`
        ].join('\n')
      },
      { quoted: ctx.message }
    );
  }
};
