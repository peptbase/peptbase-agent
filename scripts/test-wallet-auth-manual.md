# Manual Wallet Auth Test

Use this when testing with a real Solana wallet such as Phantom, Solflare, or a test wallet.

## 1. Request Challenge

```bash
curl -X POST http://localhost:3000/api/auth/challenge \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"YOUR_SOLANA_WALLET_ADDRESS"}'
```

Save the returned `message` exactly as returned. Whitespace and newlines must not be changed.

## 2. Sign Message

Sign the exact returned message with the wallet. Export the signature as a base58 string.

## 3. Verify Signature

```bash
curl -X POST http://localhost:3000/api/auth/verify-wallet \
  -H "Content-Type: application/json" \
  -d '{"wallet_address":"YOUR_SOLANA_WALLET_ADDRESS","message":"RETURNED_MESSAGE","signature":"BASE58_SIGNATURE"}'
```

The response should include:

```json
{
  "verified": true,
  "access_level": "research",
  "session_token": "string"
}
```

## 4. Use Session Token

```bash
curl -X POST http://localhost:3000/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SESSION_TOKEN" \
  -d '{"question":"What is BPC-157?","provider":"local"}'
```

Confirm the response includes:

```json
{
  "access_level": "research"
}
```
