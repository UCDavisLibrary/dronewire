import fs from 'fs';
import path from 'path';
import os from 'os';
import { defaults } from './defaults.js';

const DEFAULT_CONFIG_DIR = path.join(os.homedir(), '.dronewire');
const DEFAULT_CONFIG_PATH = path.join(DEFAULT_CONFIG_DIR, 'dronewire.config.js');
const DEFAULT_STATE_PATH = path.join(DEFAULT_CONFIG_DIR, 'dronewire.state.json');
const DEFAULT_SERVER_URL_PATH = path.join(DEFAULT_CONFIG_DIR, 'server.url');

export { DEFAULT_CONFIG_DIR, DEFAULT_CONFIG_PATH, DEFAULT_STATE_PATH, DEFAULT_SERVER_URL_PATH };

/**
 * Load and merge config from a .js file with defaults.
 * @param {string} [configPath]
 * @returns {Promise<object>} Merged config object
 */
export async function loadConfig(configPath = DEFAULT_CONFIG_PATH) {
  const resolvedPath = path.resolve(configPath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Config file not found: ${resolvedPath}\nRun: cp $(npm root -g)/dronewire/dronewire.config.js ${resolvedPath}`);
  }

  const userConfig = (await import(`file://${resolvedPath}`)).default;

  return {
    ...defaults,
    ...userConfig,
    server: { ...defaults.server, ...(userConfig.server ?? {}) },
    ollama: { ...defaults.ollama, ...(userConfig.ollama ?? {}) },
    slack: { ...defaults.slack, ...(userConfig.slack ?? {}) },
  };
}

/**
 * Load state from the JSON state file. Returns empty structure if not found.
 * @param {string} [statePath]
 * @returns {object}
 */
export function loadState(statePath = DEFAULT_STATE_PATH) {
  if (!fs.existsSync(statePath)) {
    return { disableCron: false, connectors: {} };
  }
  return JSON.parse(fs.readFileSync(statePath, 'utf8'));
}

/**
 * Write updated state to the JSON state file (atomic-ish via temp file).
 * @param {object} state
 * @param {string} [statePath]
 */
export function saveState(state, statePath = DEFAULT_STATE_PATH) {
  const dir = path.dirname(statePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${statePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, statePath);
}

/**
 * Update a single connector's state entry and persist.
 * @param {string} connectorId
 * @param {object} patch  - Fields to merge into the connector state entry
 * @param {string} [statePath]
 */
export function updateConnectorState(connectorId, patch, statePath = DEFAULT_STATE_PATH) {
  const state = loadState(statePath);
  state.connectors[connectorId] = { ...state.connectors[connectorId], ...patch };
  saveState(state, statePath);
}
