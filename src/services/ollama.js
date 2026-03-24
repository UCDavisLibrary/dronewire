import { Ollama } from 'ollama';

/**
 * Summarize release note content using the Ollama API.
 * @param {object} params
 * @param {string} params.content      - The formatted release content (from connector.formatForAI())
 * @param {string} params.prompt - Prompt for the summarization task
 * @param {string} params.host         - Ollama host URL (e.g. http://localhost:11434)
 * @param {string} params.model        - Ollama model name (e.g. llama3.2)
 * @param {string} params.apikey       - Ollama API key for authentication
 * @returns {Promise<string>} Summary text
 */
export async function summarize({ content, prompt, host, model, apikey }) {
  const ollama = new Ollama({ 
    host,
    fetch: (url, options = {}) =>
      fetch(url, {
        ...options,
        headers: {
          ...(options.headers || {}),
          Authorization: `Bearer ${apikey}`,
        },
      }),
  });

  const response = await ollama.generate({
    model,
    prompt: `${prompt}\n\nRelease content:\n${content}`,
    // prompt: 'describe a dog in 3 sentences',
    stream: false,
  });
  return response.response.trim();


  // const res = await fetch(`${host}/api/generate`, {
  //   method: 'POST',
  //   headers: {
  //     'Content-Type': 'application/json',
  //     'Authorization': `Bearer ${apikey}`,
  //   },
  //   body: JSON.stringify({
  //     model,
  //     prompt: `${prompt}\n\nRelease content:\n${content}`,
  //     stream: false
  //   }),
  // });

  // console.log('status:', res.status, res.statusText);
  // console.log('content-type:', res.headers.get('content-type'));

  // const text = await res.text();
  // console.log('raw body:', text);
  // throw new Error('Ollama API call failed');
}
