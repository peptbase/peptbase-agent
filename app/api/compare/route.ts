import { NextResponse } from "next/server";

import { requireApiKeyIfEnabled } from "@/lib/auth";
import {
  buildLLMCompareResponse,
  buildLocalCompareResponse,
  getAvailablePeptideNames,
  validateCompareInput,
} from "@/lib/compare";
import { findPeptidesByNamesAsync, getAllPeptidesAsync } from "@/lib/data";
import { getSafeLLMErrorMessage } from "@/lib/llm";
import { withDisclaimer } from "@/lib/safety";

export async function POST(request: Request) {
  const auth = requireApiKeyIfEnabled(request);

  if (!auth.ok) {
    return NextResponse.json(
      withDisclaimer({
        error: auth.error,
        message: auth.message,
      }),
      { status: auth.status },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      withDisclaimer({
        error: "Invalid JSON body",
      }),
      { status: 400 },
    );
  }

  const validation = validateCompareInput(body);

  if (!validation.ok) {
    return NextResponse.json(
      withDisclaimer({
        error: validation.error,
      }),
      { status: 400 },
    );
  }

  const { requestedPeptides, mode, provider } = validation.value;
  let availablePeptides;
  let matchedPeptides;

  try {
    [availablePeptides, matchedPeptides] = await Promise.all([
      getAllPeptidesAsync(),
      findPeptidesByNamesAsync(requestedPeptides),
    ]);
  } catch (error) {
    return dataSourceErrorResponse(error);
  }

  if (matchedPeptides.length < 2) {
    return NextResponse.json(
      withDisclaimer({
        error: "At least 2 valid peptides must be found in PeptBase data",
        available_peptides: getAvailablePeptideNames(availablePeptides),
      }),
      { status: 400 },
    );
  }

  if (provider === "local") {
    const response = buildLocalCompareResponse({
      requestedPeptides,
      matchedPeptides,
      mode,
      provider,
    });

    return NextResponse.json(
      {
        ...response,
        access_level: auth.access_level,
      },
    );
  }

  try {
    const response = await buildLLMCompareResponse({
      requestedPeptides,
      matchedPeptides,
      mode,
      provider,
    });

    return NextResponse.json(
      {
        ...response,
        access_level: auth.access_level,
      },
    );
  } catch (error) {
    const response = buildLocalCompareResponse({
      requestedPeptides,
      matchedPeptides,
      mode,
      provider,
      responseMode: "fallback-local",
      providerError: getSafeLLMErrorMessage(error),
    });

    return NextResponse.json(
      {
        ...response,
        access_level: auth.access_level,
      },
    );
  }
}

function dataSourceErrorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Failed to load peptide data";

  return NextResponse.json(
    withDisclaimer({
      error: "Data source error",
      message: message.slice(0, 300),
    }),
    { status: 500 },
  );
}
