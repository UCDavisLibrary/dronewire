import { BaseConnector } from '../BaseConnector.js';
import datetimeUtils from '../../utils.js/datetimeUtils.js';
import { ConnectorRelease } from '../ConnectorRelease.js';

import { JSDOM } from 'jsdom';

export class ExLibrisRelease extends ConnectorRelease {
  
  formatForAI(){
    const dom = new JSDOM(this.data);
    const tag = `${this.releaseDate.getUTCFullYear()}${(this.releaseDate.getUTCMonth() + 1).toString().padStart(2, '0')}BASE`;
    const content = dom.window.document.getElementsByClassName(tag);
    const text =  [...content].map(el => el.textContent.trim()).join('\n');
    return text;
  }
}

export default class ExLibrisConnector extends BaseConnector {

  constructor(config, globalConfig) {
    super(config, globalConfig);
  }

  releaseUrl(year, month){

    let url;
    let product = ( this.config?.config?.product ?? '').toLowerCase();
    if ( product === 'primo') {
      url = `https://knowledge.exlibrisgroup.com/Primo/Release_Notes/002Primo_VE/${year}/010Primo_VE_${year}_Release_Notes`;
    } else {
      url = `https://knowledge.exlibrisgroup.com/Alma/Release_Notes/${year}/Alma_${year}_Release_Notes`;
    }
    
    
    if ( month ) {
      url += `?mon=${year}${month.toString().padStart(2, '0')}BASE`;
    }
    return url;
  }

  /**
   * Fetch all available releases from the source.
   * @returns {Promise<any[]>} Array of raw release objects (shape is connector-defined)
   */
  async fetchReleases() {
    const releases = [];
    this.log('Fetching release notes URLs...');

    const releaseNotesUrls = await this.getReleaseYearUrls();
    if (releaseNotesUrls.length === 0) {
      return releases;
    }
    for (const { year, url } of releaseNotesUrls) {
      const res = await fetch(url);
      if (!res.ok) {
        this.warn(`Failed to fetch release notes for ${year}: ${res.status} ${res.statusText}`);
        continue;
      }
      const html = await res.text();
      const dom = new JSDOM(html);
      const releaseTags = [...dom.window.document.querySelectorAll('select#rnMonthList option')]
        .filter(opt => opt.value)
        .filter(opt => opt.value.endsWith('BASE'))
        .map(opt => opt.value);
      
      for (const tag of releaseTags) {
        const releaseDate = new Date(`${tag.slice(0, 4)}-${tag.slice(4, 6)}-01`);
        if ( isNaN(releaseDate) ) {
          this.warn(`Invalid release date parsed from tag: ${tag}`);
          continue;
        }
        if ( releaseDate < this.processAfterDate ) {
          continue;
        }
        this.log(`Found release: ${tag} (${releaseDate.toISOString()})`);

        const releaseRes = await fetch(this.releaseUrl(year, releaseDate.getUTCMonth() + 1));
        if (!releaseRes.ok) {
          throw new Error(`Failed to fetch release details for ${tag}: ${releaseRes.status} ${releaseRes.statusText}`);
        }
        const releaseHtml = await releaseRes.text();
        const release = new ExLibrisRelease(releaseHtml, this);
        release.setReleaseDate(releaseDate);
        releases.push(release);
      }
    }

    return releases;
  }

  async getReleaseYearUrls() {
    const years = [];
    if ( this.lookbackDate ){
      if ( this.lookbackDate.getFullYear() < datetimeUtils.getCurrentYear() ) {
        for (let year = this.lookbackDate.getFullYear(); year <= datetimeUtils.getCurrentYear(); year++) {
          years.push(year);
        }
      } else {
        years.push(datetimeUtils.getCurrentYear());
      }

    } else {
      years.push(datetimeUtils.getCurrentYear());
    }

    return years.map(year => {
      return {
        year,
        url: this.releaseUrl(year)
      }
    });
  }

  /**
   * Extract the publication date from a release object.
   * @param {any} release - A single release object returned by fetchReleases()
   * @returns {Date}
   */
  parseReleaseDate(release) {
    throw new Error(`${this.constructor.name} must implement parseReleaseDate()`);
  }

  /**
   * Format a release into a string suitable for the Ollama prompt.
   * Override this to provide richer context to the AI.
   * @param {any} release
   * @returns {string}
   */
  formatForAI(release) {
    return JSON.stringify(release, null, 2);
  }

  /**
   * Return the system prompt to use for AI summarization.
   * Falls back: connector config → global ollama config.
   * @returns {string}
   */
  getSystemPrompt() {
    return this.config.systemPrompt ?? this.globalConfig.ollama.systemPrompt;
  }
}