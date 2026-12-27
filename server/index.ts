import { resolve } from 'node:path';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main(): Promise<void> {
  const base = loadConfig();
  const config = {
    ...base,
    clientDir: base.clientDir ?? resolve(process.cwd(), 'dist/client'),
  };

  const app = await buildApp({ config, logger: config.nodeEnv !== 'test' });
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Shutting down Dreal');
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Error while shutting down');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ port: config.port, host: config.host });
    app.log.info(
      { port: config.port, database: config.dbPath, env: config.nodeEnv },
      'Dreal is ready',
    );
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start Dreal');
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Fatal startup error:', error);
  process.exit(1);
});
