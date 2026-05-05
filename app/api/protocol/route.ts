import { NextResponse } from "next/server";

import { requireApiKeyIfEnabled } from "@/lib/auth";
import { getAllPeptidesAsync } from "@/lib/data";
import { getSafeLLMErrorMessage } from "@/lib/llm";
import {
  allowedProtocolGoals,
  allowedProtocolRiskLevels,
  buildExcludedProtocolOptions,
  buildLLMProtocolResponse,
  buildLocalProtocolResponse,
  selectPeptidesForGoal,
  validateProtocolInput,
} from "@/lib/protocol";
import { withDisclaimer } from "@/lib/safety";
import type { Peptide } from "@/types/peptide";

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
        allowed_goals: allowedProtocolGoals,
        allowed_risk_levels: allowedProtocolRiskLevels,
      }),
      { status: 400 },
    );
  }

  const validation = validateProtocolInput(body);

  if (!validation.ok) {
    return NextResponse.json(
      withDisclaimer({
        error: validation.error,
        allowed_goals: allowedProtocolGoals,
        allowed_risk_levels: allowedProtocolRiskLevels,
      }),
      { status: 400 },
    );
  }

  const { goal, riskLevel, mode, provider } = validation.value;
  let peptides: Peptide[];

  try {
    peptides = await getAllPeptidesAsync();
  } catch (error) {
    return dataSourceErrorResponse(error);
  }

  const selectedPeptides = selectPeptidesForGoal(goal, riskLevel, peptides);
  const excludedOptions = buildExcludedProtocolOptions(selectedPeptides, goal, peptides);

  if (provider === "local") {
    const response = buildLocalProtocolResponse({
      goal,
      riskLevel,
      selectedPeptides,
      excludedOptions,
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
    const response = await buildLLMProtocolResponse({
      goal,
      riskLevel,
      selectedPeptides,
      excludedOptions,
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
    const response = buildLocalProtocolResponse({
      goal,
      riskLevel,
      selectedPeptides,
      excludedOptions,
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
