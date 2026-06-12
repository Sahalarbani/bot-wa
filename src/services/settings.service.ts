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

function mergeWithDefaults(parsed: Record<string, unknown>): BotSettings {
  const def = defaults();

  return {
    ownerNumbers: Array.isArray(parsed.ownerNumbers) ? parsed.ownerNumbers as string[] : def.ownerNumbers,
    allowedGroupIds: Array.isArray(parsed.allowedGroupIds) ? parsed.allowedGroupIds as string[] : def.allowedGroupIds,
    botPrefix: typeof parsed.botPrefix === 'string' ? parsed.botPrefix : def.botPrefix,
    botName: typeof parsed.botName === 'string' ? parsed.botName : def.botName,
    typingIndicator: typeof parsed.typingIndicator === 'boolean' ? parsed.typingIndicator : def.typingIndicator,
    typingDelayMinMs: typeof parsed.typingDelayMinMs === 'number' ? parsed.typingDelayMinMs : def.typingDelayMinMs,
    typingDelayMaxMs: typeof parsed.typingDelayMaxMs === 'number' ? parsed.typingDelayMaxMs : def.typingDelayMaxMs,
    commandCooldownMs: typeof parsed.commandCooldownMs === 'number' ? parsed.commandCooldownMs : def.commandCooldownMs,
    sessions: Array.isArray(parsed.sessions) && parsed.sessions.length > 0
      ? parsed.sessions as SessionConfig[]
      : def.sessions
  };
}

async function readDataFile(): Promise<BotSettings> {
  if (cached) return cached;

  try {
    const raw = await readFile(SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    cached = mergeWithDefaults(parsed);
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
  cached = { ...settings };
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
    const updated: BotSettings = {
      ...current,
      ownerNumbers: current.ownerNumbers.includes(normalized)
        ? [...current.ownerNumbers]
        : [...current.ownerNumbers, normalized]
    };

    await writeDataFile(updated);

    return updated;
  });
}

export async function removeOwnerNumber(phone: string): Promise<BotSettings> {
  const normalized = normalizePhone(phone);

  return withWriteLock(async () => {
    const current = await readDataFile();
    const updated: BotSettings = {
      ...current,
      ownerNumbers: current.ownerNumbers.filter((n) => n !== normalized)
    };

    await writeDataFile(updated);

    return updated;
  });
}

export async function addAllowedGroup(groupId: string): Promise<BotSettings> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const updated: BotSettings = {
      ...current,
      allowedGroupIds: current.allowedGroupIds.includes(groupId)
        ? [...current.allowedGroupIds]
        : [...current.allowedGroupIds, groupId]
    };

    await writeDataFile(updated);

    return updated;
  });
}

export async function removeAllowedGroup(groupId: string): Promise<BotSettings> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const updated: BotSettings = {
      ...current,
      allowedGroupIds: current.allowedGroupIds.filter((g) => g !== groupId)
    };

    await writeDataFile(updated);

    return updated;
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

    const updated: BotSettings = {
      ...current,
      sessions: [...current.sessions, session]
    };

    await writeDataFile(updated);

    return session;
  }) as Promise<SessionConfig>;
}

export async function removeSession(id: string): Promise<boolean> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const index = current.sessions.findIndex((s) => s.id === id);

    if (index === -1) return false;

    const updated: BotSettings = {
      ...current,
      sessions: current.sessions.filter((s) => s.id !== id)
    };

    await writeDataFile(updated);

    return true;
  }) as Promise<boolean>;
}

export async function updateSessionPhone(
  id: string,
  phoneNumber: string
): Promise<void> {
  return withWriteLock(async () => {
    const current = await readDataFile();
    const updated: BotSettings = {
      ...current,
      sessions: current.sessions.map((s) =>
        s.id === id ? { ...s, phoneNumber } : s
      )
    };

    await writeDataFile(updated);
  });
}
