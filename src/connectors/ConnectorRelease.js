export class ConnectorRelease {
  /**
   * @param {any}            data      - Raw release data from the source
   * @param {import('./BaseConnector.js').BaseConnector} connector - The connector that created this release
   */
  constructor(data, connector) {
    this.data = data;
    this.connector = connector;
  }

  /**
   * The publication date of this release.
   * Must be implemented by subclasses.
   * @returns {Date}
   */
  get releaseDate() {
    if ( this._releaseDate) {
      return this._releaseDate;
    }
    throw new Error(`${this.constructor.name} must implement releaseDate`);
  }

  setReleaseDate(value) {
    if ( typeof value === 'string' ) {
      this._releaseDate = new Date(value);
      if (isNaN(this._releaseDate)) {
        throw new Error(`Invalid releaseDate string: ${value}`);
      }
    } else if ( value instanceof Date ) {
      this._releaseDate = value;
    } else {
      throw new Error(`Invalid releaseDate value: ${value}`);
    }
  }

  /**
   * Format this release as a string for the Ollama prompt.
   * Override for richer AI context. Defaults to JSON.
   * @returns {string}
   */
  formatForAI() {
    return JSON.stringify(this.data, null, 2);
  }
}
