import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { env } from '../config/env.js';

export type BotSettings = {
  ownerNumbers: string[];
  allowedGroupIds: string[];
  botPrefix: string;
  botName: string;
  typingIndicator: boolean;
  typingDelayMinMs: number;
  typingDelayMaxMs: number;
  commandCooldownMs: number;
  sessions: SessionConfig[];
};

export type SessionConfig = {
  id: string;
  label: string;
  phoneNumber?: string;
  autoStart: boolean;
  createdAt: string;
};

const SETTINGS_FILE = 'data/settings.json';

let writeQueue = Promise.resolve();
let cached: BotSettings | undefined;

function defaults(): BotSettings {
  const defaultSession: SessionConfig = {
    id: 'default',
    label: 'Bot Utama',
    autoStart: true,
    createdAt: new Date().toISOString()
  };

  return {
    ownerNumbers: [...env.ownerNumbers],
    allowedGroupIds: [...env.allowedGroupIds],
    botPrefix: env.botPrefix,
    botName: env.botName,
    typingIndicator: env.typingIndicator,
    typingDelayMinMs: env.typingDelayMinMs,
    typingDelayMaxMs: env.typingDelayMaxMs,
    commandCooldownMs: env.commandCooldownMs,
    sessions: [defaultSession]
  };
}

async function readDataFile(): Promise<BotSettings> {
  if (cached) return cached;

  try {
    const raw = await readFile(SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as BotSettings;
    cached = { ...defaults(), ...parsed };
    return cached;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      const def = defaults();
      await writeDataFile(def);
      cached = def;
      return def;
    }

    throw error;
  }
}

async function writeDataFile(settings: BotSettings): Promise<void> {
  await mkdir(dirname(SETTINGS_FILE), { recursive: true });
  await writeFile(SETTINGS_FILE, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  cached = settings;
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task);
  writeQueue = run.then(
    () => undefined,
    () => undefined
  );

  return run;
}

export async function getSettings(): Promise<BotSettings> {
  return readDataFile();
}

export async function updateSettings(
  patch: Partial<Omit<BotSettings, 'sessions'>>
): Promise<BotSettings> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const updated: BotSettings = {
      ...current,
      ...patch,
      sessions: current.sessions
    };

    await writeDataFile(updated);

    return updated;
  });
}

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

export async function addOwnerNumber(phone: string): Promise<BotSettings> {
  const normalized = normalizePhone(phone);

  return withWriteLock(async () => {
    const current = await readDataFile();

    if (!current.ownerNumbers.includes(normalized)) {
      current.ownerNumbers.push(normalized);
      await writeDataFile(current);
    }

    return current;
  });
}

export async function removeOwnerNumber(phone: string): Promise<BotSettings> {
  const normalized = normalizePhone(phone);

  return withWriteLock(async () => {
    const current = await readDataFile();
    current.ownerNumbers = current.ownerNumbers.filter((n) => n !== normalized);
    await writeDataFile(current);

    return current;
  });
}

export async function addAllowedGroup(groupId: string): Promise<BotSettings> {
  return withWriteLock(async () => {
    const current = await readDataFile();

    if (!current.allowedGroupIds.includes(groupId)) {
      current.allowedGroupIds.push(groupId);
      await writeDataFile(current);
    }

    return current;
  });
}

export async function removeAllowedGroup(groupId: string): Promise<BotSettings> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    current.allowedGroupIds = current.allowedGroupIds.filter((g) => g !== groupId);
    await writeDataFile(current);

    return current;
  });
}

export async function addSession(label: string): Promise<SessionConfig> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const id = `bot-${Date.now().toString(36)}`;
    const session: SessionConfig = {
      id,
      label,
      autoStart: true,
      createdAt: new Date().toISOString()
    };

    current.sessions.push(session);
    await writeDataFile(current);

    return session;
  }) as Promise<SessionConfig>;
}

export async function removeSession(id: string): Promise<boolean> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const index = current.sessions.findIndex((s) => s.id === id);

    if (index === -1) return false;

    current.sessions.splice(index, 1);
    await writeDataFile(current);

    return true;
  }) as Promise<boolean>;
}

export async function updateSessionPhone(
  id: string,
  phoneNumber: string
): Promise<void> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const session = current.sessions.find((s) => s.id === id);

    if (session) {
      session.phoneNumber = phoneNumber;
      await writeDataFile(current);
    }
  });
}
