import { Router } from 'express';

/**
 * @param {import('../../cron/manager.js').CronManager} cronManager
 * @param {object} globalConfig
 * @param {string} statePath
 */
export function createCronRouter(cronManager, globalConfig, statePath) {
  const router = Router();

  // Enable global cron
  router.post('/enable', (req, res) => {
    cronManager.enableGlobal();
    res.json({ ok: true, message: 'Global cron enabled.' });
  });

  // Disable global cron
  router.post('/disable', (req, res) => {
    cronManager.disableGlobal();
    res.json({ ok: true, message: 'Global cron disabled.' });
  });

  // Enable a specific connector
  router.post('/:id/enable', (req, res) => {
    try {
      cronManager.enableConnector(req.params.id);
      res.json({ ok: true, message: `Connector "${req.params.id}" cron enabled.` });
    } catch (err) {
      res.status(404).json({ ok: false, error: err.message });
    }
  });

  // Disable a specific connector
  router.post('/:id/disable', (req, res) => {
    try {
      cronManager.disableConnector(req.params.id);
      res.json({ ok: true, message: `Connector "${req.params.id}" cron disabled.` });
    } catch (err) {
      res.status(404).json({ ok: false, error: err.message });
    }
  });

  return router;
}
