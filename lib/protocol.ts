import { filterCitationsToLocalDataset } from "@/lib/agent";
import { agentModes, standardAgentLimitations, type AgentMode } from "@/lib/agent";
import { getAllPeptides } from "@/lib/data";
import { safeJsonParse } from "@/lib/json";
import { generateWithCopilotCompatibleAPI } from "@/lib/llm";
import { buildProtocolSystemPrompt, buildProtocolUserPrompt } from "@/lib/prompts";
import { DISCLAIMER, sanitizeMedicalClaims, withDisclaimer } from "@/lib/safety";
import { uniqueBy } from "@/lib/utils";
import type { Citation, Peptide } from "@/types/peptide";

export type ProtocolProvider = "local" | "copilot";
export type ProtocolResponseMode = AgentMode | "fallback-local";
export type ProtocolBuilderGoal =
  | "recovery"
  | "longevity"
  | "sleep"
  | "fat_loss"
  | "inflammation"
  | "cognitive_support"
  | "skin";
export type ProtocolRiskLevel = "conservative" | "balanced" | "experimental";

export const allowedProtocolGoals: ProtocolBuilderGoal[] = [
  "recovery",
  "longevity",
  "sleep",
  "fat_loss",
  "inflammation",
  "cognitive_support",
  "skin",
];

export const allowedProtocolRiskLevels: ProtocolRiskLevel[] = [
  "conservative",
  "balanced",
  "experimental",
];

export interface ProtocolInput {
  goal: ProtocolBuilderGoal;
  riskLevel: ProtocolRiskLevel;
  mode: AgentMode;
  provider: ProtocolProvider;
}

export interface ProtocolStackItem {
  peptide: string;
  role_in_stack: string;
  rationale: string;
  research_context: string;
  evidence_level: string;
  safety_notes: string;
  dosing_context: string;
  citations: Citation[];
}

export interface ExcludedProtocolOption {
  peptide: string;
  reason: string;
}

export interface ProtocolResponse {
  agent: "PeptBase Analyst";
  mode: ProtocolResponseMode;
  provider: ProtocolProvider;
  query_type: "protocol_builder";
  goal: string;
  risk_level: string;
  stack: ProtocolStackItem[];
  stack_rationale: string;
  risk_notes: string[];
  excluded_options: ExcludedProtocolOption[];
  limitations: string[];
  disclaimer: string;
  provider_error?: string;
}

type ProtocolValidationResult =
  | {
      ok: true;
      value: ProtocolInput;
    }
  | {
      ok: false;
      error: string;
    };

interface BuildProtocolParams {
  goal: ProtocolBuilderGoal;
  riskLevel: ProtocolRiskLevel;
  selectedPeptides: Peptide[];
  excludedOptions: ExcludedProtocolOption[];
  mode: AgentMode;
  provider: ProtocolProvider;
  responseMode?: ProtocolResponseMode;
  providerError?: string;
}

interface ScoredPeptide {
  peptide: Peptide;
  score: number;
}

const goalTerms: Record<ProtocolBuilderGoal, string[]> = {
  recovery: ["recovery", "tissue", "repair", "inflammation"],
  longevity: ["longevity", "growth hormone", "growth_hormone", "metabolic", "recovery"],
  sleep: ["sleep", "recovery", "growth hormone", "growth_hormone"],
  fat_loss: ["fat loss", "fat_loss", "metabolic", "growth hormone", "growth_hormone"],
  inflammation: ["inflammation", "immune", "tissue"],
  cognitive_support: ["cognitive", "neuro", "focus"],
  skin: ["skin", "collagen", "tissue", "repair"],
};

const evidenceScores: Record<string, number> = {
  limited_human: 4,
  early_clinical: 3,
  mixed: 2,
  preclinical: 1,
  research_only: 0,
};

