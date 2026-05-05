import peptidesJson from "@/data/peptides.json";
import { getPreferredDataSource } from "@/lib/data-source";
import {
  findPeptidesByNamesFromDb,
  getAllPeptidesFromDb,
  getPeptideBySlugFromDb,
  searchPeptidesFromDb,
} from "@/lib/db-data";
import type { Peptide } from "@/types/peptide";
import { normalizeSearchValue, uniqueBy } from "@/lib/utils";

const peptides = peptidesJson as Peptide[];
const ignoredSearchTerms = new Set([
  "a",
  "about",
  "an",
  "and",
  "are",
  "do",
  "does",
  "for",
  "in",
  "is",
  "of",
  "or",
  "peptide",
  "peptides",
  "research",
  "relevant",
  "the",
  "to",
  "what",
  "which",
  "with",
]);

export function getAllPeptides(): Peptide[] {
  return [...peptides];
}

export function getPeptideBySlug(slug: string): Peptide | undefined {
  const normalizedSlug = normalizeSearchValue(slug);
  return peptides.find((peptide) => peptide.slug === normalizedSlug);
}

export function findPeptidesByNames(names: string[]): Peptide[] {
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

export function searchPeptides(query: string): Peptide[] {
  const normalizedQuery = normalizeSearchValue(query);

  if (!normalizedQuery) {
    return [];
  }

  const queryTerms = normalizedQuery
    .split(/\s+/)
    .map((term) => term.replace(/[^a-z0-9-]/g, ""))
    .filter((term) => term && !ignoredSearchTerms.has(term));

  if (queryTerms.length === 0) {
    return [];
  }

  return peptides.filter((peptide) => {
    const searchableText = [
      peptide.name,
      peptide.slug,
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

export async function getAllPeptidesAsync(): Promise<Peptide[]> {
  return withDataSourceFallback(() => getAllPeptidesFromDb(), () => getAllPeptides());
}

export async function getPeptideBySlugAsync(slug: string): Promise<Peptide | null> {
  return withDataSourceFallback(
    () => getPeptideBySlugFromDb(slug),
    () => getPeptideBySlug(slug) ?? null,
  );
}

export async function findPeptidesByNamesAsync(names: string[]): Promise<Peptide[]> {
  return withDataSourceFallback(
    () => findPeptidesByNamesFromDb(names),
    () => findPeptidesByNames(names),
  );
}

export async function searchPeptidesAsync(query: string): Promise<Peptide[]> {
  return withDataSourceFallback(
    () => searchPeptidesFromDb(query),
    () => searchPeptides(query),
  );
}

async function withDataSourceFallback<T>(
  loadFromSupabase: () => Promise<T>,
  loadFromLocal: () => T,
): Promise<T> {
  const activeSource = getPreferredDataSource();

  if (activeSource === "local") {
    return loadFromLocal();
  }

  try {
    return await loadFromSupabase();
  } catch (error) {
    if (process.env.PEPTBASE_DATA_SOURCE === "supabase") {
      throw error;
    }

    return loadFromLocal();
  }
}
