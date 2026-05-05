# OpenClaw Integration

PeptBase Agent is an API-first peptide research tool for structured PeptBase peptide profiles, mechanisms, comparisons, protocol research context, safety notes, dosing context, and citations. It is designed to be registered as an external HTTP research tool so OpenClaw can discover and call it without embedding PeptBase logic directly.

## Why API-First

The PeptBase Agent surface is JSON-only and route-based. This keeps the research workflow stable for local development, hosted deployments, OpenClaw tool calls, and future wallet-gated access.

OpenClaw should call PeptBase Agent as a read-only external HTTP tool. The tool should send a request to the configured PeptBase Agent base URL, then consume the returned JSON as structured research context.

## URLs

Local development:

```text
http://localhost:3000
```

Production example:

```text
https://agent.peptbase.xyz
```

## Manifest Files

- `openclaw.plugin.json`: richer plugin-style manifest for OpenClaw-style discovery.
- `openclaw.tool.json`: simpler external HTTP tool manifest for systems that do not use the full plugin format.

## Tools

- `peptbase_ask`: maps to `POST /api/agent`.
- `peptbase_compare`: maps to `POST /api/compare`.
- `peptbase_protocol`: maps to `POST /api/protocol`.
- `peptbase_get_profile`: maps to `GET /api/peptide/{slug}`.

## Example OpenClaw Task Prompts

- "Ask PeptBase what BPC-157 is used for in research context."
- "Compare BPC-157 and TB-500 using PeptBase."
- "Build a conservative recovery research stack from PeptBase."

## Response Behavior

All PeptBase Agent responses are JSON-only. Medical content is research-only and includes the application disclaimer:

```text
This is for research and educational purposes only, not medical advice. PeptBase does not diagnose, treat, cure, or prevent any disease.
```

The LLM-assisted routes use only local PeptBase context passed into the prompt. If the Copilot-compatible provider is unavailable, missing configuration, or returns invalid JSON, the API falls back to deterministic local behavior.

## API Key Header

Protected deployments can require an API key by setting:

```text
PEPTBASE_REQUIRE_API_KEY=true
```

When enabled, OpenClaw should send:

```text
x-peptbase-api-key: your_key
```

The local development default is open mode with `PEPTBASE_REQUIRE_API_KEY=false`.

## Wallet Session Auth

OpenClaw can continue using API key auth for server-to-server tool calls. For most OpenClaw integrations, API key auth is recommended.

Wallet session auth is intended for user-facing gated PeptBase access. If protected mode is enabled, OpenClaw should send either:

```text
x-peptbase-api-key: your_key
```

or:

```text
Authorization: Bearer <session_token>
```

The wallet challenge flow uses `POST /api/auth/challenge` followed by `POST /api/auth/verify-wallet`.
