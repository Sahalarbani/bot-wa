import type { BotCommand } from './types.js';
import { agendaCommand } from './agenda.js';
import { idCommand } from './id.js';
import { menuCommand } from './menu.js';
import { pingCommand } from './ping.js';

export const commands: BotCommand[] = [menuCommand, pingCommand, idCommand, agendaCommand];

export function findCommand(name: string): BotCommand | undefined {
  const normalized = name.toLowerCase();

  return commands.find((command) => {
    if (command.name === normalized) {
      return true;
    }

    return command.aliases?.includes(normalized) ?? false;
  });
}
