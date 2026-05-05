export type EvidenceLevel =
  | "preclinical"
  | "early_clinical"
  | "limited_human"
  | "mixed"
  | "research_only";

export type ProtocolGoal =
  | "recovery"
  | "tissue_repair"
  | "growth_hormone_axis"
  | "cognitive_research"
  | "general_research";

export type RiskLevel = "conservative" | "moderate" | "high";

export interface Citation {
  title: string;
  authors: string;
  source: string;
  year: number;
  url: string;
}

export interface Peptide {
  id: string;
  name: string;
  slug: string;
  category: string;
  summary: string;
  mechanism_of_action: string;
  research_context: string;
  use_cases: string[];
  safety_notes: string;
  dosing_notes: string;
  evidence_level: EvidenceLevel;
  citations: Citation[];
}
