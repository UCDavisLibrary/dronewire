import { BaseConnector } from '../BaseConnector.js';
import { ConnectorRelease } from '../ConnectorRelease.js';

/**
 * Release class for WordPress posts.
 */
export class WordPressRelease extends ConnectorRelease {
  /**
   * @param {object} data      - Raw WordPress post object from the REST API
   * @param {WordPressConnector} connector
   */
  constructor(data, connector) {
    super(data, connector);
  }

  /**
   * Publication date derived from the post's `date_gmt` field.
   * @returns {Date}
   */
  get releaseDate() {
    return new Date(this.data.date_gmt);
  }

  /**
   * Strips HTML tags and formats the post for the AI prompt.
   * @returns {string}
   */
  formatForAI() {
    const title = this.data.title?.rendered ?? '(no title)';
    const content = (this.data.content?.rendered ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const excerpt = (this.data.excerpt?.rendered ?? '')
      .replace(/<[^>]+>/g, ' ')
      .trim();

    return [
      `Title: ${title}`,
      `Published: ${this.data.date_gmt}`,
      excerpt ? `Excerpt: ${excerpt}` : null,
      `Content:\n${content}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
}

/**
 * Built-in connector for WordPress sites using the WP REST API.
 *
 * Required config fields:
 *   url  - Base URL of the WordPress site (e.g. https://example.com)
 *
 * Optional config fields:
 *   perPage     - Number of posts to fetch per request (default: 10)
 *   categories  - Array of category IDs to filter by
 *   tags        - Array of tag IDs to filter by
 *
 * Example dronewire.config.js entry:
 *   {
 *     id: 'my-wordpress',
 *     type: 'wordpress',
 *     config: {
 *       url: 'https://example.com',
 *       perPage: 5,
 *     },
 *     schedule: '0 9 * * *',
 *     initialLookbackDate: '2025-01-01T00:00:00Z',
 *     slackChannel: '#releases',
 *   }
 */
export default class WordPressConnector extends BaseConnector {
  async fetchReleases() {
    const { url, perPage = 10, categories, tags } = this.config;

    if (!url) throw new Error('WordPressConnector requires config.url');

    const base = url.replace(/\/$/, '');
    const params = new URLSearchParams({ per_page: String(perPage), orderby: 'date', order: 'desc' });
    if (categories?.length) params.set('categories', categories.join(','));
    if (tags?.length) params.set('tags', tags.join(','));

    const endpoint = `${base}/wp-json/wp/v2/posts?${params}`;
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`WordPress API request failed (${response.status}): ${endpoint}`);
    }

    const posts = await response.json();
    return posts.map((post) => new WordPressRelease(post, this));
  }
}
