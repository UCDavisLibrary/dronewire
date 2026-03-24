#!/usr/bin/env node
import { program } from 'commander';
import path from 'path';
import { DEFAULT_CONFIG_PATH, DEFAULT_STATE_PATH } from '../src/config/loader.js';
import { start as startServer } from '../src/server/index.js';
import { table } from 'table';
import { readServerUrl, apiCall } from './utils.js';

// ─── Program ─────────────────────────────────────────────────────────────────

program
  .name('dronewire')
  .description('Fetch release notes, summarize with AI, post to Slack')
  .version('0.1.0');

// ─── server ──────────────────────────────────────────────────────────────────

const server = program.command('server').description('Manage the Dronewire server process');

server
  .command('start')
  .description('Start the Dronewire server (runs in the foreground)')
  .option('-c, --config <path>', 'Path to config file', DEFAULT_CONFIG_PATH)
  .option('-s, --state <path>', 'Path to state file', DEFAULT_STATE_PATH)
  .option('--initial-lookback <date>', 'ISO date to use as the global initialLookbackDate fallback (defaults to now if not set in config)')
  .option('--no-initial-lookback', 'Disable the default initialLookbackDate fallback — process all history')
  .action(async (opts) => {
    await startServer(path.resolve(opts.config), path.resolve(opts.state), {
      initialLookbackDate: opts.initialLookback,
    });
  });

server
  .command('status')
  .description('Show whether the server is reachable')
  .action(async () => {
    const serverUrl = readServerUrl();
    try {
      await fetch(`${serverUrl}/health`);
      console.log(`Status: running at ${serverUrl}`);
    } catch {
      console.log(`Status: not running (nothing listening at ${serverUrl})`);
    }
  });

// ─── list ─────────────────────────────────────────────────────────────────────

program
  .command('list')
  .description('List all connectors and their status')
  .action(async () => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'GET', '/connections');
    if (!data.connectors.length) {
      console.log('No connectors configured.');
      return;
    }
    if (data.globalCronDisabled) {
      console.log('[global cron disabled]\n');
    }
    const rows = data.connectors.map((c) => [
      c.id,
      c.disableCron ? 'disabled' : c.running ? 'running' : 'scheduled',
      c.schedule,
      c.slackChannel ?? '(none)',
      c.lastProcessedDate ?? 'no runs yet',
      c.lastRunStatus === 'success' ? 'success' : c.lastRunStatus === 'failure' ? 'FAILURE' : '-',
    ]);
    console.log(table(
      [['ID', 'Status', 'Schedule', 'Slack Channel', 'Last Processed', 'Last Run'], ...rows],
      { columnDefault: { alignment: 'left' } }
    ));
  });

// ─── check ───────────────────────────────────────────────────────────────────

program
  .command('check <id>')
  .description('Manually run a connector check via the server')
  .option('--dry-run', 'Skip Slack — log summary to console only', false)
  .action(async (id, opts) => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'POST', `/connections/${id}/check`, { dryRun: opts.dryRun });
    console.log(data.message);
    console.log('Use "dronewire status <id>" to check the result after the run completes.');
  });

// ─── status ──────────────────────────────────────────────────────────────────

program
  .command('status <id>')
  .description('Show the last run status and details for a connector')
  .action(async (id) => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'GET', `/connector/${id}`);

    console.log(`\nConnector: ${data.id}  (${data.type})`);
    console.log(`Schedule:  ${data.schedule}`);
    console.log(`Last processed: ${data.lastProcessedDate ?? 'never'}\n`);

    if (!data.lastRun) {
      console.log('No runs recorded yet.');
    } else {
      console.log(`Last run:  ${data.lastRun.status.toUpperCase()}  at ${data.lastRun.timestamp}`);
      if (data.lastRun.error) {
        console.log(`\nError: ${data.lastRun.error.message}`);
        console.log(`\nStack trace:\n${data.lastRun.error.stack}`);
      }
    }
    console.log('');
  });

// ─── cron ────────────────────────────────────────────────────────────────────

const cronCmd = program.command('cron').description('Manage cron scheduling');

cronCmd
  .command('enable')
  .description('Enable global cron processing')
  .action(async () => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'POST', '/crons/enable');
    console.log(data.message);
  });

cronCmd
  .command('disable')
  .description('Disable global cron processing')
  .action(async () => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'POST', '/crons/disable');
    console.log(data.message);
  });

cronCmd
  .command('enable-connector <id>')
  .description("Enable a specific connector's cron")
  .action(async (id) => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'POST', `/crons/${id}/enable`);
    console.log(data.message);
  });

cronCmd
  .command('disable-connector <id>')
  .description("Disable a specific connector's cron")
  .action(async (id) => {
    const serverUrl = readServerUrl();
    const data = await apiCall(serverUrl, 'POST', `/crons/${id}/disable`);
    console.log(data.message);
  });

program.parse();
