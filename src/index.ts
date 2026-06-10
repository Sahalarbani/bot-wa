import { logger } from './lib/logger.js';
import { addRuntimeLog } from './lib/runtime-log.js';
import { startWhatsAppBot } from './wa/socket.js';
import { startWebServer } from './web/server.js';

process.on('unhandledRejection', (error) => {
  addRuntimeLog('error', 'bot', 'Unhandled rejection', {
    error: error instanceof Error ? error.message : String(error)
  });
  logger.error({ error }, 'unhandled rejection');
});

process.on('uncaughtException', (error) => {
  addRuntimeLog('error', 'bot', 'Uncaught exception', { error: error.message });
  logger.error({ error }, 'uncaught exception');
});

addRuntimeLog('info', 'bot', 'Proses bot dimulai');
startWebServer();
await startWhatsAppBot();
