import fs from 'fs';
import { DEFAULT_SERVER_URL_PATH } from '../src/config/loader.js';

/**
 * Read the server URL written by `dronewire server start`.
 * @returns {string} Server base URL
 */
export function readServerUrl() {
  if (!fs.existsSync(DEFAULT_SERVER_URL_PATH)) {
    console.error('Error: Dronewire server is not running. Start it with: dronewire server start');
    process.exit(1);
  }
  return fs.readFileSync(DEFAULT_SERVER_URL_PATH, 'utf8').trim();
}

/**
 * Make an API call to the running Dronewire server.
 * @param {string} serverUrl - Base server URL
 * @param {string} method
 * @param {string} endpoint
 * @param {object} [body]
 * @returns {Promise<object>}
 */
export async function apiCall(serverUrl, method, endpoint, body) {
  const url = `${serverUrl}${endpoint}`;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    console.error('Error: Dronewire server is not running. Start it with: dronewire server start');
    process.exit(1);
  }
  const data = await res.json();
  if (!res.ok) {
    console.error(`Error: ${data.error ?? 'Unknown server error'}`);
    process.exit(1);
  }
  return data;
}
