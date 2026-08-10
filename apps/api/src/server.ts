import { loadEnvironment } from './config/environment.js';
import { buildApp } from './presentation/http/app.js';

async function start(): Promise<void> {
  const config = loadEnvironment(process.env);
  const app = await buildApp({ config });
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
}

start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'API startup failed');
  process.exitCode = 1;
});
