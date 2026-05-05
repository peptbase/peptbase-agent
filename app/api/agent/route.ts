import { NextResponse } from "next/server";

import {
  agentModes,
  buildAgentAnswer,
  detectIntent,
  detectPeptides,
  filterCitationsToLocalDataset,
  standardAgentLimitations,
  type AgentMode,
  type AgentIntent,
  type AgentAnswer,
} from "@/lib/agent";
import { requireApiKeyIfEnabled, type AccessLevel } from "@/lib/auth";
import { getAllPeptidesAsync } from "@/lib/data";
import { safeJsonParse } from "@/lib/json";
import { generateWithCopilotCompatibleAPI } from "@/lib/llm";
import { buildPeptBaseSystemPrompt, buildPeptBaseUserPrompt } from "@/lib/prompts";
import { DISCLAIMER, sanitizeMedicalClaims, withDisclaimer } from "@/lib/safety";
import type { Citation, Peptide } from "@/types/peptide";

type AgentProvider = "local" | "copilot";
type ResponseMode = AgentMode | "fallback-local";

interface AgentRequestBody {
  question?: unknown;
  mode?: unknown;
  provider?: unknown;
}

interface ParsedLLMResponse {
  answer: AgentAnswer;
  limitations: string[];
  disclaimer: string;
}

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

  let body: AgentRequestBody;

  try {
    const parsedBody = (await request.json()) as unknown;

    if (!isRecord(parsedBody)) {
      return NextResponse.json(
        withDisclaimer({
          error: "JSON body must be an object",
        }),
        { status: 400 },
      );
    }

    body = parsedBody;
  } catch {
    return NextResponse.json(
      withDisclaimer({
        error: "Invalid JSON body",
      }),
      { status: 400 },
    );
  }

  if (typeof body.question !== "string") {
    return NextResponse.json(
      withDisclaimer({
        error: "question is required and must be a string",
      }),
      { status: 400 },
    );
  }

  const question = body.question.trim();

  if (question.length < 3) {
    return NextResponse.json(
      withDisclaimer({
        error: "question must be at least 3 characters long",
      }),
      { status: 400 },
    );
  }

  const mode = body.mode ?? "research";

  if (typeof mode !== "string" || !agentModes.includes(mode as AgentMode)) {
    return NextResponse.json(
      withDisclaimer({
        error: "mode must be one of: quick, research, deep",
      }),
      { status: 400 },
    );
  }

  const provider = body.provider ?? (process.env.COPILOT_API_KEY ? "copilot" : "local");

  if (typeof provider !== "string" || !isAgentProvider(provider)) {
    return NextResponse.json(
      withDisclaimer({
        error: "provider must be one of: local, copilot",
      }),
      { status: 400 },
    );
  }

  const agentMode = mode as AgentMode;
  let availablePeptides: Peptide[];

  try {
    availablePeptides = await getAllPeptidesAsync();
  } catch (error) {
    return dataSourceErrorResponse(error);
  }

  const detectedIntent = detectIntent(question, availablePeptides);
  const matchedPeptides = detectPeptides(question, availablePeptides);

  if (provider === "local" || matchedPeptides.length === 0) {
    return NextResponse.json(
      buildLocalAgentResponse(
        question,
        agentMode,
        detectedIntent,
        matchedPeptides,
        auth.access_level,
        availablePeptides,
      ),
    );
  }

  try {
    const rawLLMResponse = await generateWithCopilotCompatibleAPI(
      [
        {
          role: "system",
          content: buildPeptBaseSystemPrompt(),
        },
        {
          role: "user",
          content: buildPeptBaseUserPrompt({
            question,
            mode: agentMode,
            detectedIntent,
            matchedPeptides,
          }),
        },
      ],
      {
        temperature: 0.2,
        max_tokens: agentMode === "deep" ? 1400 : agentMode === "quick" ? 600 : 900,
      },
    );

    const parsedLLMResponse = safeJsonParse<unknown>(rawLLMResponse);
    const normalizedLLMResponse = normalizeLLMResponse(parsedLLMResponse);

    if (!normalizedLLMResponse) {
      return NextResponse.json(
        buildLocalAgentResponse(
          question,
          agentMode,
          detectedIntent,
          matchedPeptides,
          auth.access_level,
          availablePeptides,
          "fallback-local",
          "LLM returned invalid JSON",
        ),
      );
    }

    const filteredCitations = filterCitationsToLocalDataset(
      normalizedLLMResponse.answer.citations,
      matchedPeptides,
    );
    const removedCitationCount =
      normalizedLLMResponse.answer.citations.length - filteredCitations.length;
    const limitations = ensureStandardLimitations(normalizedLLMResponse.limitations);

    if (removedCitationCount > 0) {
      limitations.push(
        "Some citations were removed because they were not present in the local PeptBase dataset.",
      );
    }

    return NextResponse.json(
      withDisclaimer({
        agent: "PeptBase Analyst",
        mode: agentMode,
        query: question,
        access_level: auth.access_level,
        detected_intent: detectedIntent,
        matched_peptides: matchedPeptides.map((peptide) => peptide.name),
        answer: sanitizeAgentAnswer({
          ...normalizedLLMResponse.answer,
          citations: filteredCitations,
        }),
        limitations: uniqueStrings(limitations),
      }),
    );
  } catch (error) {
    return NextResponse.json(
      buildLocalAgentResponse(
        question,
        agentMode,
        detectedIntent,
        matchedPeptides,
        auth.access_level,
        availablePeptides,
        "fallback-local",
        safeProviderError(error),
      ),
    );
  }
}

