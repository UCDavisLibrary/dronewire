import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadState, saveState, updateConnectorState } from '../config/loader.js';
import { summarize } from '../services/ollama.js';
import { postToSlack, resolveChannels } from '../services/slack.js';

const BUILTIN_CONNECTORS = {
  wordpress: new URL('../connectors/builtin/WordPressConnector.js', import.meta.url).pathname,
  exlibris: new URL('../connectors/builtin/ExLibrisConnector.js', import.meta.url).pathname
};

/**
 * Load a connector class — builtin by type name, or custom by script path.
 * @param {object} connectorConfig
 * @returns {Promise<typeof import('../connectors/BaseConnector.js').BaseConnector>}
 */
async function loadConnectorClass(connectorConfig) {
  let modulePath;

  if (connectorConfig.type === 'custom') {
    modulePath = path.resolve(connectorConfig.script);
  } else {
    modulePath = BUILTIN_CONNECTORS[connectorConfig.type];
    if (!modulePath) {
      throw new Error(`Unknown builtin connector type: "${connectorConfig.type}"`);
    }
  }

  const mod = await import(`file://${modulePath}`);
  return mod.default;
}

/**
 * Run a single connector check: fetch, filter, summarize, post.
 * @param {object} connectorConfig  - Single connector entry from config
 * @param {object} globalConfig     - Full merged global config
 * @param {object} options
 * @param {boolean} [options.dryRun=false]  - Skip Slack, log to console only
 * @param {string}  [options.statePath]     - Override state file path
 */
export async function runConnector(connectorConfig, globalConfig, { dryRun = false, statePath } = {}) {
  const { id, initialLookbackDate } = connectorConfig;
  const runTimestamp = new Date().toISOString();

  const recordFailure = (err) => {
    updateConnectorState(id, {
      lastRun: { status: 'failure', timestamp: runTimestamp, error: { message: err.message, stack: err.stack } },
    }, statePath);
  };

  let ConnectorClass;
  try {
    ConnectorClass = await loadConnectorClass(connectorConfig);
  } catch (err) {
    console.error(`[${id}] Failed to load connector: ${err.message}`);
    recordFailure(err);
    return;
  }

  const state = loadState(statePath);
  const connectorState = state.connectors[id] ?? {};

  const connector = new ConnectorClass(
    { ...connectorConfig, initialLookbackDate },
    globalConfig,
    connectorState
  );
  const lastReleaseDate = connectorState.lastReleaseDate
    ? new Date(connectorState.lastReleaseDate)
    : connector.lookbackDate;

  let releases;
  try {
    releases = await connector.fetchReleases();
  } catch (err) {
    connector.error(`fetchReleases() failed: ${err.message}`);
    recordFailure(err);
    return;
  }

  const newReleases = lastReleaseDate
    ? releases.filter((r) => r.releaseDate > lastReleaseDate)
    : releases;

  // Sort oldest-first so we process in chronological order
  newReleases.sort((a, b) => a.releaseDate - b.releaseDate);

  if (newReleases.length === 0) {
    connector.log(`No new releases.`);
    updateConnectorState(id, { lastRun: { status: 'success', timestamp: runTimestamp } }, statePath);
    return;
  }

  connector.log(`Found ${newReleases.length} new release(s). Processing...`);

  for (const release of newReleases) {
    let summary;
    try {
      summary = await summarize({
        content: release.formatForAI(),
        prompt: connector.getSystemPrompt(),
        host: globalConfig.ollama.host,
        model: globalConfig.ollama.model,
        apikey: globalConfig.ollama.apikey
      });
    } catch (err) {
      connector.error(`Ollama summarization failed: ${err.message}`);
      recordFailure(err);
      return;
    }

    if (dryRun || globalConfig.slack.disabled) {
      connector.log(`Summary:\n${summary}\n`);
    } else {
      const channels = resolveChannels(connectorConfig, globalConfig);
      if (channels.length > 0) {
        await postToSlack({ token: globalConfig.slack.token, channels, text: summary, connectorId: id });
      } else {
        connector.log(`No Slack channels configured — logging summary:\n${summary}\n`);
      }
    }

    // Persist both dates after each release
    const releaseDate = release.releaseDate.toISOString();
    updateConnectorState(id, { lastProcessedDate: new Date().toISOString(), lastReleaseDate: releaseDate }, statePath);
  }

  updateConnectorState(id, { lastRun: { status: 'success', timestamp: runTimestamp } }, statePath);
}