export function validateProtocolInput(body: unknown): ProtocolValidationResult {
  if (!isRecord(body)) {
    return {
      ok: false,
      error: "JSON body must be an object",
    };
  }

  if (
    typeof body.goal !== "string" ||
    !allowedProtocolGoals.includes(body.goal as ProtocolBuilderGoal)
  ) {
    return {
      ok: false,
      error: "goal must be one of the allowed protocol goals",
    };
  }

  if (
    typeof body.risk_level !== "string" ||
    !allowedProtocolRiskLevels.includes(body.risk_level as ProtocolRiskLevel)
  ) {
    return {
      ok: false,
      error: "risk_level must be one of the allowed risk levels",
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

  if (typeof provider !== "string" || !isProtocolProvider(provider)) {
    return {
      ok: false,
      error: "provider must be one of: local, copilot",
    };
  }

  return {
    ok: true,
    value: {
      goal: body.goal as ProtocolBuilderGoal,
      riskLevel: body.risk_level as ProtocolRiskLevel,
      mode: mode as AgentMode,
      provider,
    },
  };
}

export function selectPeptidesForGoal(
  goal: ProtocolBuilderGoal,
  riskLevel: ProtocolRiskLevel,
  peptides: Peptide[],
): Peptide[] {
  const scoredPeptides = peptides
    .map((peptide) => scorePeptideForGoal(peptide, goal))
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (riskLevel === "conservative") {
        return (
          evidenceScore(b.peptide) - evidenceScore(a.peptide) ||
          b.score - a.score ||
          b.peptide.use_cases.length - a.peptide.use_cases.length
        );
      }

      return b.score - a.score || evidenceScore(b.peptide) - evidenceScore(a.peptide);
    });

  const limit = riskLevel === "conservative" ? 2 : riskLevel === "balanced" ? 3 : 4;

  return scoredPeptides.slice(0, limit).map((item) => item.peptide);
}

export function buildExcludedProtocolOptions(
  selectedPeptides: Peptide[],
  goal: ProtocolBuilderGoal,
  peptides: Peptide[] = getAllPeptides(),
): ExcludedProtocolOption[] {
  const selectedSlugs = new Set(selectedPeptides.map((peptide) => peptide.slug));

  return peptides
    .filter((peptide) => !selectedSlugs.has(peptide.slug))
    .map((peptide) => {
      const score = scorePeptideForGoal(peptide, goal).score;
      return {
        peptide: peptide.name,
        reason:
          score > 0
            ? "Matched the goal less strongly than selected local options."
            : `Local use-case tags do not strongly align with ${goal.replace(/_/g, " ")}.`,
      };
    });
}

export function buildLocalProtocolResponse({
  goal,
  riskLevel,
  selectedPeptides,
  excludedOptions,
  mode,
  provider,
  responseMode = mode,
  providerError,
}: BuildProtocolParams): ProtocolResponse {
  const response = withDisclaimer({
    agent: "PeptBase Analyst" as const,
    mode: responseMode,
    provider,
    query_type: "protocol_builder" as const,
    goal,
    risk_level: riskLevel,
    stack: selectedPeptides.map((peptide) => ({
      peptide: peptide.name,
      role_in_stack: buildRoleInStack(peptide, goal),
      rationale: buildStackItemRationale(peptide, goal, riskLevel),
      research_context: textForMode(peptide.research_context, mode),
      evidence_level: peptide.evidence_level,
      safety_notes: textForMode(peptide.safety_notes, mode),
      dosing_context: `Research context only: ${textForMode(peptide.dosing_notes, mode)}`,
      citations: peptide.citations,
    })),
    stack_rationale: buildStackRationale(goal, riskLevel, selectedPeptides),
    risk_notes: buildRiskNotes(riskLevel, selectedPeptides),
    excluded_options: excludedOptionsForMode(excludedOptions, mode),
    limitations: buildProtocolLimitations(goal, riskLevel, selectedPeptides, mode),
    ...(providerError ? { provider_error: providerError } : {}),
  });

  return sanitizeProtocolResponse(response);
}

export async function buildLLMProtocolResponse({
  goal,
  riskLevel,
  selectedPeptides,
  excludedOptions,
  mode,
}: BuildProtocolParams): Promise<ProtocolResponse> {
  const rawResponse = await generateWithCopilotCompatibleAPI(
    [
      {
        role: "system",
        content: buildProtocolSystemPrompt(),
      },
      {
        role: "user",
        content: buildProtocolUserPrompt({
          goal,
          riskLevel,
          mode,
          matchedPeptides: selectedPeptides,
          excludedPeptides: excludedOptions,
        }),
      },
    ],
    {
      temperature: 0.2,
      max_tokens: mode === "deep" ? 1700 : mode === "quick" ? 700 : 1100,
    },
  );

  const parsed = safeJsonParse<unknown>(rawResponse);
  const normalized = normalizeProtocolResponse(parsed);

  if (!normalized) {
    throw new Error("LLM returned invalid JSON");
  }

  const canonicalResponse: ProtocolResponse = {
    ...normalized,
    agent: "PeptBase Analyst",
    mode,
    provider: "copilot",
    query_type: "protocol_builder",
    goal,
    risk_level: riskLevel,
    limitations: uniqueStrings([
      ...normalized.limitations,
      ...buildProtocolLimitations(goal, riskLevel, selectedPeptides, mode),
    ]),
    disclaimer: DISCLAIMER,
  };

  return sanitizeProtocolResponse(
    filterProtocolCitationsToLocalDataset(canonicalResponse, selectedPeptides),
  );
}