function buildLocalAgentResponse(
  question: string,
  mode: AgentMode,
  detectedIntent: AgentIntent,
  matchedPeptides: Peptide[],
  accessLevel: AccessLevel,
  availablePeptides: Peptide[],
  responseMode: ResponseMode = mode,
  providerError?: string,
) {
  const { answer, limitations } = buildAgentAnswer(
    question,
    matchedPeptides,
    detectedIntent,
    mode,
    availablePeptides,
  );

  return withDisclaimer({
    agent: "PeptBase Analyst",
    mode: responseMode,
    query: question,
    access_level: accessLevel,
    detected_intent: detectedIntent,
    matched_peptides: matchedPeptides.map((peptide) => peptide.name),
    answer: sanitizeAgentAnswer(answer),
    limitations,
    ...(providerError ? { provider_error: providerError } : {}),
  });
}

function isRecord(value: unknown): value is AgentRequestBody {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAgentProvider(value: string): value is AgentProvider {
  return value === "local" || value === "copilot";
}

function normalizeLLMResponse(value: unknown): ParsedLLMResponse | null {
  if (!isUnknownRecord(value) || !isUnknownRecord(value.answer)) {
    return null;
  }

  if (!Array.isArray(value.limitations) || typeof value.disclaimer !== "string") {
    return null;
  }

  const answer = toAgentAnswer(value.answer);

  if (!answer) {
    return null;
  }

  return {
    answer,
    limitations: value.limitations.filter((limitation): limitation is string => {
      return typeof limitation === "string" && limitation.trim().length > 0;
    }),
    disclaimer: value.disclaimer,
  };
}

function toAgentAnswer(value: Record<string, unknown>): AgentAnswer | null {
  const summary = value.summary;
  const mechanismOfAction = value.mechanism_of_action;
  const researchContext = value.research_context;
  const safetyNotes = value.safety_notes;
  const dosingNotes = value.dosing_notes;
  const evidenceLevel = value.evidence_level;

  if (
    typeof summary !== "string" ||
    typeof mechanismOfAction !== "string" ||
    typeof researchContext !== "string" ||
    typeof safetyNotes !== "string" ||
    typeof dosingNotes !== "string" ||
    typeof evidenceLevel !== "string"
  ) {
    return null;
  }

  if (!Array.isArray(value.use_cases) || !Array.isArray(value.citations)) {
    return null;
  }

  const citations = toCitations(value.citations);

  if (!citations) {
    return null;
  }

  return {
    summary,
    mechanism_of_action: mechanismOfAction,
    research_context: researchContext,
    use_cases: value.use_cases.filter((useCase): useCase is string => {
      return typeof useCase === "string";
    }),
    safety_notes: safetyNotes,
    dosing_notes: dosingNotes,
    evidence_level: evidenceLevel,
    citations,
  };
}

function toCitations(value: unknown[]): Citation[] | null {
  const citations: Citation[] = [];

  for (const citation of value) {
    if (!isUnknownRecord(citation)) {
      return null;
    }

    if (
      typeof citation.title !== "string" ||
      typeof citation.authors !== "string" ||
      typeof citation.source !== "string" ||
      typeof citation.year !== "number" ||
      typeof citation.url !== "string"
    ) {
      return null;
    }

    citations.push({
      title: citation.title,
      authors: citation.authors,
      source: citation.source,
      year: citation.year,
      url: citation.url,
    });
  }

  return citations;
}

function sanitizeAgentAnswer(answer: AgentAnswer): AgentAnswer {
  return {
    ...answer,
    summary: sanitizeMedicalClaims(answer.summary),
    mechanism_of_action: sanitizeMedicalClaims(answer.mechanism_of_action),
    research_context: sanitizeMedicalClaims(answer.research_context),
    safety_notes: sanitizeMedicalClaims(answer.safety_notes),
    dosing_notes: sanitizeMedicalClaims(answer.dosing_notes),
  };
}

function ensureStandardLimitations(limitations: string[]): string[] {
  return uniqueStrings([...limitations, ...standardAgentLimitations]);
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function safeProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : "LLM provider request failed";
  const apiKey = process.env.COPILOT_API_KEY;
  const sanitized = apiKey ? message.replaceAll(apiKey, "") : message;
  return sanitized.slice(0, 300);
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

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
