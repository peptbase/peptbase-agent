import { getAllPeptides } from "@/lib/data";
import { uniqueBy } from "@/lib/utils";
import type { Citation, Peptide } from "@/types/peptide";

export type AgentIntent =
  | "peptide_profile"
  | "mechanism"
  | "safety"
  | "dosing_context"
  | "use_cases"
  | "citation_lookup"
  | "general_research";

export type AgentMode = "quick" | "research" | "deep";

export interface AgentAnswer {
  summary: string;
  mechanism_of_action: string;
  research_context: string;
  use_cases: string[];
  safety_notes: string;
  dosing_notes: string;
  evidence_level: string;
  citations: Citation[];
}

export interface BuiltAgentAnswer {
  answer: AgentAnswer;
  limitations: string[];
}

export const agentModes: AgentMode[] = ["quick", "research", "deep"];

export const standardAgentLimitations = [
  "This response is generated from the local PeptBase dataset only.",
  "No external literature search was performed in this response.",
  "This content is not a substitute for clinical judgment or professional medical guidance.",
];

const mechanismPatterns = [
  /\bmechanism\b/i,
  /\bmoa\b/i,
  /\bhow\s+does\s+(it|.+?)\s+work\b/i,
];
const safetyPatterns = [
  /\bsafe\b/i,
  /\bsafety\b/i,
  /\brisk\b/i,
  /\bside\s+effect\b/i,
  /\bside-effect\b/i,
  /\bcontraindication\b/i,
];
const dosingPatterns = [/\bdose\b/i, /\bdosing\b/i, /\bprotocol\b/i, /\bcycle\b/i];
const citationPatterns = [
  /\bcitation\b/i,
  /\bstudy\b/i,
  /\bstudies\b/i,
  /\bpaper\b/i,
  /\bsource\b/i,
  /\bevidence\b/i,
];
const useCasePatterns = [
  /\bbenefit\b/i,
  /\buse\s+case\b/i,
  /\bfor\s+what\b/i,
  /\bwhat\s+is\s+it\s+used\s+for\b/i,
  /\bused\s+for\b/i,
  /\buses\b/i,
];

export function detectIntent(question: string, peptides: Peptide[] = getAllPeptides()): AgentIntent {
  if (matchesAny(question, mechanismPatterns)) {
    return "mechanism";
  }

  if (matchesAny(question, safetyPatterns)) {
    return "safety";
  }

  if (matchesAny(question, dosingPatterns)) {
    return "dosing_context";
  }

  if (matchesAny(question, citationPatterns)) {
    return "citation_lookup";
  }

  if (matchesAny(question, useCasePatterns)) {
    return "use_cases";
  }

  return detectPeptides(question, peptides).length > 0
    ? "peptide_profile"
    : "general_research";
}

export function detectPeptides(
  question: string,
  peptides: Peptide[] = getAllPeptides(),
): Peptide[] {
  const compactQuestion = compactValue(question);
  const spacedQuestion = spacedValue(question);

  return peptides.filter((peptide) => {
    const aliases = getPeptideAliases(peptide);

    return aliases.some((alias) => {
      if (alias.kind === "compact") {
        return compactQuestion.includes(alias.value);
      }

      return containsPhrase(spacedQuestion, alias.value);
    });
  });
}

export function buildAgentAnswer(
  question: string,
  matchedPeptides: Peptide[],
  intent: AgentIntent,
  mode: AgentMode,
  availablePeptides: Peptide[] = getAllPeptides(),
): BuiltAgentAnswer {
  if (matchedPeptides.length === 0) {
    return buildNoMatchAnswer(question, intent, availablePeptides);
  }

  if (matchedPeptides.length > 1) {
    return buildMultiplePeptideAnswer(matchedPeptides, intent, mode);
  }

  return buildSinglePeptideAnswer(matchedPeptides[0], intent, mode);
}

function buildNoMatchAnswer(
  question: string,
  intent: AgentIntent,
  availablePeptides: Peptide[],
): BuiltAgentAnswer {
  const availablePeptideNames = availablePeptides.map((peptide) => peptide.name);
  const normalizedQuestion = question.trim();

  return {
    answer: {
      summary: `PeptBase Analyst could not identify a peptide in the query "${normalizedQuestion}". Available local profiles: ${availablePeptideNames.join(
        ", ",
      )}.`,
      mechanism_of_action:
        "No mechanism summary can be generated until a local peptide profile is matched.",
      research_context:
        "Ask about one available peptide by name or slug to retrieve structured research context from the local PeptBase dataset.",
      use_cases: [],
      safety_notes:
        "No peptide-specific safety notes are available because no local profile was matched.",
      dosing_notes:
        "No peptide-specific dosing context is available because no local profile was matched.",
      evidence_level: "not_applicable",
      citations: [],
    },
    limitations: [
      ...standardAgentLimitations,
      ...getIntentLimitations(intent),
      "No peptide entity was identified in the question.",
      `Available local peptide profiles are: ${availablePeptideNames.join(", ")}.`,
    ],
  };
}

