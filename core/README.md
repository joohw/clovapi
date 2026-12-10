# clovapi core

Go CLI, local unified API gateway, protocol transcoding bridge, and embedded web admin server.

## Development commands

```bash
go build ./cmd
go test ./...
```

```bash
clovapi proxy start
clovapi proxy status
clovapi profiles load --json
clovapi profiles models --json
clovapi profiles test --provider deepseek --model deepseek-chat --json
```

## Unified gateway endpoints

Default listener: `http://127.0.0.1:27483`

- Unified routes:
  - `GET /v1/models` (aggregated `providerId/modelId` list across enabled providers)
  - `POST /v1/chat/completions`
  - `POST /v1/responses`
  - `POST /v1/messages`
  - `POST /v1beta/models/{model}:generateContent` / `:streamGenerateContent`
- Provider-scoped compatibility routes:
  - `http://127.0.0.1:27483/{providerId}/v1/...`

## Storage

Profiles are stored in:

| OS | Path |
| --- | --- |
| Windows | `%APPDATA%\clovapi\profiles.json` |
| macOS / Linux | `~/.config/clovapi/profiles.json` or `$XDG_CONFIG_HOME/clovapi/profiles.json` |

## Browser UI

Build from the repository root with `npm ci --prefix web` and `npm run build`, then run `core/clovapi serve` (`core\clovapi.exe serve` on Windows). Open `http://127.0.0.1:27484`.
