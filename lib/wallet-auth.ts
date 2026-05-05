import { randomBytes, randomUUID } from "node:crypto";

import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import nacl from "tweetnacl";

import type { AccessLevel } from "@/lib/auth";

export interface WalletChallenge {
  wallet_address: string;
  nonce: string;
  message: string;
  issued_at: string;
  expires_at: string;
}

export interface WalletSession {
  token: string;
  wallet_address: string;
  access_level: AccessLevel;
  expires_at: string;
}

export interface VerifyWalletInput {
  wallet_address: string;
  message: string;
  signature: string;
}

export type WalletVerifyResult =
  | {
      verified: true;
      wallet_address: string;
      access_level: AccessLevel;
      session: WalletSession;
    }
  | {
      verified: false;
      message: string;
    };

interface WalletAuthStore {
  challenges: Map<string, WalletChallenge>;
  sessions: Map<string, WalletSession>;
}

// Local development only. Production should store challenges and sessions in
// Redis, Postgres, or another durable shared store with rate limiting.
const globalWalletAuthStore = globalThis as typeof globalThis & {
  __peptbaseWalletAuthStore?: WalletAuthStore;
};
const walletAuthStore =
  globalWalletAuthStore.__peptbaseWalletAuthStore ??
  (globalWalletAuthStore.__peptbaseWalletAuthStore = {
    challenges: new Map<string, WalletChallenge>(),
    sessions: new Map<string, WalletSession>(),
  });
const challenges = walletAuthStore.challenges;
const sessions = walletAuthStore.sessions;

export function normalizeWalletAddress(walletAddress: string): string {
  return walletAddress.trim();
}

export function isValidSolanaAddress(walletAddress: string): boolean {
  try {
    new PublicKey(normalizeWalletAddress(walletAddress));
    return true;
  } catch {
    return false;
  }
}

export function generateNonce(): string {
  if (typeof randomUUID === "function") {
    return randomUUID();
  }

  return randomBytes(16).toString("hex");
}

export function buildChallengeMessage(params: {
  wallet_address: string;
  nonce: string;
  issued_at: string;
  expires_at: string;
}): string {
  return [
    "Sign in to PeptBase",
    "",
    `Wallet: ${params.wallet_address}`,
    `Nonce: ${params.nonce}`,
    `Issued At: ${params.issued_at}`,
    `Expires At: ${params.expires_at}`,
  ].join("\n");
}

export function createWalletChallenge(walletAddress: string): WalletChallenge {
  const normalizedWalletAddress = normalizeWalletAddress(walletAddress);

  if (!isValidSolanaAddress(normalizedWalletAddress)) {
    throw new Error("Invalid Solana wallet address.");
  }

  cleanupExpiredWalletAuth();

  const nonce = generateNonce();
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + getChallengeTtlMs());
  const challenge: WalletChallenge = {
    wallet_address: normalizedWalletAddress,
    nonce,
    issued_at: issuedAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    message: buildChallengeMessage({
      wallet_address: normalizedWalletAddress,
      nonce,
      issued_at: issuedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
    }),
  };

  challenges.set(nonce, challenge);

  return challenge;
}

export function findChallengeFromMessage(message: string): WalletChallenge | null {
  const nonce = parseNonceFromMessage(message);

  if (!nonce) {
    return null;
  }

  return challenges.get(nonce) ?? null;
}

export function isChallengeExpired(challenge: WalletChallenge): boolean {
  return Date.parse(challenge.expires_at) <= Date.now();
}

export function verifySolanaSignature(params: {
  wallet_address: string;
  message: string;
  signature: string;
}): boolean {
  try {
    const publicKey = new PublicKey(normalizeWalletAddress(params.wallet_address));
    const signatureBytes = bs58.decode(params.signature);
    const messageBytes = new TextEncoder().encode(params.message);

    return nacl.sign.detached.verify(messageBytes, signatureBytes, publicKey.toBytes());
  } catch {
    return false;
  }
}

export function createWalletSession(
  walletAddress: string,
  accessLevel: AccessLevel,
): WalletSession {
  const token = `${generateNonce()}.${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + getSessionTtlMs()).toISOString();
  const session: WalletSession = {
    token,
    wallet_address: normalizeWalletAddress(walletAddress),
    access_level: accessLevel,
    expires_at: expiresAt,
  };

  sessions.set(token, session);

  return session;
}

export function verifyWalletSessionToken(token: string): WalletSession | null {
  const session = sessions.get(token);

  if (!session) {
    return null;
  }

  if (Date.parse(session.expires_at) <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  return session;
}

export function cleanupExpiredWalletAuth(): void {
  const now = Date.now();

  for (const [nonce, challenge] of challenges.entries()) {
    if (Date.parse(challenge.expires_at) <= now) {
      challenges.delete(nonce);
    }
  }

  for (const [token, session] of sessions.entries()) {
    if (Date.parse(session.expires_at) <= now) {
      sessions.delete(token);
    }
  }
}

export function verifyWalletChallenge(input: VerifyWalletInput): WalletVerifyResult {
  cleanupExpiredWalletAuth();

  const walletAddress = normalizeWalletAddress(input.wallet_address);

  if (!walletAddress || !input.message.trim() || !input.signature.trim()) {
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  if (!isValidSolanaAddress(walletAddress)) {
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  const challenge = findChallengeFromMessage(input.message);

  if (!challenge) {
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  if (isChallengeExpired(challenge)) {
    challenges.delete(challenge.nonce);
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  if (challenge.wallet_address !== walletAddress || challenge.message !== input.message) {
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  if (
    !verifySolanaSignature({
      wallet_address: walletAddress,
      message: input.message,
      signature: input.signature,
    })
  ) {
    return {
      verified: false,
      message: "Invalid or expired wallet challenge/signature.",
    };
  }

  challenges.delete(challenge.nonce);

  const session = createWalletSession(walletAddress, "research");

  return {
    verified: true,
    wallet_address: walletAddress,
    access_level: "research",
    session,
  };
}

function parseNonceFromMessage(message: string): string | null {
  const match = message.match(/^Nonce:\s*(.+)$/m);
  return match?.[1]?.trim() ?? null;
}

function getChallengeTtlMs(): number {
  const minutes = Number.parseInt(
    process.env.PEPTBASE_WALLET_CHALLENGE_TTL_MINUTES ?? "",
    10,
  );
  const safeMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 10;

  return safeMinutes * 60 * 1000;
}

function getSessionTtlMs(): number {
  const hours = Number.parseInt(process.env.PEPTBASE_WALLET_SESSION_TTL_HOURS ?? "", 10);
  const safeHours = Number.isFinite(hours) && hours > 0 ? hours : 24;

  return safeHours * 60 * 60 * 1000;
}
