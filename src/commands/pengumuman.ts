import { addRuntimeLog } from '../lib/runtime-log.js';
import { addPengumuman, deletePengumuman, listPengumuman } from '../services/pengumuman.service.js';
import { formatDateTime } from '../utils/date.js';
import type { BotCommand, CommandContext } from './types.js';

const usage = [
  '*Pengumuman Karang Taruna*',
  '',
  'Command:',
  '/pengumuman list',
  '/pengumuman tambah Judul | Isi pengumuman lengkap',
  '/pengumuman hapus 1',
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
  const items = await listPengumuman(ctx.chatId);

  if (items.length === 0) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Belum ada pengumuman untuk grup ini.' },
      { quoted: ctx.message }
    );
    return;
  }

  const rows = items.slice(0, 10).map((item) => {
    return [
      `#${item.id} *${item.title}*`,
      item.body,
      `📅 ${formatDateTime(item.createdAt)}`
    ].join('\n');
  });

  await ctx.sock.sendMessage(
    ctx.chatId,
    { text: ['*Pengumuman Aktif*', '', ...rows].join('\n\n') },
    { quoted: ctx.message }
  );
}

async function addFromCommand(ctx: CommandContext, payload: string): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Tambah pengumuman hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const [title, ...bodyParts] = splitPayload(payload);
  const body = bodyParts.join(' | ');

  if (!title || !body) {
    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
    return;
  }

  const item = await addPengumuman({
    chatId: ctx.chatId,
    title,
    body,
    createdBy: ctx.senderId
  });

  addRuntimeLog('info', 'bot', 'Pengumuman dibuat', {
    id: item.id,
    chatId: ctx.chatId,
    title: item.title
  });

  await ctx.sock.sendMessage(
    ctx.chatId,
    {
      text: [
        '📢 *Pengumuman Baru*',
        '',
        `*${item.title}*`,
        item.body,
        '',
        `📅 ${formatDateTime(item.createdAt)}`
      ].join('\n')
    },
    { quoted: ctx.message }
  );
}

async function deleteFromCommand(ctx: CommandContext, idText?: string): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Hapus pengumuman hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const id = Number(idText);

  if (!Number.isInteger(id) || id < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: 'Format: /pengumuman hapus 1' }, { quoted: ctx.message });
    return;
  }

  const deleted = await deletePengumuman(ctx.chatId, id);

  if (!deleted) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: `Pengumuman #${id} tidak ditemukan.` },
      { quoted: ctx.message }
    );
    return;
  }

  addRuntimeLog('warn', 'bot', 'Pengumuman dihapus', { id, chatId: ctx.chatId });
  await ctx.sock.sendMessage(ctx.chatId, { text: `Pengumuman #${id} dihapus.` }, { quoted: ctx.message });
}

export const pengumumanCommand: BotCommand = {
  name: 'pengumuman',
  aliases: ['announce', 'info'],
  description: 'Kelola pengumuman grup.',
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command pengumuman hanya dipakai di grup.' },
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
