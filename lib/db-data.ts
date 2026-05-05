import { getSupabaseAdminClient } from "@/lib/supabase";
import { normalizeSearchValue, uniqueBy } from "@/lib/utils";
import type { Citation, EvidenceLevel, Peptide } from "@/types/peptide";

interface PeptideRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  mechanism_of_action: string;
  research_context: string;
  use_cases: string[] | null;
  safety_notes: string;
  dosing_notes: string;
  evidence_level: string;
}

interface CitationRow {
  id: string;
  peptide_id: string;
  title: string;
  authors: string | null;
  journal: string | null;
  year: number | null;
  url: string | null;
  doi: string | null;
  note: string | null;
}

const evidenceLevels = new Set<string>([
  "preclinical",
  "early_clinical",
  "limited_human",
  "mixed",
  "research_only",
]);

export async function getAllPeptidesFromDb(): Promise<Peptide[]> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("peptides")
    .select(
      "id, slug, name, category, summary, mechanism_of_action, research_context, use_cases, safety_notes, dosing_notes, evidence_level",
    )
    .order("slug", { ascending: true });

  if (error) {
    throw new Error(`Failed to load peptides from Supabase: ${error.message}`);
  }

  return hydratePeptides(data ?? []);
}

export async function getPeptideBySlugFromDb(slug: string): Promise<Peptide | null> {
  const supabase = getSupabaseAdminClient();
  const normalizedSlug = normalizeSearchValue(slug);
  const { data, error } = await supabase
    .from("peptides")
    .select(
      "id, slug, name, category, summary, mechanism_of_action, research_context, use_cases, safety_notes, dosing_notes, evidence_level",
    )
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load peptide from Supabase: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  const [peptide] = await hydratePeptides([data]);
  return peptide ?? null;
}

export async function findPeptidesByNamesFromDb(names: string[]): Promise<Peptide[]> {
  const peptides = await getAllPeptidesFromDb();
  const normalizedNames = names.map(normalizeSearchValue).filter(Boolean);
  const matches = normalizedNames
    .map((name) =>
      peptides.find((peptide) => {
        const normalizedPeptideName = normalizeSearchValue(peptide.name);
        return peptide.slug === name || normalizedPeptideName === name;
      }),
    )
    .filter((peptide): peptide is Peptide => Boolean(peptide));

  return uniqueBy(matches, (peptide) => peptide.slug);
}

export async function searchPeptidesFromDb(query: string): Promise<Peptide[]> {
  const peptides = await getAllPeptidesFromDb();
  const normalizedQuery = normalizeSearchValue(query);

  if (!normalizedQuery) {
    return [];
  }

  const queryTerms = normalizedQuery
    .split(/\s+/)
    .map((term) => term.replace(/[^a-z0-9-]/g, ""))
    .filter(Boolean);

  if (queryTerms.length === 0) {
    return [];
  }

  return peptides.filter((peptide) => {
    const searchableText = [
      peptide.slug,
      peptide.name,
      peptide.category,
      peptide.summary,
      peptide.mechanism_of_action,
      peptide.research_context,
      peptide.safety_notes,
      peptide.dosing_notes,
      ...peptide.use_cases,
    ]
      .join(" ")
      .toLowerCase();

    return queryTerms.some((term) => searchableText.includes(term));
  });
}

async function hydratePeptides(rows: PeptideRow[]): Promise<Peptide[]> {
  if (rows.length === 0) {
    return [];
  }

  const citationsByPeptideId = await getCitationsByPeptideId(rows.map((row) => row.id));

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    summary: row.summary,
    mechanism_of_action: row.mechanism_of_action,
    research_context: row.research_context,
    use_cases: row.use_cases ?? [],
    safety_notes: row.safety_notes,
    dosing_notes: row.dosing_notes,
    evidence_level: normalizeEvidenceLevel(row.evidence_level),
    citations: citationsByPeptideId.get(row.id) ?? [],
  }));
}

async function getCitationsByPeptideId(
  peptideIds: string[],
): Promise<Map<string, Citation[]>> {
  const citationsByPeptideId = new Map<string, Citation[]>();

  if (peptideIds.length === 0) {
    return citationsByPeptideId;
  }

  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from("citations")
    .select("id, peptide_id, title, authors, journal, year, url, doi, note")
    .in("peptide_id", peptideIds)
    .order("year", { ascending: false });

  if (error) {
    throw new Error(`Failed to load citations from Supabase: ${error.message}`);
  }

  for (const row of (data ?? []) as CitationRow[]) {
    const citation = mapCitationRow(row);
    const existing = citationsByPeptideId.get(row.peptide_id) ?? [];
    citationsByPeptideId.set(row.peptide_id, [...existing, citation]);
  }

  return citationsByPeptideId;
}

function mapCitationRow(row: CitationRow): Citation {
  return {
    title: row.title,
    authors: row.authors ?? "",
    source: row.journal ?? row.note ?? "",
    year: row.year ?? 0,
    url: row.url ?? "",
  };
}

function normalizeEvidenceLevel(value: string): EvidenceLevel {
  return evidenceLevels.has(value) ? (value as EvidenceLevel) : "research_only";
}
