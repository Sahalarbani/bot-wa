import { addRuntimeLog } from '../lib/runtime-log.js';
import { addAnggota, deleteAnggota, listAnggota } from '../services/anggota.service.js';
import type { BotCommand, CommandContext } from './types.js';

const usage = [
  '*Data Anggota Karang Taruna*',
  '',
  'Command:',
  '/anggota list',
  '/anggota tambah Nama | 08xxxx | Jabatan',
  '/anggota hapus 1',
  '',
  'Contoh:',
  '/anggota tambah Budi Santoso | 081234567890 | Ketua',
  '/anggota tambah Siti Rahayu | 089876543210',
  '',
  'Catatan: tambah dan hapus hanya untuk owner bot.'
].join('\n');

function splitPayload(value: string): string[] {
  return value
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
}

async function sendList(ctx: CommandContext): Promise<void> {
  const items = await listAnggota(ctx.chatId);

  if (items.length === 0) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Belum ada data anggota untuk grup ini.' },
      { quoted: ctx.message }
    );
    return;
  }

  const rows = items.map((item) => {
    const parts = [`#${item.id} *${item.name}*`];

    if (item.role) {
      parts.push(`  Jabatan: ${item.role}`);
    }

    if (item.phone) {
      parts.push(`  HP: ${item.phone}`);
    }

    return parts.join('\n');
  });

  const text = [
    `*Data Anggota (${items.length} orang)*`,
    '',
    ...rows
  ].join('\n\n');

  await ctx.sock.sendMessage(ctx.chatId, { text }, { quoted: ctx.message });
}

async function addFromCommand(ctx: CommandContext, payload: string): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Tambah anggota hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const [name, phone, role] = splitPayload(payload);

  if (!name) {
    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
    return;
  }

  const item = await addAnggota({
    chatId: ctx.chatId,
    name,
    phone: phone || undefined,
    role: role || undefined,
    createdBy: ctx.senderId
  });

  addRuntimeLog('info', 'bot', 'Anggota ditambahkan', {
    id: item.id,
    chatId: ctx.chatId,
    name: item.name
  });

  const lines = [
    'Anggota ditambahkan.',
    '',
    `#${item.id} *${item.name}*`
  ];

  if (item.role) {
    lines.push(`Jabatan: ${item.role}`);
  }

  if (item.phone) {
    lines.push(`HP: ${item.phone}`);
  }

  await ctx.sock.sendMessage(ctx.chatId, { text: lines.join('\n') }, { quoted: ctx.message });
}

async function deleteFromCommand(ctx: CommandContext, idText?: string): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Hapus anggota hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const id = Number(idText);

  if (!Number.isInteger(id) || id < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: 'Format: /anggota hapus 1' }, { quoted: ctx.message });
    return;
  }

  const deleted = await deleteAnggota(ctx.chatId, id);

  if (!deleted) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: `Anggota #${id} tidak ditemukan.` },
      { quoted: ctx.message }
    );
    return;
  }

  addRuntimeLog('warn', 'bot', 'Anggota dihapus', { id, chatId: ctx.chatId, name: deleted.name });
  await ctx.sock.sendMessage(ctx.chatId, { text: `Anggota #${id} (${deleted.name}) dihapus.` }, { quoted: ctx.message });
}

export const anggotaCommand: BotCommand = {
  name: 'anggota',
  aliases: ['member', 'anggotaku'],
  description: 'Kelola data anggota karang taruna.',
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command anggota hanya dipakai di grup.' },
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
      await sendList(ctx);
      return;
    }

    if (subcommand === 'tambah') {
      const payload = ctx.args.slice(1).join(' ');
      await addFromCommand(ctx, payload);
      return;
    }

    if (subcommand === 'hapus') {
      await deleteFromCommand(ctx, ctx.args[1]);
      return;
    }

    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
  }
};
