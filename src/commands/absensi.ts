import { listAgenda } from '../services/agenda.service.js';
import { listAbsensi, recordAbsensi } from '../services/absensi.service.js';
import { formatDateTime } from '../utils/date.js';
import { getSenderName } from '../utils/message.js';
import type { BotCommand, CommandContext } from './types.js';

const usage = [
  '*Absensi Kegiatan*',
  '',
  'Command:',
  '/absensi list <id_agenda>',
  '/absensi hadir <id_agenda> [catatan]',
  '/absensi izin <id_agenda> [alasan]',
  '/absensi tidak <id_agenda> [alasan]',
  '',
  'Contoh:',
  '/absensi hadir 1',
  '/absensi izin 1 Ada acara keluarga'
].join('\n');

async function sendAbsensiList(ctx: CommandContext, agendaIdText?: string): Promise<void> {
  const agendaId = Number(agendaIdText);

  if (!Number.isInteger(agendaId) || agendaId < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: 'Format: /absensi list <id_agenda>' }, { quoted: ctx.message });
    return;
  }

  const entries = await listAbsensi(ctx.chatId, agendaId);

  if (entries.length === 0) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: `Belum ada absensi untuk agenda #${agendaId}.` },
      { quoted: ctx.message }
    );
    return;
  }

  const hadir = entries.filter((e) => e.status === 'hadir');
  const izin = entries.filter((e) => e.status === 'izin');
  const tidak = entries.filter((e) => e.status === 'tidak');

  const lines: string[] = [`*Absensi Agenda #${agendaId}*`, ''];

  if (hadir.length > 0) {
    lines.push(`✅ *Hadir (${hadir.length})*`);
    for (const entry of hadir) {
      const note = entry.note ? ` — ${entry.note}` : '';
      lines.push(`  • ${entry.senderName}${note}`);
    }
    lines.push('');
  }

  if (izin.length > 0) {
    lines.push(`📝 *Izin (${izin.length})*`);
    for (const entry of izin) {
      const note = entry.note ? ` — ${entry.note}` : '';
      lines.push(`  • ${entry.senderName}${note}`);
    }
    lines.push('');
  }

  if (tidak.length > 0) {
    lines.push(`❌ *Tidak hadir (${tidak.length})*`);
    for (const entry of tidak) {
      const note = entry.note ? ` — ${entry.note}` : '';
      lines.push(`  • ${entry.senderName}${note}`);
    }
    lines.push('');
  }

  lines.push(`Total: ${entries.length} orang`);

  await ctx.sock.sendMessage(ctx.chatId, { text: lines.join('\n') }, { quoted: ctx.message });
}

async function doRecord(
  ctx: CommandContext,
  status: 'hadir' | 'izin' | 'tidak',
  agendaIdText?: string,
  note?: string
): Promise<void> {
  const agendaId = Number(agendaIdText);

  if (!Number.isInteger(agendaId) || agendaId < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
    return;
  }

  const agendas = await listAgenda(ctx.chatId);
  const agenda = agendas.find((a) => a.id === agendaId);

  if (!agenda) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: `Agenda #${agendaId} tidak ditemukan atau sudah lewat.` },
      { quoted: ctx.message }
    );
    return;
  }

  const senderName = getSenderName(ctx.message);

  const record = await recordAbsensi({
    agendaId,
    chatId: ctx.chatId,
    senderId: ctx.senderId,
    senderName,
    status,
    note: note || undefined
  });

  const statusLabel =
    status === 'hadir' ? '✅ Hadir' : status === 'izin' ? '📝 Izin' : '❌ Tidak hadir';

  const lines = [
    `${statusLabel} — *${senderName}*`,
    `Agenda: #${agenda.id} ${agenda.title}`,
    `Waktu: ${formatDateTime(agenda.scheduledAt)}`
  ];

  if (record.note) {
    lines.push(`Catatan: ${record.note}`);
  }

  await ctx.sock.sendMessage(ctx.chatId, { text: lines.join('\n') }, { quoted: ctx.message });
}

export const absensiCommand: BotCommand = {
  name: 'absensi',
  aliases: ['absen'],
  description: 'Absensi untuk kegiatan/agenda.',
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command absensi hanya dipakai di grup.' },
        { quoted: ctx.message }
      );
      return;
    }

    const subcommand = ctx.args[0]?.toLowerCase();

    if (!subcommand || subcommand === 'help' || subcommand === 'bantuan') {
      await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
      return;
    }

    if (subcommand === 'list' || subcommand === 'daftar') {
      await sendAbsensiList(ctx, ctx.args[1]);
      return;
    }

    if (subcommand === 'hadir') {
      await doRecord(ctx, 'hadir', ctx.args[1], ctx.args.slice(2).join(' '));
      return;
    }

    if (subcommand === 'izin') {
      await doRecord(ctx, 'izin', ctx.args[1], ctx.args.slice(2).join(' '));
      return;
    }

    if (subcommand === 'tidak') {
      await doRecord(ctx, 'tidak', ctx.args[1], ctx.args.slice(2).join(' '));
      return;
    }

    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
  }
};
