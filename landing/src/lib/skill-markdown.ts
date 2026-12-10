import { getPublicSiteUrlFromRequest } from "@/lib/site";

export function buildSkillMarkdown(siteUrl: string): string {
  const baseUrl = siteUrl.replace(/\/+$/, "");

  return `# clovapi skill

Use this skill when a user wants to configure providers, run the local unified AI API gateway, convert between OpenAI / Anthropic / Gemini protocols, or inspect local proxy call logs with clovapi.

## What clovapi does

clovapi is a minimalist, lightweight, high-speed local unified AI API gateway and multi-provider manager. It aggregates 12+ built-in API presets (OpenAI, Anthropic, Google Gemini, DeepSeek, Kimi, Zhipu GLM, Volcengine Ark, Qwen, OpenRouter, SiliconFlow, Groq, xAI), Custom APIs, Claude / Codex OAuth subscriptions, and local Ollama behind one localhost gateway:

- OpenAI base URL: \`http://127.0.0.1:27483/v1\` (\`/v1/models\`, \`/v1/chat/completions\`, \`/v1/responses\`)
- Anthropic & Gemini base URL: \`http://127.0.0.1:27483\` (\`/v1/messages\`, \`/v1beta/models/{model}:generateContent\`)
- Embedded Web UI: \`clovapi serve\` -> \`http://127.0.0.1:27484\`

## Routing & protocol transcoding

- **Exact \`provider/model\` routing**: e.g. \`deepseek/deepseek-chat\` or \`openrouter/anthropic/claude-sonnet-4\`.
- **Bare-model priority failover**: passing a bare model ID tries matching enabled backends in configured priority order.
- **Bidirectional transcoding**: translates OpenAI Chat Completions, OpenAI Responses, Anthropic Messages, and Google Gemini requests/responses including SSE streaming, tool calls, reasoning, and token usage.

## CLI workflow

\`\`\`bash
# Install CLI
npm i -g @clovapi/cli

# Save a provider profile (connectivity tested before save)
clovapi add --name DeepSeek --api-style chat --base-url https://api.deepseek.com/v1 --api-key YOUR_KEY --model deepseek-chat

# Or connect Claude / Codex OAuth subscription
clovapi auth login --provider codex

# Start the local unified gateway
clovapi proxy start

# Launch the embedded four-tab browser Web UI (Providers / Call Logs / System Logs / Settings) on http://127.0.0.1:27484
clovapi serve
\`\`\`

## Calling the local gateway

\`\`\`bash
curl http://127.0.0.1:27483/v1/models

curl http://127.0.0.1:27483/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -d '{"model":"deepseek/deepseek-chat","messages":[{"role":"user","content":"Hello"}]}'
\`\`\`

## Local storage & logs

- Profiles: \`~/.config/clovapi/profiles.json\` (macOS/Linux) or \`%APPDATA%\\clovapi\\profiles.json\` (Windows).
- Call logs (SQLite): \`clovapi proxy logs list\`, \`clovapi proxy logs read <id>\`, \`clovapi proxy logs export --out call-logs.jsonl\`.
- System logs (SQLite): \`clovapi proxy syslogs list\`.

## References

- Website: ${baseUrl}
- Docs: ${baseUrl}/en/docs
- Providers & presets: ${baseUrl}/en/models
- Skill markdown: ${baseUrl}/skill.md
- GitHub: https://github.com/joohw/clovapi
`;
}

export function buildSkillMarkdownFromRequest(host?: string): string {
  return buildSkillMarkdown(getPublicSiteUrlFromRequest(host));
}
