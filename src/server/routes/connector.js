import { Router } from 'express';
import { loadState } from '../../config/loader.js';

/**
 * @param {object} globalConfig
 * @param {string} statePath
 */
export function createConnectorRouter(globalConfig, statePath) {
  const router = Router();

  // Return full status details for a single connector, including last run info
  router.get('/:id', (req, res) => {
    const { id } = req.params;

    const connectorConfig = globalConfig.connectors.find((c) => c.id === id);
    if (!connectorConfig) {
      return res.status(404).json({ ok: false, error: `Connector "${id}" not found.` });
    }

    const state = loadState(statePath);
    const connectorState = state.connectors[id] ?? {};

    res.json({
      ok: true,
      id,
      type: connectorConfig.type,
      schedule: connectorConfig.schedule,
      lastProcessedDate: connectorState.lastProcessedDate ?? null,
      lastRun: connectorState.lastRun ?? null,
    });
  });

  return router;
}
