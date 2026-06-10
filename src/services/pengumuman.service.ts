import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type PengumumanItem = {
  id: number;
  chatId: string;
  title: string;
  body: string;
  createdBy: string;
  createdAt: string;
};

const PENGUMUMAN_FILE = 'data/pengumuman.json';

let writeQueue = Promise.resolve();

async function readDataFile(): Promise<PengumumanItem[]> {
  try {
    const raw = await readFile(PENGUMUMAN_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PengumumanItem[];

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function writeDataFile(items: PengumumanItem[]): Promise<void> {
  await mkdir(dirname(PENGUMUMAN_FILE), { recursive: true });
  await writeFile(PENGUMUMAN_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

function nextId(items: PengumumanItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export async function listPengumuman(chatId: string): Promise<PengumumanItem[]> {
  const items = await readDataFile();

  return items
    .filter((item) => item.chatId === chatId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addPengumuman(
  input: Omit<PengumumanItem, 'id' | 'createdAt'>
): Promise<PengumumanItem> {
  return withWriteLock(async () => {
    const items = await readDataFile();
    const item: PengumumanItem = {
      ...input,
      id: nextId(items),
      createdAt: new Date().toISOString()
    };

    items.push(item);
    await writeDataFile(items);

    return item;
  });
}

export async function deletePengumuman(
  chatId: string,
  id: number
): Promise<PengumumanItem | undefined> {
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