export function normalizeProtocolResponse(response: unknown): ProtocolResponse | null {
  if (!isRecord(response)) {
    return null;
  }

  if (
    typeof response.goal !== "string" ||
    typeof response.risk_level !== "string" ||
    typeof response.stack_rationale !== "string" ||
    typeof response.disclaimer !== "string" ||
    !Array.isArray(response.stack) ||
    !Array.isArray(response.risk_notes) ||
    !Array.isArray(response.excluded_options) ||
    !Array.isArray(response.limitations)
  ) {
    return null;
  }

  const stack = response.stack.map(toProtocolStackItem);
  const excludedOptions = response.excluded_options.map(toExcludedOption);

  if (stack.some((item) => item === null) || excludedOptions.some((item) => item === null)) {
    return null;
  }

  return {
    agent: "PeptBase Analyst",
    mode: "research",
    provider: "copilot",
    query_type: "protocol_builder",
    goal: response.goal,
    risk_level: response.risk_level,
    stack: stack.filter((item): item is ProtocolStackItem => Boolean(item)),
    stack_rationale: response.stack_rationale,
    risk_notes: toStringArray(response.risk_notes),
    excluded_options: excludedOptions.filter((item): item is ExcludedProtocolOption =>
      Boolean(item),
    ),
    limitations: toStringArray(response.limitations),
    disclaimer: response.disclaimer,
  };
}

export function filterProtocolCitationsToLocalDataset(
  response: ProtocolResponse,
  matchedPeptides: Peptide[],
): ProtocolResponse {
  const localPeptideNames = new Set(matchedPeptides.map((peptide) => peptide.name));
  let removedCitationCount = 0;

  const stack = response.stack
    .filter((item) => localPeptideNames.has(item.peptide))
    .map((item) => {
      const filteredCitations = filterCitationsToLocalDataset(item.citations, matchedPeptides);
      removedCitationCount += item.citations.length - filteredCitations.length;

      return {
        ...item,
        citations: filteredCitations,
      };
    });
  const removedStackItemCount = response.stack.length - stack.length;

  return {
    ...response,
    stack,
    limitations: uniqueStrings([
      ...response.limitations,
      ...(removedCitationCount > 0
        ? [
            "Some citations were removed because they were not present in the local PeptBase dataset.",
          ]
        : []),
      ...(removedStackItemCount > 0
        ? [
            "Some stack items were removed because they did not match selected local PeptBase peptide records.",
          ]
        : []),
    ]),
  };
}

export function sanitizeProtocolResponse(response: ProtocolResponse): ProtocolResponse {
  return {
    ...response,
    stack: response.stack.map((item) => ({
      ...item,
      role_in_stack: sanitizeMedicalClaims(item.role_in_stack),
      rationale: sanitizeMedicalClaims(item.rationale),
      research_context: sanitizeMedicalClaims(item.research_context),
      safety_notes: sanitizeMedicalClaims(item.safety_notes),
      dosing_context: sanitizeMedicalClaims(item.dosing_context),
    })),
    stack_rationale: sanitizeMedicalClaims(response.stack_rationale),
    risk_notes: response.risk_notes.map(sanitizeMedicalClaims),
    excluded_options: response.excluded_options.map((item) => ({
      ...item,
      reason: sanitizeMedicalClaims(item.reason),
    })),
    limitations: response.limitations.map(sanitizeMedicalClaims),
  };
}

function scorePeptideForGoal(peptide: Peptide, goal: ProtocolBuilderGoal): ScoredPeptide {
  const searchableText = [
    peptide.category,
    peptide.summary,
    peptide.mechanism_of_action,
    peptide.research_context,
    peptide.safety_notes,
    ...peptide.use_cases,
  ]
    .join(" ")
    .toLowerCase()
    .replace(/_/g, " ");
  const score = goalTerms[goal].reduce((total, term) => {
    return searchableText.includes(term.replace(/_/g, " ")) ? total + 1 : total;
  }, 0);

  return {
    peptide,
    score,
  };
}

function buildRoleInStack(peptide: Peptide, goal: ProtocolBuilderGoal): string {
  return `${peptide.name} is included as a ${goal.replace(
    /_/g,
    " ",
  )} research-context candidate based on local category and use-case tags.`;
}

