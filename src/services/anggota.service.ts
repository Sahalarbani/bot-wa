import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type AnggotaItem = {
  id: number;
  chatId: string;
  name: string;
  phone?: string;
  role?: string;
  createdBy: string;
  createdAt: string;
};

const ANGGOTA_FILE = 'data/anggota.json';

let writeQueue = Promise.resolve();

async function readDataFile(): Promise<AnggotaItem[]> {
  try {
    const raw = await readFile(ANGGOTA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as AnggotaItem[];

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function writeDataFile(items: AnggotaItem[]): Promise<void> {
  await mkdir(dirname(ANGGOTA_FILE), { recursive: true });
  await writeFile(ANGGOTA_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

function nextId(items: AnggotaItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export async function listAnggota(chatId: string): Promise<AnggotaItem[]> {
  const items = await readDataFile();

  return items
    .filter((item) => item.chatId === chatId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function addAnggota(
  input: Omit<AnggotaItem, 'id' | 'createdAt'>
): Promise<AnggotaItem> {
  return withWriteLock(async () => {
    const items = await readDataFile();
    const item: AnggotaItem = {
      ...input,
      id: nextId(items),
      createdAt: new Date().toISOString()
    };

    items.push(item);
    await writeDataFile(items);

    return item;
  });
}

export async function deleteAnggota(
  chatId: string,
  id: number
): Promise<AnggotaItem | undefined> {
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
