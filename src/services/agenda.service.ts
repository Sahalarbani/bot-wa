import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export type AgendaItem = {
  id: number;
  chatId: string;
  title: string;
  scheduledAt: string;
  location?: string;
  note?: string;
  createdBy: string;
  createdAt: string;
};

const AGENDA_FILE = 'data/agenda.json';

let writeQueue = Promise.resolve();

async function readAgendaFile(): Promise<AgendaItem[]> {
  try {
    const raw = await readFile(AGENDA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as AgendaItem[];

    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return [];
    }

    throw error;
  }
}

async function writeAgendaFile(items: AgendaItem[]): Promise<void> {
  await mkdir(dirname(AGENDA_FILE), { recursive: true });
  await writeFile(AGENDA_FILE, `${JSON.stringify(items, null, 2)}\n`, 'utf8');
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

function nextId(items: AgendaItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

export async function listAgenda(chatId: string): Promise<AgendaItem[]> {
  const items = await readAgendaFile();
  const now = Date.now();

  return items
    .filter((item) => item.chatId === chatId)
    .filter((item) => new Date(item.scheduledAt).getTime() >= now)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
}

export async function addAgenda(input: Omit<AgendaItem, 'id' | 'createdAt'>): Promise<AgendaItem> {
  return withWriteLock(async () => {
    const items = await readAgendaFile();
    const agenda: AgendaItem = {
      ...input,
      id: nextId(items),
      createdAt: new Date().toISOString()
    };

    items.push(agenda);
    await writeAgendaFile(items);

    return agenda;
  });
}

export async function deleteAgenda(chatId: string, id: number): Promise<AgendaItem | undefined> {
  return withWriteLock(async () => {
    const items = await readAgendaFile();
    const index = items.findIndex((item) => item.chatId === chatId && item.id === id);

    if (index === -1) {
      return undefined;
    }

    const [deleted] = items.splice(index, 1);
    await writeAgendaFile(items);

    return deleted;
  });
}