function buildSinglePeptideAnswer(
  peptide: Peptide,
  intent: AgentIntent,
  mode: AgentMode,
): BuiltAgentAnswer {
  const limitations = [...standardAgentLimitations, ...getIntentLimitations(intent, peptide)];

  if (intent === "mechanism") {
    return {
      answer: {
        summary: `${peptide.name} mechanism focus: ${textForMode(
          peptide.mechanism_of_action,
          mode,
        )}`,
        mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
        research_context: textForMode(peptide.research_context, mode),
        use_cases: selectUseCases(peptide.use_cases, mode, 2),
        safety_notes: textForMode(peptide.safety_notes, mode),
        dosing_notes: researchDosingContext(peptide, mode),
        evidence_level: peptide.evidence_level,
        citations: peptide.citations,
      },
      limitations,
    };
  }

  if (intent === "safety") {
    return {
      answer: {
        summary: `${peptide.name} safety focus: ${textForMode(peptide.safety_notes, mode)}`,
        mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
        research_context: textForMode(peptide.research_context, mode),
        use_cases: selectUseCases(peptide.use_cases, mode),
        safety_notes: textForMode(peptide.safety_notes, mode),
        dosing_notes: researchDosingContext(peptide, mode),
        evidence_level: peptide.evidence_level,
        citations: peptide.citations,
      },
      limitations,
    };
  }

  if (intent === "dosing_context") {
    return {
      answer: {
        summary: `${peptide.name} dosing context is limited to research notes from the local dataset and is not a dosing plan.`,
        mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
        research_context: textForMode(peptide.research_context, mode),
        use_cases: selectUseCases(peptide.use_cases, mode),
        safety_notes: textForMode(peptide.safety_notes, mode),
        dosing_notes: researchDosingContext(peptide, mode),
        evidence_level: peptide.evidence_level,
        citations: peptide.citations,
      },
      limitations,
    };
  }

  if (intent === "citation_lookup") {
    const citationLimitNote =
      peptide.citations.length < 3
        ? " Available citations are limited in the local dataset."
        : "";

    return {
      answer: {
        summary: `The local dataset includes ${peptide.citations.length} citation(s) for ${peptide.name}.${citationLimitNote}`,
        mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
        research_context: textForMode(peptide.research_context, mode),
        use_cases: selectUseCases(peptide.use_cases, mode),
        safety_notes: textForMode(peptide.safety_notes, mode),
        dosing_notes: researchDosingContext(peptide, mode),
        evidence_level: peptide.evidence_level,
        citations: peptide.citations,
      },
      limitations,
    };
  }

  if (intent === "use_cases") {
    return {
      answer: {
        summary: `${peptide.name} appears in the local dataset with these research use-case tags: ${selectUseCases(
          peptide.use_cases,
          mode,
        ).join(", ")}.`,
        mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
        research_context: textForMode(peptide.research_context, mode),
        use_cases: selectUseCases(peptide.use_cases, mode),
        safety_notes: textForMode(peptide.safety_notes, mode),
        dosing_notes: researchDosingContext(peptide, mode),
        evidence_level: peptide.evidence_level,
        citations: peptide.citations,
      },
      limitations,
    };
  }

  return {
    answer: {
      summary: profileSummary(peptide, mode),
      mechanism_of_action: textForMode(peptide.mechanism_of_action, mode),
      research_context: textForMode(peptide.research_context, mode),
      use_cases: selectUseCases(peptide.use_cases, mode),
      safety_notes: textForMode(peptide.safety_notes, mode),
      dosing_notes: researchDosingContext(peptide, mode),
      evidence_level: peptide.evidence_level,
      citations: peptide.citations,
    },
    limitations,
  };
}

