import { createRealtimeRuntime } from './bootstrap.js';
import { config } from './config/env.js';
import { createLogger } from './infrastructure/logger/logger.js';

async function main(): Promise<void> {
  const logger = createLogger(config);
  const runtime = await createRealtimeRuntime(config);
  await runtime.start();
  await runtime.app.listen({ port: config.PORT, host: config.HOST });
  logger.info({ port: config.PORT, websocketPath: config.WS_PATH }, 'Realtime order service started');

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown started');
    await runtime.close();
    logger.info('Graceful shutdown complete');
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
