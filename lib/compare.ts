import { filterCitationsToLocalDataset } from "@/lib/agent";
import { agentModes, standardAgentLimitations, type AgentMode } from "@/lib/agent";
import { getAllPeptides } from "@/lib/data";
import { safeJsonParse } from "@/lib/json";
import { generateWithCopilotCompatibleAPI } from "@/lib/llm";
import { buildCompareSystemPrompt, buildCompareUserPrompt } from "@/lib/prompts";
import { DISCLAIMER, sanitizeMedicalClaims, withDisclaimer } from "@/lib/safety";
import { uniqueBy } from "@/lib/utils";
import type { Citation, Peptide } from "@/types/peptide";

export type CompareProvider = "local" | "copilot";
export type CompareResponseMode = AgentMode | "fallback-local";

export interface CompareInput {
  requestedPeptides: string[];
  mode: AgentMode;
  provider: CompareProvider;
}

export interface CompareTableItem {
  peptide: string;
  category: string;
  primary_research_context: string;
  mechanism_of_action: string;
  use_cases: string[];
  evidence_level: string;
  safety_notes: string;
  dosing_context: string;
}

export interface BestFitContext {
  context: string;
  peptide: string;
  rationale: string;
}

export interface CompareResponse {
  agent: "PeptBase Analyst";
  mode: CompareResponseMode;
  provider: CompareProvider;
  query_type: "peptide_comparison";
  requested_peptides: string[];
  matched_peptides: string[];
  comparison_summary: string;
  comparison_table: CompareTableItem[];
  best_fit_context: BestFitContext[];
  shared_limitations: string[];
  citations: Citation[];
  disclaimer: string;
  provider_error?: string;
}

type CompareValidationResult =
  | {
      ok: true;
      value: CompareInput;
    }
  | {
      ok: false;
      error: string;
    };

interface BuildCompareParams {
  requestedPeptides: string[];
  matchedPeptides: Peptide[];
  mode: AgentMode;
  provider: CompareProvider;
  responseMode?: CompareResponseMode;
  providerError?: string;
}

export function validateCompareInput(body: unknown): CompareValidationResult {
  if (!isRecord(body)) {
    return {
      ok: false,
      error: "JSON body must be an object",
    };
  }

  if (!Array.isArray(body.peptides)) {
    return {
      ok: false,
      error: "peptides is required and must be an array",
    };
  }

  if (body.peptides.length < 2 || body.peptides.length > 4) {
    return {
      ok: false,
      error: "peptides must include between 2 and 4 peptide slugs or names",
    };
  }

  if (!body.peptides.every((peptide) => typeof peptide === "string")) {
    return {
      ok: false,
      error: "each peptides item must be a string",
    };
  }

  const mode = body.mode ?? "research";

  if (typeof mode !== "string" || !agentModes.includes(mode as AgentMode)) {
    return {
      ok: false,
      error: "mode must be one of: quick, research, deep",
    };
  }

  const provider = body.provider ?? (process.env.COPILOT_API_KEY ? "copilot" : "local");

  if (typeof provider !== "string" || !isCompareProvider(provider)) {
    return {
      ok: false,
      error: "provider must be one of: local, copilot",
    };
  }

  return {
    ok: true,
    value: {
      requestedPeptides: body.peptides.map((peptide) => peptide.trim()).filter(Boolean),
      mode: mode as AgentMode,
      provider,
    },
  };
}

export function buildLocalCompareResponse({
  requestedPeptides,
  matchedPeptides,
  mode,
  provider,
  responseMode = mode,
  providerError,
}: BuildCompareParams): CompareResponse {
  const peptideNames = matchedPeptides.map((peptide) => peptide.name);
  const comparisonTable = matchedPeptides.map((peptide) => ({
    peptide: peptide.name,
    category: peptide.category,
    primary_research_context: textForMode(peptide.research_context, mode),
    mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
    use_cases: useCasesForMode(peptide.use_cases, mode),
    evidence_level: peptide.evidence_level,
    safety_notes: textForMode(peptide.safety_notes, mode),
    dosing_context: `Research context only: ${textForMode(peptide.dosing_notes, mode)}`,
  }));

  const response = withDisclaimer({
    agent: "PeptBase Analyst" as const,
    mode: responseMode,
    provider,
    query_type: "peptide_comparison" as const,
    requested_peptides: requestedPeptides,
    matched_peptides: peptideNames,
    comparison_summary: buildComparisonSummary(matchedPeptides, mode),
    comparison_table: comparisonTable,
    best_fit_context: buildBestFitContext(matchedPeptides, mode),
    shared_limitations: buildCompareLimitations(mode),
    citations: uniqueCitations(matchedPeptides.flatMap((peptide) => peptide.citations)),
    ...(providerError ? { provider_error: providerError } : {}),
  });

  return sanitizeCompareResponse(response);
}

