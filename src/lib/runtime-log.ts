import { EventEmitter } from 'node:events';

export type RuntimeLogLevel = 'info' | 'warn' | 'error';

export type RuntimeLogEntry = {
  id: number;
  level: RuntimeLogLevel;
  source: 'bot' | 'api' | 'web';
  message: string;
  meta?: Record<string, unknown>;
  createdAt: string;
};

const MAX_LOGS = 200;
const logs: RuntimeLogEntry[] = [];
let nextId = 1;

export const runtimeLogEvents = new EventEmitter();

export function addRuntimeLog(
  level: RuntimeLogLevel,
  source: RuntimeLogEntry['source'],
  message: string,
  meta?: Record<string, unknown>
): RuntimeLogEntry {
  const entry: RuntimeLogEntry = {
    id: nextId,
    level,
    source,
    message,
    meta,
    createdAt: new Date().toISOString()
  };

  nextId += 1;
  logs.push(entry);

  if (logs.length > MAX_LOGS) {
    logs.splice(0, logs.length - MAX_LOGS);
  }

  runtimeLogEvents.emit('log.created', entry);

  return entry;
}

export function getRuntimeLogs(): RuntimeLogEntry[] {
  return [...logs];
}
