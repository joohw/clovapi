# clovapi Unified API Gateway

clovapi is a lightweight, local-first unified AI API gateway and multi-provider aggregator.

## Domain Glossary

- **Unified Gateway**: Single local HTTP endpoint (`http://127.0.0.1:27483`) serving OpenAI (`/v1/chat/completions`, `/v1/responses`, `/v1/models`), Anthropic (`/v1/messages`), and Gemini (`/v1beta/models/...`) formats.
- **Provider**: An upstream model source configured in `profiles.json` — named API vendor (`kind: "api"`, e.g. DeepSeek, OpenRouter, OpenAI, Anthropic), OAuth subscription (`kind: "subscription"`), or local runtime (`kind: "local"`, Ollama).
- **Provider Slug**: Deterministic URL/prefix identifier derived from a provider name (`provider.Slug(name)`), used in unified model IDs (`{providerSlug}/{modelId}`).
- **Route Backend**: A normalized routing target (`RouteBackend`) linking `(providerId, modelId)` to an upstream endpoint, API style, enabled state, and failover priority.
- **Protocol Bridge**: Bidirectional IR-based transcoding across OpenAI Chat, OpenAI Responses, Anthropic Messages, and Google Gemini (`core/internal/protocol/`).