function buildStackItemRationale(
  peptide: Peptide,
  goal: ProtocolBuilderGoal,
  riskLevel: ProtocolRiskLevel,
): string {
  return `${peptide.name} matched local ${goal.replace(
    /_/g,
    " ",
  )} selection terms with evidence level ${peptide.evidence_level}. The ${riskLevel} risk setting affects stack size and caution language only.`;
}

function buildStackRationale(
  goal: ProtocolBuilderGoal,
  riskLevel: ProtocolRiskLevel,
  selectedPeptides: Peptide[],
): string {
  if (selectedPeptides.length === 0) {
    return `Local PeptBase context does not strongly support a ${goal.replace(
      /_/g,
      " ",
    )} research stack from the current peptide dataset.`;
  }

  return `This ${goal.replace(
    /_/g,
    " ",
  )} research stack was selected from local PeptBase use-case tags, category, research context, safety notes, and evidence levels using a ${riskLevel} risk posture.`;
}

function buildRiskNotes(
  riskLevel: ProtocolRiskLevel,
  selectedPeptides: Peptide[],
): string[] {
  const notes = [
    "This is a research stack summary, not a recommendation for personal use.",
    "Dosing context is research-context only and does not provide personalized dosing instructions.",
  ];

  if (riskLevel === "conservative") {
    notes.push(
      "Conservative mode uses a smaller stack and emphasizes uncertainty, product quality, route-specific risk, and individual context gaps.",
    );
  }

  if (riskLevel === "balanced") {
    notes.push(
      "Balanced mode includes a moderate local-data stack while preserving uncertainty around human translation and long-term safety.",
    );
  }

  if (riskLevel === "experimental") {
    notes.push(
      "Experimental mode may include earlier-stage research contexts and should be interpreted with stronger caution.",
      "Earlier-stage local evidence does not establish clinical efficacy or suitability for personal use.",
    );
  }

  if (selectedPeptides.length === 0) {
    notes.push("No strong local dataset match was found for this goal.");
  }

  return notes;
}

function buildProtocolLimitations(
  goal: ProtocolBuilderGoal,
  riskLevel: ProtocolRiskLevel,
  selectedPeptides: Peptide[],
  mode: AgentMode,
): string[] {
  const limitations = [
    ...standardAgentLimitations,
    "This protocol output is a research-context summary, not a personalized protocol.",
    "No personalized dosing instructions, cycle instructions, or self-use recommendations are provided.",
  ];

  if (selectedPeptides.length === 0) {
    limitations.push(
      `Local PeptBase dataset support for ${goal.replace(/_/g, " ")} is limited.`,
    );
  }

  if (riskLevel === "experimental") {
    limitations.push(
      "Experimental risk level can include earlier-stage research contexts and requires stronger caution.",
    );
  }

  if (mode === "deep") {
    limitations.push(
      "Deep mode expands only on local fields and does not add external literature or clinical interpretation.",
    );
  }

  return limitations;
}

function excludedOptionsForMode(
  excludedOptions: ExcludedProtocolOption[],
  mode: AgentMode,
): ExcludedProtocolOption[] {
  if (mode === "quick") {
    return excludedOptions.slice(0, 2);
  }

  if (mode === "research") {
    return excludedOptions.slice(0, 4);
  }

  return excludedOptions;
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

function evidenceScore(peptide: Peptide): number {
  return evidenceScores[peptide.evidence_level] ?? 0;
}

function toProtocolStackItem(value: unknown): ProtocolStackItem | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.peptide !== "string" ||
    typeof value.role_in_stack !== "string" ||
    typeof value.rationale !== "string" ||
    typeof value.research_context !== "string" ||
    typeof value.evidence_level !== "string" ||
    typeof value.safety_notes !== "string" ||
    typeof value.dosing_context !== "string" ||
    !Array.isArray(value.citations)
  ) {
    return null;
  }

  const citations = toCitations(value.citations);

  if (!citations) {
    return null;
  }

  return {
    peptide: value.peptide,
    role_in_stack: value.role_in_stack,
    rationale: value.rationale,
    research_context: value.research_context,
    evidence_level: value.evidence_level,
    safety_notes: value.safety_notes,
    dosing_context: value.dosing_context,
    citations,
  };
}

function toExcludedOption(value: unknown): ExcludedProtocolOption | null {
  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.peptide !== "string" || typeof value.reason !== "string") {
    return null;
  }

  return {
    peptide: value.peptide,
    reason: value.reason,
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

  return uniqueBy(citations, (citation) => citation.url);
}

function toStringArray(values: unknown[]): string[] {
  return values.filter((value): value is string => typeof value === "string");
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function isProtocolProvider(value: string): value is ProtocolProvider {
  return value === "local" || value === "copilot";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
