import { Router } from 'express';
import { loadState } from '../../config/loader.js';
import { runConnector } from '../../cron/manager.js';

/**
 * @param {import('../../cron/manager.js').CronManager} cronManager
 * @param {object} globalConfig
 * @param {string} statePath
 */
export function createConnectionsRouter(cronManager, globalConfig, statePath) {
  const router = Router();

  // List all connectors with merged config + state info
  router.get('/', (req, res) => {
    const state = loadState(statePath);
    const globalCronDisabled = state.disableCron ?? false;

    const connectors = globalConfig.connectors.map((c) => {
      const connectorState = state.connectors[c.id] ?? {};
      return {
        id: c.id,
        type: c.type,
        schedule: c.schedule,
        slackChannel: c.slackChannel ?? null,
        disableCentralChannel: c.disableCentralChannel ?? false,
        disableCron: connectorState.disableCron ?? false,
        globalCronDisabled,
        running: cronManager.jobs.has(c.id),
        lastProcessedDate: connectorState.lastProcessedDate ?? null,
        initialLookbackDate: c.initialLookbackDate ?? null,
        lastRunStatus: connectorState.lastRun?.status ?? null,
      };
    });

    res.json({ globalCronDisabled, connectors });
  });

  // Manually trigger a connector check
  router.post('/:id/check', async (req, res) => {
    const { id } = req.params;
    const dryRun = req.body?.dryRun === true;

    const connectorConfig = globalConfig.connectors.find((c) => c.id === id);
    if (!connectorConfig) {
      return res.status(404).json({ ok: false, error: `Connector "${id}" not found.` });
    }

    res.json({ ok: true, message: `Check started for "${id}". dryRun=${dryRun}` });

    runConnector(connectorConfig, globalConfig, { dryRun, statePath }).catch((err) => {
      console.error(`[${id}] check failed: ${err.message}`);
    });
  });

  return router;
}
