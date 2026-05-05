import { NextResponse } from "next/server";

import {
  cleanupExpiredWalletAuth,
  createWalletChallenge,
  isValidSolanaAddress,
  normalizeWalletAddress,
} from "@/lib/wallet-auth";
import { withDisclaimer } from "@/lib/safety";

interface ChallengeRequestBody {
  wallet_address?: unknown;
}

export async function POST(request: Request) {
  let body: ChallengeRequestBody;

  try {
    const parsedBody = (await request.json()) as unknown;

    if (!isRecord(parsedBody)) {
      return invalidRequestResponse();
    }

    body = parsedBody;
  } catch {
    return invalidRequestResponse();
  }

  if (typeof body.wallet_address !== "string") {
    return invalidRequestResponse();
  }

  const walletAddress = normalizeWalletAddress(body.wallet_address);

  if (!walletAddress || !isValidSolanaAddress(walletAddress)) {
    return invalidRequestResponse();
  }

  cleanupExpiredWalletAuth();

  const challenge = createWalletChallenge(walletAddress);

  return NextResponse.json(
    withDisclaimer({
      wallet_address: challenge.wallet_address,
      nonce: challenge.nonce,
      message: challenge.message,
      expires_at: challenge.expires_at,
    }),
  );
}

function invalidRequestResponse() {
  return NextResponse.json(
    withDisclaimer({
      error: "Invalid request",
      message: "A valid Solana wallet_address is required.",
    }),
    { status: 400 },
  );
}

function isRecord(value: unknown): value is ChallengeRequestBody {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
