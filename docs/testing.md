# Testing

This milestone adds lightweight local validation for the PeptBase Agent API. The tests assume the Next.js server is already running and use native Node.js `fetch`; no extra dependencies are required.

## Open-Mode Tests

Open mode is the default local development mode. API key enforcement is disabled.

1. Set:

```bash
PEPTBASE_REQUIRE_API_KEY=false
PEPTBASE_DATA_SOURCE=local
```

2. Run the dev server in one terminal:

```bash
npm run dev
```

3. Run the API tests in another terminal:

```bash
npm run test:api
```

## Protected-Mode Tests

Protected mode validates optional API key enforcement.

1. Set:

```bash
PEPTBASE_REQUIRE_API_KEY=true
PEPTBASE_API_KEY=test_secret_key
```

2. Run the dev server:

```bash
npm run dev
```

3. Run the protected API tests:

```bash
npm run test:protected
```

## Copilot Fallback Test

`npm run test:api` includes a Copilot provider fallback check for `/api/agent`.

If `COPILOT_API_KEY` is missing, the endpoint should fall back to deterministic local behavior and still return valid JSON. If `COPILOT_API_KEY` exists, the endpoint may call the configured provider, but it should still return valid JSON or fall back locally if the provider fails.

## Coverage

The local test scripts cover:

- Health endpoint
- Data source status in `/api/health`
- Peptide profile lookup
- Agent endpoint
- Compare endpoint
- Protocol endpoint
- Wallet challenge creation
- Wallet verification failure for invalid signatures
- Invalid input cases
- OpenClaw manifest validity
- API key protection

Manual valid-signature wallet testing is documented in `scripts/test-wallet-auth-manual.md`.
