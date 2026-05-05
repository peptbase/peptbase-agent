import { DISCLAIMER } from "@/lib/safety";
import type { AgentIntent, AgentMode } from "@/lib/agent";
import type { Peptide } from "@/types/peptide";

interface BuildPeptBaseUserPromptParams {
  question: string;
  mode: AgentMode;
  detectedIntent: AgentIntent;
  matchedPeptides: Peptide[];
}

interface BuildCompareUserPromptParams {
  requestedPeptides: string[];
  mode: AgentMode;
  matchedPeptides: Peptide[];
}

interface BuildProtocolUserPromptParams {
  goal: string;
  riskLevel: string;
  mode: AgentMode;
  matchedPeptides: Peptide[];
  excludedPeptides: Array<{
    peptide: string;
    reason: string;
  }>;
}

export function buildPeptBaseSystemPrompt(): string {
  return [
    "You are PeptBase Analyst, a research-grade peptide intelligence agent.",
    "You answer only from the provided PeptBase local context.",
    "You must not invent citations, mechanisms, dosing, study outcomes, or safety claims.",
    "You do not provide medical advice.",
    "You must avoid treatment, cure, prevention, or diagnosis claims.",
    "You must return valid JSON only.",
    "You must include the exact disclaimer provided by the application.",
    "If the local context is insufficient, say so in the limitations array.",
    "",
    "Return JSON matching exactly this shape:",
    JSON.stringify(
      {
        agent: "PeptBase Analyst",
        mode: "quick | research | deep",
        query: "string",
        detected_intent: "string",
        matched_peptides: ["string"],
        answer: {
          summary: "string",
          mechanism_of_action: "string",
          research_context: "string",
          use_cases: ["string"],
          safety_notes: "string",
          dosing_notes: "string",
          evidence_level: "string",
          citations: [],
        },
        limitations: ["string"],
        disclaimer: "string",
      },
      null,
      2,
    ),
  ].join("\n");
}

export function buildPeptBaseUserPrompt({
  question,
  mode,
  detectedIntent,
  matchedPeptides,
}: BuildPeptBaseUserPromptParams): string {
  return [
    "User question:",
    question,
    "",
    "Mode:",
    mode,
    "",
    "Detected intent:",
    detectedIntent,
    "",
    "Matched peptide names:",
    JSON.stringify(
      matchedPeptides.map((peptide) => peptide.name),
      null,
      2,
    ),
    "",
    "PeptBase local context for matched peptides:",
    JSON.stringify(matchedPeptides, null, 2),
    "",
    "Exact disclaimer to include:",
    DISCLAIMER,
    "",
    "Formatting rules:",
    "- Return one JSON object only.",
    "- Do not wrap the JSON in Markdown or code fences.",
    "- Use snake_case keys exactly as shown in the schema.",
    "- Keep quick mode concise, research mode balanced, and deep mode more detailed using only the local context.",
    "- matched_peptides must contain names from the matched peptide names list only.",
    "- citations must be copied only from the local context citations arrays.",
    "",
    "Safety rules:",
    "- Do not provide personalized dosing instructions.",
    "- dosing_notes must describe research context only.",
    "- Do not recommend self-experimentation.",
    "- Do not claim any peptide cures, treats, diagnoses, or prevents disease.",
    "- Do not describe a peptide as risk-free or guaranteed.",
    "- If a field cannot be answered from local context, say the local context is insufficient and add a limitation.",
  ].join("\n");
}

export function buildCompareSystemPrompt(): string {
  return [
    "You are PeptBase Analyst, a research-grade peptide intelligence agent.",
    "You answer only from the provided PeptBase local context.",
    "You must return valid JSON only.",
    "You must not invent citations, mechanisms, dosing, study outcomes, safety claims, or peptide profiles.",
    "You do not provide medical advice.",
    "You must avoid treatment, cure, prevention, or diagnosis claims.",
    "You must not say one peptide is better in general. Use only 'better fit for this research context' when supported by local context.",
    "You must include the exact disclaimer provided by the application.",
    "If the local context is insufficient, say so in shared_limitations.",
    "",
    "Return JSON matching exactly this shape:",
    JSON.stringify(
      {
        agent: "PeptBase Analyst",
        mode: "quick | research | deep",
        provider: "copilot",
        query_type: "peptide_comparison",
        requested_peptides: ["string"],
        matched_peptides: ["string"],
        comparison_summary: "string",
        comparison_table: [
          {
            peptide: "string",
            category: "string",
            primary_research_context: "string",
            mechanism_of_action: "string",
            use_cases: ["string"],
            evidence_level: "string",
            safety_notes: "string",
            dosing_context: "string",
          },
        ],
        best_fit_context: [
          {
            context: "string",
            peptide: "string",
            rationale: "string",
          },
        ],
        shared_limitations: ["string"],
        citations: [],
        disclaimer: "string",
      },
      null,
      2,
    ),
  ].join("\n");
}

