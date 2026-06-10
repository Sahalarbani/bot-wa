import 'dotenv/config';
import { z } from 'zod';

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return value;
  }

  if (['true', '1', 'yes', 'on'].includes(value.toLowerCase())) {
    return true;
  }

  if (['false', '0', 'no', 'off'].includes(value.toLowerCase())) {
    return false;
  }

  return value;
}, z.boolean());

const envSchema = z.object({
  BOT_PREFIX: z.string().min(1).default('/'),
  BOT_NAME: z.string().min(1).default('Karang Taruna Bot'),
  AUTH_DIR: z.string().min(1).default('auth/baileys-session'),
  OWNER_NUMBERS: z.string().default(''),
  ALLOWED_GROUP_IDS: z.string().default(''),
  LOG_LEVEL: z.string().default('info'),
  WEB_PORT: z.coerce.number().int().positive().default(3000),
  TYPING_INDICATOR: booleanFromEnv.default(true),
  TYPING_DELAY_MIN_MS: z.coerce.number().int().nonnegative().default(800),
  TYPING_DELAY_MAX_MS: z.coerce.number().int().nonnegative().default(1800),
  COMMAND_COOLDOWN_MS: z.coerce.number().int().nonnegative().default(1200)
});

const parsed = envSchema.parse(process.env);

function csv(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizePhoneNumber(value: string): string {
  const digits = value.replace(/\D/g, '');

  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }

  return digits;
}

const typingDelayMinMs = Math.min(parsed.TYPING_DELAY_MIN_MS, parsed.TYPING_DELAY_MAX_MS);
const typingDelayMaxMs = Math.max(parsed.TYPING_DELAY_MIN_MS, parsed.TYPING_DELAY_MAX_MS);

export const env = {
  botPrefix: parsed.BOT_PREFIX,
  botName: parsed.BOT_NAME,
  authDir: parsed.AUTH_DIR,
  ownerNumbers: csv(parsed.OWNER_NUMBERS).map(normalizePhoneNumber),
  allowedGroupIds: csv(parsed.ALLOWED_GROUP_IDS),
  logLevel: parsed.LOG_LEVEL,
  webPort: parsed.WEB_PORT,
  typingIndicator: parsed.TYPING_INDICATOR,
  typingDelayMinMs,
  typingDelayMaxMs,
  commandCooldownMs: parsed.COMMAND_COOLDOWN_MS
};
