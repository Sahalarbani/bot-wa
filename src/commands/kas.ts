import { addRuntimeLog } from '../lib/runtime-log.js';
import { addKasEntry, deleteKasEntry, formatRupiah, getKasSummary } from '../services/kas.service.js';
import { formatDateTime } from '../utils/date.js';
import type { BotCommand, CommandContext } from './types.js';

const usage = [
  '*Kas Karang Taruna*',
  '',
  'Command:',
  '/kas saldo',
  '/kas list',
  '/kas masuk 50000 | Iuran bulanan Budi',
  '/kas keluar 25000 | Beli air minum rapat',
  '/kas hapus 1',
  '',
  'Catatan: masuk, keluar, dan hapus hanya untuk owner bot.'
].join('\n');

function parseAmount(text: string): number | undefined {
  const cleaned = text.replace(/[.,\s]/g, '');
  const amount = Number(cleaned);

  if (!Number.isFinite(amount) || amount <= 0) {
    return undefined;
  }

  return amount;
}

function splitPayload(value: string): string[] {
  return value
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean);
}

async function sendSaldo(ctx: CommandContext): Promise<void> {
  const { totalMasuk, totalKeluar, saldo } = await getKasSummary(ctx.chatId);

  const text = [
    '*💰 Saldo Kas*',
    '',
    `Pemasukan: ${formatRupiah(totalMasuk)}`,
    `Pengeluaran: ${formatRupiah(totalKeluar)}`,
    `*Saldo: ${formatRupiah(saldo)}*`
  ].join('\n');

  await ctx.sock.sendMessage(ctx.chatId, { text }, { quoted: ctx.message });
}

async function sendList(ctx: CommandContext): Promise<void> {
  const { entries, totalMasuk, totalKeluar, saldo } = await getKasSummary(ctx.chatId);

  if (entries.length === 0) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Belum ada transaksi kas untuk grup ini.' },
      { quoted: ctx.message }
    );
    return;
  }

  const rows = entries.slice(-15).map((entry) => {
    const icon = entry.type === 'masuk' ? '📥' : '📤';
    const sign = entry.type === 'masuk' ? '+' : '-';

    return `${icon} #${entry.id} ${sign}${formatRupiah(entry.amount)}\n  ${entry.description}\n  📅 ${formatDateTime(entry.createdAt)}`;
  });

  const footer = [
    '',
    `Pemasukan: ${formatRupiah(totalMasuk)}`,
    `Pengeluaran: ${formatRupiah(totalKeluar)}`,
    `*Saldo: ${formatRupiah(saldo)}*`
  ].join('\n');

  await ctx.sock.sendMessage(
    ctx.chatId,
    { text: ['*Riwayat Kas*', '', ...rows, footer].join('\n\n') },
    { quoted: ctx.message }
  );
}

async function addEntry(
  ctx: CommandContext,
  type: 'masuk' | 'keluar',
  payload: string
): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Kelola kas hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const [amountText, ...descParts] = splitPayload(payload);
  const amount = amountText ? parseAmount(amountText) : undefined;
  const description = descParts.join(' | ');

  if (!amount || !description) {
    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
    return;
  }

  const entry = await addKasEntry({
    chatId: ctx.chatId,
    type,
    amount,
    description,
    createdBy: ctx.senderId
  });

  const icon = type === 'masuk' ? '📥' : '📤';
  const label = type === 'masuk' ? 'Pemasukan' : 'Pengeluaran';

  addRuntimeLog('info', 'bot', `Kas ${type} dicatat`, {
    id: entry.id,
    chatId: ctx.chatId,
    amount: entry.amount
  });

  await ctx.sock.sendMessage(
    ctx.chatId,
    {
      text: [
        `${icon} *${label} Dicatat*`,
        '',
        `#${entry.id} ${formatRupiah(entry.amount)}`,
        entry.description,
        `📅 ${formatDateTime(entry.createdAt)}`
      ].join('\n')
    },
    { quoted: ctx.message }
  );
}

async function deleteEntry(ctx: CommandContext, idText?: string): Promise<void> {
  if (!ctx.isOwner) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: 'Hapus kas hanya untuk owner bot.' },
      { quoted: ctx.message }
    );
    return;
  }

  const id = Number(idText);

  if (!Number.isInteger(id) || id < 1) {
    await ctx.sock.sendMessage(ctx.chatId, { text: 'Format: /kas hapus 1' }, { quoted: ctx.message });
    return;
  }

  const deleted = await deleteKasEntry(ctx.chatId, id);

  if (!deleted) {
    await ctx.sock.sendMessage(
      ctx.chatId,
      { text: `Transaksi #${id} tidak ditemukan.` },
      { quoted: ctx.message }
    );
    return;
  }

  addRuntimeLog('warn', 'bot', 'Kas dihapus', { id, chatId: ctx.chatId });
  await ctx.sock.sendMessage(
    ctx.chatId,
    { text: `Transaksi #${id} (${formatRupiah(deleted.amount)}) dihapus.` },
    { quoted: ctx.message }
  );
}

export const kasCommand: BotCommand = {
  name: 'kas',
  aliases: ['keuangan', 'treasury'],
  description: 'Kelola kas/keuangan sederhana.',
  async execute(ctx) {
    if (!ctx.isGroup) {
      await ctx.sock.sendMessage(
        ctx.chatId,
        { text: 'Command kas hanya dipakai di grup.' },
        { quoted: ctx.message }
      );
      return;
    }

    const subcommand = ctx.args[0]?.toLowerCase();

    if (!subcommand || subcommand === 'help' || subcommand === 'bantuan') {
      await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
      return;
    }

    if (subcommand === 'saldo' || subcommand === 'balance') {
      await sendSaldo(ctx);
      return;
    }

    if (subcommand === 'list' || subcommand === 'daftar' || subcommand === 'riwayat') {
      await sendList(ctx);
      return;
    }

    if (subcommand === 'masuk') {
      const payload = ctx.args.slice(1).join(' ');
      await addEntry(ctx, 'masuk', payload);
      return;
    }

    if (subcommand === 'keluar') {
      const payload = ctx.args.slice(1).join(' ');
      await addEntry(ctx, 'keluar', payload);
      return;
    }

    if (subcommand === 'hapus') {
      await deleteEntry(ctx, ctx.args[1]);
      return;
    }

    await ctx.sock.sendMessage(ctx.chatId, { text: usage }, { quoted: ctx.message });
  }
};
