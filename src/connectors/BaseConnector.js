export class BaseConnector {
  /**
   * @param {object} config          - Connector-level config block from dronewire.config.js
   * @param {object} globalConfig    - Full merged global config (for fallbacks)
   * @param {object} connectorState  - This connector's current state entry
   */
  constructor(config, globalConfig, connectorState = {}) {
    this.config = config;
    this.globalConfig = globalConfig;
    this.state = connectorState;
  }

  /**
   * Fetch all available releases from the source.
   * @returns {Promise<import('./ConnectorRelease.js').ConnectorRelease[]>}
   */
  async fetchReleases() {
    throw new Error(`${this.constructor.name} must implement fetchReleases()`);
  }

  /**
   * Return the system prompt to use for AI summarization.
   * Falls back: connector config → global ollama config.
   * @returns {string}
   */
  getSystemPrompt() {
    return this.config.systemPrompt ?? this.globalConfig.ollama.systemPrompt;
  }

  /**
   * Return the effective lookback date for this connector — the cutoff used
   * on first run when no state exists.
   * Falls back: connector config → global config → null (process all history).
   * @returns {Date|null}
   */
  get lookbackDate() {
    const raw = this.config.initialLookbackDate ?? this.globalConfig.initialLookbackDate ?? null;
    return raw ? new Date(raw) : null;
  }

  get processAfterDate() {
    if ( this.state.lastReleaseDate ){
      return new Date(this.state.lastReleaseDate);
    }
    if ( this.lookbackDate ){
      return this.lookbackDate;
    }
    return new Date(0); // Epoch, process all history
  }

  log(...args) {
    console.log(`[${this.config?.id || this.constructor.name}]`, ...args);
  }

  warn(...args) {
    console.warn(`[${this.config?.id || this.constructor.name}]`, ...args);
  }

  error(...args) {
    console.error(`[${this.config?.id || this.constructor.name}]`, ...args);
  }
}