export async function buildLLMCompareResponse({
  requestedPeptides,
  matchedPeptides,
  mode,
}: BuildCompareParams): Promise<CompareResponse> {
  const rawResponse = await generateWithCopilotCompatibleAPI(
    [
      {
        role: "system",
        content: buildCompareSystemPrompt(),
      },
      {
        role: "user",
        content: buildCompareUserPrompt({
          requestedPeptides,
          mode,
          matchedPeptides,
        }),
      },
    ],
    {
      temperature: 0.2,
      max_tokens: mode === "deep" ? 1700 : mode === "quick" ? 700 : 1100,
    },
  );

  const parsed = safeJsonParse<unknown>(rawResponse);
  const normalized = normalizeCompareResponse(parsed);

  if (!normalized) {
    throw new Error("LLM returned invalid JSON");
  }

  const canonicalResponse: CompareResponse = {
    ...normalized,
    agent: "PeptBase Analyst",
    mode,
    provider: "copilot",
    query_type: "peptide_comparison",
    requested_peptides: requestedPeptides,
    matched_peptides: matchedPeptides.map((peptide) => peptide.name),
    shared_limitations: uniqueStrings([
      ...normalized.shared_limitations,
      ...buildCompareLimitations(mode),
    ]),
    disclaimer: DISCLAIMER,
  };

  return sanitizeCompareResponse(
    filterCompareCitationsToLocalDataset(canonicalResponse, matchedPeptides),
  );
}

export function normalizeCompareResponse(response: unknown): CompareResponse | null {
  if (!isRecord(response)) {
    return null;
  }

  if (
    !Array.isArray(response.requested_peptides) ||
    !Array.isArray(response.matched_peptides) ||
    !Array.isArray(response.comparison_table) ||
    !Array.isArray(response.best_fit_context) ||
    !Array.isArray(response.shared_limitations) ||
    !Array.isArray(response.citations) ||
    typeof response.comparison_summary !== "string" ||
    typeof response.disclaimer !== "string"
  ) {
    return null;
  }

  const comparisonTable = response.comparison_table.map(toCompareTableItem);
  const bestFitContext = response.best_fit_context.map(toBestFitContext);
  const citations = toCitations(response.citations);

  if (
    comparisonTable.some((item) => item === null) ||
    bestFitContext.some((item) => item === null) ||
    citations === null
  ) {
    return null;
  }

  return {
    agent: "PeptBase Analyst",
    mode: "research",
    provider: "copilot",
    query_type: "peptide_comparison",
    requested_peptides: toStringArray(response.requested_peptides),
    matched_peptides: toStringArray(response.matched_peptides),
    comparison_summary: response.comparison_summary,
    comparison_table: comparisonTable.filter((item): item is CompareTableItem =>
      Boolean(item),
    ),
    best_fit_context: bestFitContext.filter((item): item is BestFitContext =>
      Boolean(item),
    ),
    shared_limitations: toStringArray(response.shared_limitations),
    citations,
    disclaimer: response.disclaimer,
  };
}

export function filterCompareCitationsToLocalDataset(
  response: CompareResponse,
  matchedPeptides: Peptide[],
): CompareResponse {
  const localPeptideNames = new Set(matchedPeptides.map((peptide) => peptide.name));
  const filteredCitations = filterCitationsToLocalDataset(response.citations, matchedPeptides);
  const removedCitationCount = response.citations.length - filteredCitations.length;
  const comparisonTable = response.comparison_table.filter((item) =>
    localPeptideNames.has(item.peptide),
  );
  const bestFitContext = response.best_fit_context.filter((item) =>
    localPeptideNames.has(item.peptide),
  );
  const removedPeptideFieldCount =
    response.comparison_table.length -
    comparisonTable.length +
    response.best_fit_context.length -
    bestFitContext.length;

  return {
    ...response,
    citations: filteredCitations,
    comparison_table: comparisonTable,
    best_fit_context: bestFitContext,
    shared_limitations: uniqueStrings([
      ...response.shared_limitations,
      ...(removedCitationCount > 0
        ? [
            "Some citations were removed because they were not present in the local PeptBase dataset.",
          ]
        : []),
      ...(removedPeptideFieldCount > 0
        ? [
            "Some comparison items were removed because they did not match local PeptBase peptide records.",
          ]
        : []),
    ]),
  };
}

export function sanitizeCompareResponse(response: CompareResponse): CompareResponse {
  return {
    ...response,
    comparison_summary: sanitizeMedicalClaims(response.comparison_summary),
    comparison_table: response.comparison_table.map((item) => ({
      ...item,
      primary_research_context: sanitizeMedicalClaims(item.primary_research_context),
      mechanism_of_action: sanitizeMedicalClaims(item.mechanism_of_action),
      safety_notes: sanitizeMedicalClaims(item.safety_notes),
      dosing_context: sanitizeMedicalClaims(item.dosing_context),
    })),
    best_fit_context: response.best_fit_context.map((item) => ({
      ...item,
      rationale: sanitizeMedicalClaims(item.rationale),
    })),
    shared_limitations: response.shared_limitations.map(sanitizeMedicalClaims),
  };
}

