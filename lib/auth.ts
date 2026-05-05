import { verifyWalletSessionToken } from "@/lib/wallet-auth";

export type AccessLevel = "public" | "research" | "premium" | "admin";

export type AuthResult =
  | {
      ok: true;
      access_level: AccessLevel;
    }
  | {
      ok: false;
      status: 401;
      error: "Unauthorized";
      message: "Missing or invalid PeptBase API key.";
    };

const apiKeyHeaderName = "x-peptbase-api-key";
const walletSessionHeaderName = "x-peptbase-wallet-session";

export function getApiKeyFromRequest(req: Request): string | null {
  const apiKey = req.headers.get(apiKeyHeaderName);
  return apiKey && apiKey.trim().length > 0 ? apiKey.trim() : null;
}

export function isApiKeyRequired(): boolean {
  return process.env.PEPTBASE_REQUIRE_API_KEY === "true";
}

export function verifyApiKey(req: Request): boolean {
  const configuredApiKey = process.env.PEPTBASE_API_KEY;
  const requestApiKey = getApiKeyFromRequest(req);

  if (!configuredApiKey || !requestApiKey) {
    return false;
  }

  return requestApiKey === configuredApiKey;
}

export function getBearerTokenFromRequest(req: Request): string | null {
  const authorizationHeader = req.headers.get("authorization");

  if (!authorizationHeader) {
    return null;
  }

  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function getAccessLevelFromRequest(req: Request): AccessLevel {
  if (verifyApiKey(req)) {
    return "admin";
  }

  const walletSessionToken =
    getBearerTokenFromRequest(req) ?? req.headers.get(walletSessionHeaderName);
  const walletSession = walletSessionToken
    ? verifyWalletSessionToken(walletSessionToken.trim())
    : null;

  if (walletSession) {
    return walletSession.access_level;
  }

  return "public";
}

export function requireApiKeyIfEnabled(req: Request): AuthResult {
  if (!isApiKeyRequired()) {
    return {
      ok: true,
      access_level: getAccessLevelFromRequest(req),
    };
  }

  if (verifyApiKey(req)) {
    return {
      ok: true,
      access_level: "admin",
    };
  }

  const accessLevel = getAccessLevelFromRequest(req);

  if (accessLevel !== "public") {
    return {
      ok: true,
      access_level: accessLevel,
    };
  }

  return {
    ok: false,
    status: 401,
    error: "Unauthorized",
    message: "Missing or invalid PeptBase API key.",
  };
}
