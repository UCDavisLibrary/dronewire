export const defaults = {
  server: {
    port: 3847,
    host: 'localhost',
  },
  ollama: {
    host: 'http://localhost:11434',
    model: 'llama3.2',
    systemPrompt: 'Summarize the following release notes in 2-3 concise bullet points. Be brief and focus on what changed for users.',
  },
  slack: {
    disabled: false,
    token: null,
    centralChannel: null,
  },
  disableCron: false,
  initialLookbackDate: null,
  connectors: [],
};
