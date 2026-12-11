---
title: "How to Share Your Local AI Gateway with Remote Linux Servers and Containers Over SSH"
description: "Use ssh -R reverse port forwarding to expose your laptop's 27483 gateway inside remote Linux dev boxes without copying API keys or OAuth tokens onto remote servers."
date: "2027-01-27"
---

When developing over VS Code Remote-SSH or working inside cloud Linux dev boxes, keeping AI credentials in sync gets awkward fast: running browser OAuth flows on a headless server is painful, and copying production API keys into remote `.bashrc` files expands your blast radius. A single **SSH reverse tunnel (`ssh -R`)** lets the remote shell call your laptop's unified local gateway directly—with zero secrets stored on the remote machine.

## What problem this solves

- **Zero secrets on the remote server**: API keys, OAuth refresh tokens, and proxy settings remain strictly on your local workstation. Remote tools simply use `http://127.0.0.1:27483/v1` and a placeholder key (`clovapi`).
- **Use OAuth subscriptions on headless Linux**: Drive Claude Code, OpenCode, or Codex on a remote server using the OAuth login already active on your laptop.
- **Standalone headless mode also supported**: When a remote box needs to run unattended after SSH disconnects, `@clovapi/cli` runs as a lightweight background daemon without a GUI.

## Option 1: Reverse-tunnel your laptop's gateway (Recommended for dev boxes)

Start the local gateway on your workstation first:

```bash
clovapi proxy start
clovapi proxy health --json
```

Connect to your remote server with `-R 27483:127.0.0.1:27483` (binds strictly to remote loopback `127.0.0.1`):

```bash
ssh -R 27483:127.0.0.1:27483 user@remote-dev-box
```

Or persist it in `~/.ssh/config` so every session forwards automatically:

```sshconfig
Host remote-dev-box
  HostName 10.20.30.40
  User ubuntu
  RemoteForward 127.0.0.1:27483 127.0.0.1:27483
  ServerAliveInterval 30
```

Inside the remote Linux shell, verify connectivity and run any agent:

```bash
# Verify the remote box sees your laptop's aggregated models
curl http://127.0.0.1:27483/v1/models

# Run Claude Code remotely using your local provider pool
export ANTHROPIC_BASE_URL=http://127.0.0.1:27483
export ANTHROPIC_AUTH_TOKEN=clovapi
export ANTHROPIC_MODEL=gemini/gemini-4-carbon
claude
```

## Option 2: Run the CLI gateway directly on headless Linux

For unattended workloads that must outlive SSH sessions, install the CLI directly on Linux:

```bash
npm i -g @clovapi/cli
clovapi add \
  --name deepseek \
  --api-style chat \
  --base-url https://api.deepseek.com/v1 \
  --api-key YOUR_DEEPSEEK_KEY \
  --model deepseek-chat

clovapi proxy start
clovapi proxy status --json
```

To inspect the remote Web UI (`clovapi serve --no-proxy`) safely from your local browser, forward port `27484`:

```bash
ssh -L 27484:127.0.0.1:27484 user@remote-dev-box
```

## Caveats and boundaries

- **Avoid port collisions**: If the remote machine already runs a local gateway on `27483`, forward to an alternate remote loopback port such as `-R 27583:127.0.0.1:27483` and update your remote `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL`.
- **Tunnel lifetime**: `RemoteForward` stays active only while the SSH connection is open; use Option 2 for persistent background jobs.
- **Keep admin UI loopback-only**: `clovapi serve` binds exclusively to `127.0.0.1:27484`—never expose the management UI to public interfaces.
