import type { WASocket, WAMessage } from '@whiskeysockets/baileys';

export type CommandContext = {
  sock: WASocket;
  message: WAMessage;
  chatId: string;
  senderId: string;
  body: string;
  args: string[];
  isGroup: boolean;
  isOwner: boolean;
};

export type BotCommand = {
  name: string;
  aliases?: string[];
  description: string;
  adminOnly?: boolean;
  execute: (ctx: CommandContext) => Promise<void>;
};
