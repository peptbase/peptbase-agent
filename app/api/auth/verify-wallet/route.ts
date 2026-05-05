import { NextResponse } from "next/server";

import { withDisclaimer } from "@/lib/safety";
import {
  cleanupExpiredWalletAuth,
  isValidSolanaAddress,
  normalizeWalletAddress,
  verifyWalletChallenge,
} from "@/lib/wallet-auth";

interface VerifyWalletRequestBody {
  wallet_address?: unknown;
  message?: unknown;
  signature?: unknown;
}

export async function POST(request: Request) {
  let body: VerifyWalletRequestBody;

  try {
    const parsedBody = (await request.json()) as unknown;

    if (!isRecord(parsedBody)) {
      return invalidRequestResponse();
    }

    body = parsedBody;
  } catch {
    return invalidRequestResponse();
  }

  if (
    !isNonEmptyString(body.wallet_address) ||
    !isNonEmptyString(body.message) ||
    !isNonEmptyString(body.signature) ||
    !isValidSolanaAddress(body.wallet_address)
  ) {
    return invalidRequestResponse();
  }

  cleanupExpiredWalletAuth();

  const result = verifyWalletChallenge({
    wallet_address: body.wallet_address,
    message: body.message,
    signature: body.signature,
  });

  if (!result.verified) {
    return NextResponse.json(
      withDisclaimer({
        error: "Wallet verification failed",
        verified: false,
        message: "Invalid or expired wallet challenge/signature.",
      }),
      { status: 401 },
    );
  }

  return NextResponse.json(
    withDisclaimer({
      wallet_address: normalizeWalletAddress(result.wallet_address),
      verified: true,
      access_level: result.access_level,
      session_token: result.session.token,
      expires_at: result.session.expires_at,
    }),
  );
}

function invalidRequestResponse() {
  return NextResponse.json(
    withDisclaimer({
      error: "Invalid request",
      message: "wallet_address, message, and signature are required.",
    }),
    { status: 400 },
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is VerifyWalletRequestBody {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
