import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type KasEntry = {
  id: number;
  chatId: string;
  type: 'masuk' | 'keluar';
  amount: number;
  description: string;
  createdBy: string;
  createdAt: string;
};

const KAS_FILE = 'data/kas.json';

let writeQueue = Promise.resolve();

async function readDataFile(): Promise<KasEntry[]> {
  try {
    const raw = await readFile(KAS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as KasEntry[];

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function writeDataFile(items: KasEntry[]): Promise<void> {
  await mkdir(dirname(KAS_FILE), { recursive: true });
  await writeFile(KAS_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

function nextId(items: KasEntry[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);
}

export async function listKas(chatId: string): Promise<KasEntry[]> {
  const items = await readDataFile();

  return items
    .filter((item) => item.chatId === chatId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getKasSummary(
  chatId: string
): Promise<{ entries: KasEntry[]; totalMasuk: number; totalKeluar: number; saldo: number }> {
  const entries = await listKas(chatId);
  let totalMasuk = 0;
  let totalKeluar = 0;

  for (const entry of entries) {
    if (entry.type === 'masuk') {
      totalMasuk += entry.amount;
    } else {
      totalKeluar += entry.amount;
    }
  }

  return {
    entries,
    totalMasuk,
    totalKeluar,
    saldo: totalMasuk - totalKeluar
  };
}

export async function addKasEntry(
  input: Omit<KasEntry, 'id' | 'createdAt'>
): Promise<KasEntry> {
  return withWriteLock(async () => {
    const items = await readDataFile();
    const item: KasEntry = {
      ...input,
      id: nextId(items),
      createdAt: new Date().toISOString()
    };

    items.push(item);
    await writeDataFile(items);

    return item;
  });
}

export async function deleteKasEntry(
  chatId: string,
  id: number
): Promise<KasEntry | undefined> {
  return withWriteLock(async () => {
    const items = await readDataFile();
    const index = items.findIndex((item) => item.chatId === chatId && item.id === id);

    if (index === -1) {
      return undefined;
    }

    const [deleted] = items.splice(index, 1);
    await writeDataFile(items);

    return deleted;
  });
}
