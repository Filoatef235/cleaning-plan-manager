import { createApp } from './app.js';
import { parseEnvironment } from './config/env.js';
import { createRuntimeDependencies } from './config/runtime.js';

const config = parseEnvironment(process.env);
const dependencies = createRuntimeDependencies(config);
const app = createApp(dependencies);

try {
  await app.listen({ host: '0.0.0.0', port: config.PORT });
} catch (error) {
  app.log.error({ errorName: error instanceof Error ? error.name : 'Error' }, 'Server startup failed');
  await dependencies.close?.();
  process.exitCode = 1;
}

const shutdown = async () => {
  await app.close();
  await dependencies.close?.();
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
