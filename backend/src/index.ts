import { createApp } from './app.js';
import { parseEnvironment } from './config/env.js';
import { createRuntimeDependencies } from './config/runtime.js';

const config = parseEnvironment(process.env);
const dependencies = createRuntimeDependencies(config);
const app = createApp(dependencies);
let pushTimer: NodeJS.Timeout | undefined;

try {
  await app.listen({ host: '0.0.0.0', port: config.PORT });
  if (config.NODE_ENV !== 'test' && dependencies.pushNotifications) {
    const run = () => void dependencies.pushNotifications!.sendOverdue()
      .then(() => dependencies.pushNotifications!.checkReceipts())
      .catch((error: unknown) => app.log.error({ errorName: error instanceof Error ? error.name : 'Error' }, 'Overdue push job failed'));
    run();
    pushTimer = setInterval(run, 60_000);
    pushTimer.unref();
  }
} catch (error) {
  app.log.error({ errorName: error instanceof Error ? error.name : 'Error' }, 'Server startup failed');
  await dependencies.close?.();
  process.exitCode = 1;
}

const shutdown = async () => {
  if (pushTimer) clearInterval(pushTimer);
  await app.close();
  await dependencies.close?.();
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
