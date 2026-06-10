import { getSettings } from '../services/settings.service.js';
import type { BotCommand } from './types.js';

export const menuCommand: BotCommand = {
  name: 'menu',
  aliases: ['help', 'bantuan'],
  description: 'Menampilkan daftar fitur bot.',
  async execute(ctx) {
    const settings = await getSettings();
    const prefix = settings.botPrefix;
    const text = [
      `*${settings.botName}*`,
      '',
      '📋 *Umum*',
      `${prefix}menu - Lihat menu bot`,
      `${prefix}ping - Cek bot aktif`,
      `${prefix}id - Info chat/grup lengkap`,
      '',
      '📅 *Agenda & Absensi*',
      `${prefix}agenda - Kelola agenda kegiatan`,
      `${prefix}absensi - Absensi kegiatan`,
      '',
      '📢 *Pengumuman*',
      `${prefix}pengumuman - Kelola pengumuman`,
      '',
      '👥 *Anggota*',
      `${prefix}anggota - Data anggota karang taruna`,
      '',
      '💰 *Kas*',
      `${prefix}kas - Keuangan sederhana`,
      '',
      '🛠️ *Tools*',
      `${prefix}sticker - Ubah gambar jadi sticker`,
      '',
      '🔒 *Admin Only*',
      `${prefix}broadcast - Broadcast ke semua grup`,
      `${prefix}tagall - Mention semua anggota grup`
    ].join('\n');

    await ctx.sock.sendMessage(ctx.chatId, { text }, { quoted: ctx.message });
  }
};
