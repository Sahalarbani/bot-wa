import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type AbsensiEntry = {
  agendaId: number;
  chatId: string;
  senderId: string;
  senderName: string;
  status: 'hadir' | 'izin' | 'tidak';
  note?: string;
  createdAt: string;
};

const ABSENSI_FILE = 'data/absensi.json';

let writeQueue = Promise.resolve();

async function readFile_(): Promise<AbsensiEntry[]> {
  try {
    const raw = await readFile(ABSENSI_FILE, 'utf8');
    const parsed = JSON.parse(raw) as AbsensiEntry[];

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function writeFile_(items: AbsensiEntry[]): Promise<void> {
  await mkdir(dirname(ABSENSI_FILE), { recursive: true });
  await writeFile(ABSENSI_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

export async function recordAbsensi(
  entry: Omit<AbsensiEntry, 'createdAt'>
): Promise<AbsensiEntry> {
  return withWriteLock(async () => {
    const items = await readFile_();
    const existing = items.findIndex(
      (item) =>
        item.agendaId === entry.agendaId &&
        item.chatId === entry.chatId &&
        item.senderId === entry.senderId
    );

    const record: AbsensiEntry = {
      ...entry,
      createdAt: new Date().toISOString()
    };

    if (existing !== -1) {
      items[existing] = record;
    } else {
      items.push(record);
    }

    await writeFile_(items);

    return record;
  });
}

export async function listAbsensi(
  chatId: string,
  agendaId: number
): Promise<AbsensiEntry[]> {
  const items = await readFile_();

  return items
    .filter((item) => item.chatId === chatId && item.agendaId === agendaId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
