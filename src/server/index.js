import fs from 'fs';
import path from 'path';
import express from 'express';
import { loadConfig, DEFAULT_CONFIG_PATH, DEFAULT_STATE_PATH, DEFAULT_SERVER_URL_PATH } from '../config/loader.js';
import { CronManager } from '../cron/manager.js';
import { createCronRouter } from './routes/cron.js';
import { createConnectionsRouter } from './routes/connections.js';
import { createConnectorRouter } from './routes/connector.js';

/**
 * Start the Express server.
 * @param {string} [configPath]
 * @param {string} [statePath]
 * @param {object} [opts]
 * @param {string|false} [opts.initialLookbackDate] - Override for initialLookbackDate.
 *   Pass a date string to use that date, false to disable the default entirely.
 *   If omitted and config has no value, defaults to the current date/time.
 */
export async function start(configPath = DEFAULT_CONFIG_PATH, statePath = DEFAULT_STATE_PATH, opts = {}) {
  let config;
  try {
    config = await loadConfig(configPath);
  } catch (err) {
    console.error(`Failed to load config: ${err.message}`);
    process.exit(1);
  }

  if (!config.initialLookbackDate && opts.initialLookbackDate !== false) {
    config.initialLookbackDate = opts.initialLookbackDate ?? new Date().toISOString();
  }

  const app = express();
  app.use(express.json());

  app.get('/health', (req, res) => res.json({ ok: true, pid: process.pid }));

  const cronManager = new CronManager(config, statePath);
  cronManager.init();

  app.use('/crons', createCronRouter(cronManager, config, statePath));
  app.use('/connections', createConnectionsRouter(cronManager, config, statePath));
  app.use('/connector', createConnectorRouter(config, statePath));

  const { host, port } = config.server;
  const serverUrl = `http://${host}:${port}`;

  app.listen(port, host, () => {
    console.log(`Dronewire server running at ${serverUrl} (Ctrl+C to stop)`);

    // Write server URL so CLI commands can find the server without a config flag
    const urlDir = path.dirname(DEFAULT_SERVER_URL_PATH);
    if (!fs.existsSync(urlDir)) fs.mkdirSync(urlDir, { recursive: true });
    fs.writeFileSync(DEFAULT_SERVER_URL_PATH, serverUrl);
  });

  const cleanup = () => {
    if (fs.existsSync(DEFAULT_SERVER_URL_PATH)) fs.unlinkSync(DEFAULT_SERVER_URL_PATH);
  };
  process.on('exit', cleanup);
  process.on('SIGINT', () => { cleanup(); process.exit(0); });
  process.on('SIGTERM', () => { cleanup(); process.exit(0); });
}
