import type { BotCommand } from './types.js';

export const idCommand: BotCommand = {
  name: 'id',
  description: 'Menampilkan ID chat, grup, dan info lengkap.',
  async execute(ctx) {
    const lines = [
      '*📋 Info Chat*',
      '',
      `Chat ID: \`${ctx.chatId}\``,
      `Sender ID: \`${ctx.senderId}\``,
      `Tipe: ${ctx.isGroup ? 'Grup' : 'Private'}`,
      `Owner: ${ctx.isOwner ? 'Ya ✅' : 'Tidak'}`
    ];

    if (ctx.isGroup) {
      try {
        const metadata = await ctx.sock.groupMetadata(ctx.chatId);
        lines.push('');
        lines.push('*👥 Info Grup*');
        lines.push(`Nama: ${metadata.subject}`);
        lines.push(`Anggota: ${metadata.participants.length} orang`);
        lines.push(`Dibuat: ${metadata.creation ? new Date(metadata.creation * 1000).toLocaleDateString('id-ID') : '-'}`);

        const admins = metadata.participants
          .filter((p) => p.admin === 'admin' || p.admin === 'superadmin')
          .map((p) => p.id.split('@')[0]);

        if (admins.length > 0) {
          lines.push(`Admin: ${admins.slice(0, 5).join(', ')}${admins.length > 5 ? ` +${admins.length - 5}` : ''}`);
        }
      } catch {
        lines.push('');
        lines.push('_(Gagal mengambil info grup)_');
      }
    }

    lines.push('');
    lines.push('_Copy Chat ID di atas untuk dipakai di dashboard web._');

    await ctx.sock.sendMessage(ctx.chatId, { text: lines.join('\n') }, { quoted: ctx.message });
  }
};
