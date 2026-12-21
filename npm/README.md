# @clovapi/cli

Install the local unified AI gateway with `npm i -g @clovapi/cli`, then run `clovapi --help` or `clovapi serve`.

The npm tarball contains the CLI and embedded management UI for Windows, Linux and macOS on x64 and ARM64. Installation selects the matching executable locally. No extra binary download or installer is required.

| OS | Installed executable |
|---|---|
| Windows | `%APPDATA%\clovapi\bin\clovapi.exe` |
| macOS / Linux | `~/.config/clovapi/bin/clovapi` |

Set `CLOVAPI_SKIP_SERVICE_INSTALL=1` to skip background service registration.