export function getAvailablePeptideNames(peptides: Peptide[] = getAllPeptides()): string[] {
  return peptides.map((peptide) => peptide.name);
}

function buildComparisonSummary(peptides: Peptide[], mode: AgentMode): string {
  const names = peptides.map((peptide) => peptide.name).join(", ");

  if (mode === "quick") {
    return `Local PeptBase comparison for ${names}. This is a research-context comparison only.`;
  }

  if (mode === "deep") {
    return `Local PeptBase comparison for ${names}, covering category, mechanism, research context, use-case tags, evidence level, safety notes, dosing context, and local citations. This is not a general ranking and does not identify a peptide as better overall.`;
  }

  return `Local PeptBase comparison for ${names}, using curated peptide summaries, mechanisms, research context, safety notes, dosing context, evidence levels, and citations.`;
}

function buildBestFitContext(peptides: Peptide[], mode: AgentMode): BestFitContext[] {
  const items = peptides.flatMap((peptide) =>
    peptide.use_cases.slice(0, mode === "quick" ? 1 : 2).map((useCase) => ({
      context: useCase,
      peptide: peptide.name,
      rationale: `${peptide.name} may be a better fit for this research context in the local dataset because it is tagged with ${useCase} and categorized as ${peptide.category}.`,
    })),
  );

  return uniqueBy(items, (item) => `${item.context}:${item.peptide}`).slice(
    0,
    mode === "quick" ? 2 : mode === "research" ? 4 : 6,
  );
}

function buildCompareLimitations(mode: AgentMode): string[] {
  const limitations = [
    ...standardAgentLimitations,
    "This comparison is based on local PeptBase records and is not a recommendation for personal use.",
    "Dosing context is research-context only and does not provide personalized dosing instructions.",
  ];

  if (mode === "deep") {
    limitations.push(
      "Deep mode expands only on local fields and does not add external literature or clinical interpretation.",
      "Best-fit context is based on local use-case tags and should not be read as an overall ranking.",
    );
  }

  return limitations;
}

function useCasesForMode(useCases: string[], mode: AgentMode): string[] {
  return mode === "quick" ? useCases.slice(0, 2) : useCases;
}

function textForMode(text: string, mode: AgentMode): string {
  if (mode === "quick") {
    return firstSentences(text, 1);
  }

  if (mode === "research") {
    return firstSentences(text, 2);
  }

  return text;
}

function firstSentences(text: string, count: number): string {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  return sentences ? sentences.slice(0, count).join(" ").replace(/\s+/g, " ").trim() : text;
}

function toCompareTableItem(value: unknown): CompareTableItem | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.peptide !== "string" ||
    typeof value.category !== "string" ||
    typeof value.primary_research_context !== "string" ||
    typeof value.mechanism_of_action !== "string" ||
    typeof value.evidence_level !== "string" ||
    typeof value.safety_notes !== "string" ||
    typeof value.dosing_context !== "string" ||
    !Array.isArray(value.use_cases)
  ) {
    return null;
  }

  return {
    peptide: value.peptide,
    category: value.category,
    primary_research_context: value.primary_research_context,
    mechanism_of_action: value.mechanism_of_action,
    use_cases: toStringArray(value.use_cases),
    evidence_level: value.evidence_level,
    safety_notes: value.safety_notes,
    dosing_context: value.dosing_context,
  };
}

function toBestFitContext(value: unknown): BestFitContext | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.context !== "string" ||
    typeof value.peptide !== "string" ||
    typeof value.rationale !== "string"
  ) {
    return null;
  }

  return {
    context: value.context,
    peptide: value.peptide,
    rationale: value.rationale,
  };
}

function toCitations(values: unknown[]): Citation[] | null {
  const citations: Citation[] = [];

  for (const value of values) {
    if (!isRecord(value)) {
      return null;
    }

    if (
      typeof value.title !== "string" ||
      typeof value.authors !== "string" ||
      typeof value.source !== "string" ||
      typeof value.year !== "number" ||
      typeof value.url !== "string"
    ) {
      return null;
    }

    citations.push({
      title: value.title,
      authors: value.authors,
      source: value.source,
      year: value.year,
      url: value.url,
    });
  }

  return citations;
}

function uniqueCitations(citations: Citation[]): Citation[] {
  return uniqueBy(citations, (citation) => citation.url);
}

function toStringArray(values: unknown[]): string[] {
  return values.filter((value): value is string => typeof value === "string");
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function isCompareProvider(value: string): value is CompareProvider {
  return value === "local" || value === "copilot";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
