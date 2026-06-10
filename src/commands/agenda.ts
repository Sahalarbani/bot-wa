import { addRuntimeLog } from '../lib/runtime-log.js';
import { addAgenda, deleteAgenda, listAgenda } from '../services/agenda.service.js';
import { formatDateTime, parseLocalDateTime } from '../utils/date.js';
import type { BotCommand, CommandContext } from './types.js';

const usage = [
  '*Agenda Karang Taruna*',
  '',
  'Command:',
  '/agenda list',
  '/agenda tambah 2026-06-15 19:30 | Rapat koordinasi | Balai RW | Bahas kerja bakti',
  '/agenda hapus 1',
  '',
  'Catatan: tambah dan hapus hanya untuk owner bot.'
].join('\n');

function requireOwner(ctx: CommandContext): boolean {
  return ctx.isOwner;
}

function splitPayload(value: string): string[] {
  return value
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
}

async function sendAgendaList(ctx: CommandContext): Promise<void> {
  const items = await listAgenda(ctx.chatId);

  if (items.length === 0) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Belum ada agenda aktif untuk grup ini.' },
      { quoted: ctx.message }
    );
    return;
  }

  const rows = items.slice(0, 10).map((item) => {
    const lines = [
      `#${item.id} *${item.title}*`,
      `Waktu: ${formatDateTime(item.scheduledAt)}`
    ];

    if (item.location) {
      lines.push(`Lokasi: ${item.location}`);
    }

    if (item.note) {
      lines.push(`Catatan: ${item.note}`);
    }

    return lines.join('\n');
  });

  await ctx.sock.sendMessage(
    ctx.chatId,
    { text: ['*Agenda Aktif*', '', ...rows].join('\n\n') },
    { quoted: ctx.message }
  );
}

async function addAgendaFromCommand(ctx: CommandContext, payload: string): Promise<void> {
  if (!requireOwner(ctx)) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Tambah agenda hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const [dateText, title, location, note] = splitPayload(payload);
  const date = dateText ? parseLocalDateTime(dateText) : undefined;

  if (!date || !title) {
    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
    return;
  }

  const agenda = await addAgenda({
    chatId: ctx.chatId,
    title,
    scheduledAt: date.toISOString(),
    location,
    note,
    createdBy: ctx.senderId
  });

  addRuntimeLog('info', 'bot', 'Agenda dibuat', {
    id: agenda.id,
    chatId: ctx.chatId,
    title: agenda.title
  });

  await ctx.sock.sendMessage(
    ctx.chatId,
    {
      text: [
        'Agenda ditambahkan.',
        '',
        `#${agenda.id} *${agenda.title}*`,
        `Waktu: ${formatDateTime(agenda.scheduledAt)}`,
        agenda.location ? `Lokasi: ${agenda.location}` : undefined,
        agenda.note ? `Catatan: ${agenda.note}` : undefined
      ]
        .filter(Boolean)
        .join('\n')
    },
    { quoted: ctx.message }
  );
}

async function deleteAgendaFromCommand(ctx: CommandContext, idText?: string): Promise<void> {
  if (!requireOwner(ctx)) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Hapus agenda hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const id = Number(idText);

  if (!Number.isInteger(id) || id < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: 'Format: /agenda hapus 1' }, { quoted: ctx.message });
    return;
  }

  const deleted = await deleteAgenda(ctx.chatId, id);

  if (!deleted) {
    await ctx.sock.sendMessage(ctx.chatId, { text: `Agenda #${id} tidak ditemukan.` }, { quoted: ctx.message });
    return;
  }

  addRuntimeLog('warn', 'bot', 'Agenda dihapus', { id, chatId: ctx.chatId });
  await ctx.sock.sendMessage(ctx.chatId, { text: `Agenda #${id} dihapus.` }, { quoted: ctx.message });
}

export const agendaCommand: BotCommand = {
  name: 'agenda',
  aliases: ['jadwal'],
  description: 'Kelola agenda kegiatan grup.',
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command agenda hanya dipakai di grup.' },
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
      await sendAgendaList(ctx);
      return;
    }

    if (subcommand === 'tambah') {
      const payload = ctx.args.slice(1).join(' ');
      await addAgendaFromCommand(ctx, payload);
      return;
    }

    if (subcommand === 'hapus') {
      await deleteAgendaFromCommand(ctx, ctx.args[1]);
      return;
    }

    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
  }
};