function buildMultiplePeptideAnswer(
  peptides: Peptide[],
  intent: AgentIntent,
  mode: AgentMode,
): BuiltAgentAnswer {
  const uniqueUseCases = uniqueBy(
    peptides.flatMap((peptide) => peptide.use_cases),
    (useCase) => useCase,
  );
  const citations = uniqueCitations(peptides.flatMap((peptide) => peptide.citations));
  const peptideNames = peptides.map((peptide) => peptide.name).join(", ");

  return {
    answer: {
      summary: `PeptBase Analyst matched multiple peptides: ${peptideNames}. ${peptides
        .map((peptide) => `${peptide.name}: ${firstSentence(peptide.summary)}`)
        .join(" ")} For structured side-by-side output, call /api/compare with these peptide names or slugs.`,
      mechanism_of_action: peptides
        .map(
          (peptide) =>
            `${peptide.name}: ${textForMode(peptide.mechanism_of_action, mode)}`,
        )
        .join(" "),
      research_context: peptides
        .map((peptide) => `${peptide.name}: ${textForMode(peptide.research_context, mode)}`)
        .join(" "),
      use_cases: selectUseCases(uniqueUseCases, mode),
      safety_notes: peptides
        .map((peptide) => `${peptide.name}: ${textForMode(peptide.safety_notes, mode)}`)
        .join(" "),
      dosing_notes:
        "No dosing instructions are generated for multi-peptide queries. Use /api/compare for a structured local-data comparison before narrowing the research question.",
      evidence_level: uniqueBy(
        peptides.map((peptide) => peptide.evidence_level),
        (evidenceLevel) => evidenceLevel,
      ).join(", "),
      citations,
    },
    limitations: [
      ...standardAgentLimitations,
      ...getIntentLimitations(intent),
      "Multiple peptide matches are summarized together; use /api/compare for structured comparison fields.",
    ],
  };
}

export function filterCitationsToLocalDataset(
  llmCitations: Citation[],
  matchedPeptides: Peptide[],
): Citation[] {
  const localCitationsByUrl = new Map<string, Citation>();

  matchedPeptides.forEach((peptide) => {
    peptide.citations.forEach((citation) => {
      localCitationsByUrl.set(citation.url, citation);
    });
  });

  return uniqueBy(
    llmCitations
      .map((citation) => localCitationsByUrl.get(citation.url))
      .filter((citation): citation is Citation => Boolean(citation)),
    (citation) => citation.url,
  );
}

function getIntentLimitations(intent: AgentIntent, peptide?: Peptide): string[] {
  if (intent === "safety") {
    return [
      "Safety notes are high-level research context and may not cover individual risk factors, product quality, route, interactions, or long-term uncertainty.",
    ];
  }

  if (intent === "dosing_context") {
    return [
      "PeptBase does not provide personalized dosing instructions.",
      "Dosing notes are included only as research context from the local dataset.",
    ];
  }

  if (intent === "citation_lookup" && (!peptide || peptide.citations.length < 3)) {
    return ["Available citations are limited in the local dataset."];
  }

  if (intent === "use_cases") {
    return [
      "Use-case tags describe research contexts in the local dataset and do not establish clinical efficacy.",
    ];
  }

  return [];
}

function profileSummary(peptide: Peptide, mode: AgentMode): string {
  if (mode === "deep") {
    return `${peptide.name} is categorized as ${peptide.category}. ${peptide.summary} Evidence level in the local dataset: ${peptide.evidence_level}.`;
  }

  return textForMode(peptide.summary, mode);
}

function researchDosingContext(peptide: Peptide, mode: AgentMode): string {
  return `Research context only: ${textForMode(peptide.dosing_notes, mode)}`;
}

function selectUseCases(
  useCases: string[],
  mode: AgentMode,
  forcedLimit?: number,
): string[] {
  const limit = forcedLimit ?? (mode === "quick" ? 2 : useCases.length);
  return useCases.slice(0, limit);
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

function firstSentence(text: string): string {
  return firstSentences(text, 1);
}

function firstSentences(text: string, count: number): string {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g);

  if (!sentences) {
    return text;
  }

  return sentences.slice(0, count).join(" ").replace(/\s+/g, " ").trim();
}

function uniqueCitations(citations: Citation[]): Citation[] {
  return uniqueBy(citations, (citation) => citation.url);
}

function matchesAny(value: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(value));
}

function getPeptideAliases(peptide: Peptide): Array<{ kind: "compact" | "spaced"; value: string }> {
  const rawAliases = [peptide.name, peptide.slug];
  const aliases = rawAliases.flatMap((alias) => [
    { kind: "compact" as const, value: compactValue(alias) },
    { kind: "spaced" as const, value: spacedValue(alias) },
  ]);

  return uniqueBy(
    aliases.filter((alias) => alias.value.length > 0),
    (alias) => `${alias.kind}:${alias.value}`,
  );
}

function compactValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function spacedValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function containsPhrase(text: string, phrase: string): boolean {
  return new RegExp(`(^|\\s)${escapeRegExp(phrase)}($|\\s)`).test(text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
