import { WebClient } from '@slack/web-api';

let _client = null;

function getClient(token) {
  if (!_client) {
    _client = new WebClient(token);
  }
  return _client;
}

/**
 * Post a message to one or more Slack channels.
 * @param {object} params
 * @param {string}   params.token          - Slack bot token
 * @param {string[]} params.channels       - Array of channel names/IDs to post to
 * @param {string}   params.text           - Message text
 * @param {string}   [params.connectorId]  - Used to prefix the message for context
 */
export async function postToSlack({ token, channels, text, connectorId }) {
  const client = getClient(token);
  const message = connectorId ? `*[${connectorId}]* ${text}` : text;

  const results = await Promise.allSettled(
    channels.map((channel) =>
      client.chat.postMessage({ channel, text: message, mrkdwn: true })
    )
  );

  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') {
      console.error(`Failed to post to channel ${channels[i]}: ${result.reason.message}`);
    }
  }
}

/**
 * Build the list of channels to post to for a given connector config + global config.
 * Respects disableCentralChannel opt-out and slack.disabled flag.
 * @param {object} connectorConfig  - Single connector config entry
 * @param {object} globalConfig     - Full merged global config
 * @returns {string[]} Deduplicated list of channel names/IDs
 */
export function resolveChannels(connectorConfig, globalConfig) {
  const channels = new Set();

  if (connectorConfig.slackChannel) {
    channels.add(connectorConfig.slackChannel);
  }

  if (
    globalConfig.slack.centralChannel &&
    !connectorConfig.disableCentralChannel
  ) {
    channels.add(globalConfig.slack.centralChannel);
  }

  return [...channels];
}