export class CronManager {
  constructor(globalConfig, statePath) {
    this.globalConfig = globalConfig;
    this.statePath = statePath;
    /** @type {Map<string, cron.ScheduledTask>} */
    this.jobs = new Map();
  }

  /**
   * Initialize cron jobs for all connectors, respecting state.
   */
  init() {
    const stateExists = fs.existsSync(this.statePath);
    const state = loadState(this.statePath);

    // Global disableCron: only apply config value on fresh state
    if (!stateExists && this.globalConfig.disableCron) {
      state.disableCron = true;
    }

    const configIds = new Set(this.globalConfig.connectors.map((c) => c.id));

    // Remove connectors from state that are no longer in config
    for (const id of Object.keys(state.connectors)) {
      if (!configIds.has(id)) {
        delete state.connectors[id];
      }
    }

    // Add connectors to state that are in config but missing from state
    for (const connectorConfig of this.globalConfig.connectors) {
      if (!state.connectors[connectorConfig.id]) {
        state.connectors[connectorConfig.id] = {
          disableCron: connectorConfig.disableCron ?? false,
        };
      }
    }

    saveState(state, this.statePath);

    if (state.disableCron) {
      console.log('Global cron is disabled. No jobs scheduled.');
      return;
    }

    for (const connectorConfig of this.globalConfig.connectors) {
      const connectorState = state.connectors[connectorConfig.id] ?? {};
      if (!connectorState.disableCron) {
        this._schedule(connectorConfig);
      } else {
        console.log(`[${connectorConfig.id}] Cron disabled — skipping.`);
      }
    }
  }

  _schedule(connectorConfig) {
    if (this.jobs.has(connectorConfig.id)) {
      this.jobs.get(connectorConfig.id).stop();
    }

    const job = cron.schedule(connectorConfig.schedule, () => {
      runConnector(connectorConfig, this.globalConfig, { statePath: this.statePath }).catch((err) => {
        console.error(`[${connectorConfig.id}] Unhandled error in cron: ${err.message}`);
      });
    });

    this.jobs.set(connectorConfig.id, job);
    console.log(`[${connectorConfig.id}] Cron scheduled: ${connectorConfig.schedule}`);
  }

  enableConnector(id) {
    const connectorConfig = this.globalConfig.connectors.find((c) => c.id === id);
    if (!connectorConfig) throw new Error(`Connector not found: ${id}`);
    updateConnectorState(id, { disableCron: false }, this.statePath);
    this._schedule(connectorConfig);
    console.log(`[${id}] Cron enabled.`);
  }

  disableConnector(id) {
    if (!this.globalConfig.connectors.find((c) => c.id === id)) {
      throw new Error(`Connector not found: ${id}`);
    }
    updateConnectorState(id, { disableCron: true }, this.statePath);
    if (this.jobs.has(id)) {
      this.jobs.get(id).stop();
      this.jobs.delete(id);
    }
    console.log(`[${id}] Cron disabled.`);
  }

  enableGlobal() {
    const state = loadState(this.statePath);
    state.disableCron = false;
    saveState(state, this.statePath);
    // Re-schedule all connectors that aren't individually disabled
    for (const connectorConfig of this.globalConfig.connectors) {
      const connectorState = state.connectors[connectorConfig.id] ?? {};
      if (!connectorState.disableCron) this._schedule(connectorConfig);
    }
  }

  disableGlobal() {
    const state = loadState(this.statePath);
    state.disableCron = true;
    saveState(state, this.statePath);
    for (const [, job] of this.jobs) job.stop();
    this.jobs.clear();
    console.log('Global cron disabled — all jobs stopped.');
  }

  list() {
    const state = loadState(this.statePath);
    return this.globalConfig.connectors.map((c) => {
      const connectorState = state.connectors[c.id] ?? {};
      return {
        id: c.id,
        schedule: c.schedule,
        running: this.jobs.has(c.id),
        disableCron: connectorState.disableCron ?? false,
        lastProcessedDate: connectorState.lastProcessedDate ?? null,
      };
    });
  }
}