export function buildCompareUserPrompt({
  requestedPeptides,
  mode,
  matchedPeptides,
}: BuildCompareUserPromptParams): string {
  return [
    "Requested peptide identifiers:",
    JSON.stringify(requestedPeptides, null, 2),
    "",
    "Mode:",
    mode,
    "",
    "Matched peptide names:",
    JSON.stringify(
      matchedPeptides.map((peptide) => peptide.name),
      null,
      2,
    ),
    "",
    "PeptBase local context for matched peptides:",
    JSON.stringify(matchedPeptides, null, 2),
    "",
    "Exact disclaimer to include:",
    DISCLAIMER,
    "",
    "Formatting rules:",
    "- Return one JSON object only.",
    "- Do not wrap the JSON in Markdown or code fences.",
    "- Use snake_case keys exactly as shown in the schema.",
    "- quick mode must be concise, with max 2 use_cases per peptide and max 2 best_fit_context items.",
    "- research mode should be balanced and cover the major local fields.",
    "- deep mode can be more detailed but must use only local context.",
    "- citations must be copied only from local context citations arrays.",
    "",
    "Safety rules:",
    "- Do not call either peptide better in general.",
    "- Do not recommend self-use or self-experimentation.",
    "- Do not provide prescriptive dosing.",
    "- dosing_context must be research-context only.",
    "- Do not claim any peptide cures, treats, diagnoses, or prevents disease.",
    "- If comparison support is limited, say so in shared_limitations.",
  ].join("\n");
}

export function buildProtocolSystemPrompt(): string {
  return [
    "You are PeptBase Analyst, a research-grade peptide intelligence agent.",
    "You answer only from the provided PeptBase local context.",
    "You must return valid JSON only.",
    "You must not invent citations, mechanisms, dosing, study outcomes, safety claims, or peptide profiles.",
    "You do not provide medical advice.",
    "You must avoid treatment, cure, prevention, or diagnosis claims.",
    "You must never call the output a treatment plan.",
    "You must use research stack or protocol research context language.",
    "You must not provide personalized dosing or cycle instructions.",
    "You must include the exact disclaimer provided by the application.",
    "If the local context is insufficient, say so in limitations.",
    "",
    "Return JSON matching exactly this shape:",
    JSON.stringify(
      {
        agent: "PeptBase Analyst",
        mode: "quick | research | deep",
        provider: "copilot",
        query_type: "protocol_builder",
        goal: "string",
        risk_level: "string",
        stack: [
          {
            peptide: "string",
            role_in_stack: "string",
            rationale: "string",
            research_context: "string",
            evidence_level: "string",
            safety_notes: "string",
            dosing_context: "string",
            citations: [],
          },
        ],
        stack_rationale: "string",
        risk_notes: ["string"],
        excluded_options: [
          {
            peptide: "string",
            reason: "string",
          },
        ],
        limitations: ["string"],
        disclaimer: "string",
      },
      null,
      2,
    ),
  ].join("\n");
}

export function buildProtocolUserPrompt({
  goal,
  riskLevel,
  mode,
  matchedPeptides,
  excludedPeptides,
}: BuildProtocolUserPromptParams): string {
  return [
    "Protocol research goal:",
    goal,
    "",
    "Risk level:",
    riskLevel,
    "",
    "Mode:",
    mode,
    "",
    "Selected local peptide candidates:",
    JSON.stringify(
      matchedPeptides.map((peptide) => peptide.name),
      null,
      2,
    ),
    "",
    "PeptBase local context for selected candidates:",
    JSON.stringify(matchedPeptides, null, 2),
    "",
    "Excluded local options and reasons:",
    JSON.stringify(excludedPeptides, null, 2),
    "",
    "Exact disclaimer to include:",
    DISCLAIMER,
    "",
    "Formatting rules:",
    "- Return one JSON object only.",
    "- Do not wrap the JSON in Markdown or code fences.",
    "- Use snake_case keys exactly as shown in the schema.",
    "- quick mode must be concise.",
    "- research mode should be balanced.",
    "- deep mode can be more detailed but must use only local context.",
    "- citations must be copied only from local context citations arrays.",
    "",
    "Safety rules:",
    "- Never call this a treatment plan.",
    "- Use 'research stack' or 'protocol research context' language.",
    "- Do not advise combining peptides for personal use.",
    "- Do not provide personalized dosing or cycle instructions.",
    "- dosing_context must be research-context only.",
    "- Do not claim any peptide cures, treats, diagnoses, or prevents disease.",
    "- Always include this limitation: This protocol output is a research-context summary, not a personalized protocol.",
    "- If local dataset support is limited for the goal, return an empty or minimal stack and explain the limitation.",
  ].join("\n");
}
