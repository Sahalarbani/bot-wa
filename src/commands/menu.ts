import { env } from '../config/env.js';
import type { BotCommand } from './types.js';

export const menuCommand: BotCommand = {
  name: 'menu',
  aliases: ['help', 'bantuan'],
  description: 'Menampilkan daftar fitur bot.',
  async execute(ctx) {
    const prefix = env.botPrefix;
    const text = [
      `*${env.botName}*`,
      '',
      'Command awal:',
      `${prefix}menu - Lihat menu bot`,
      `${prefix}ping - Cek bot aktif`,
      `${prefix}id - Lihat ID chat/grup`,
      `${prefix}agenda - Kelola agenda kegiatan`,
      '',
      'Fitur berikutnya:',
      '- Absensi rapat/kegiatan',
      '- Pengumuman',
      '- Data anggota',
      '- Kas sederhana'
    ].join('\n');

    await ctx.sock.sendMessage(ctx.chatId, { text }, { quoted: ctx.message });
  }
};
