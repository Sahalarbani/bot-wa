import type { BotCommand } from './types.js';
import { absensiCommand } from './absensi.js';
import { agendaCommand } from './agenda.js';
import { anggotaCommand } from './anggota.js';
import { broadcastCommand } from './broadcast.js';
import { idCommand } from './id.js';
import { kasCommand } from './kas.js';
import { menuCommand } from './menu.js';
import { pengumumanCommand } from './pengumuman.js';
import { pingCommand } from './ping.js';
import { stickerCommand } from './sticker.js';
import { tagallCommand } from './tagall.js';

export const commands: BotCommand[] = [
  menuCommand,
  pingCommand,
  idCommand,
  agendaCommand,
  absensiCommand,
  pengumumanCommand,
  anggotaCommand,
  kasCommand,
  broadcastCommand,
  tagallCommand,
  stickerCommand
];

export function findCommand(name: string): BotCommand | undefined {
  const normalized = name.toLowerCase();

  return commands.find((command) => {
    if (command.name === normalized) {
      return true;
    }

    return command.aliases?.includes(normalized) ?? false;
  });
}
