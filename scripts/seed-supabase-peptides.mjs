import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

try {
  const peptidesPath = join(process.cwd(), "data", "peptides.json");
  const peptides = JSON.parse(await readFile(peptidesPath, "utf8"));
  let peptideCount = 0;
  let citationCount = 0;

  for (const peptide of peptides) {
    const { data: upsertedPeptide, error: peptideError } = await supabase
      .from("peptides")
      .upsert(
        {
          slug: peptide.slug,
          name: peptide.name,
          category: peptide.category,
          summary: peptide.summary,
          mechanism_of_action: peptide.mechanism_of_action,
          research_context: peptide.research_context,
          use_cases: peptide.use_cases,
          safety_notes: peptide.safety_notes,
          dosing_notes: peptide.dosing_notes,
          evidence_level: peptide.evidence_level,
        },
        { onConflict: "slug" },
      )
      .select("id, slug")
      .single();

    if (peptideError) {
      throw new Error(`Failed to upsert peptide ${peptide.slug}: ${peptideError.message}`);
    }

    const { error: deleteCitationsError } = await supabase
      .from("citations")
      .delete()
      .eq("peptide_id", upsertedPeptide.id);

    if (deleteCitationsError) {
      throw new Error(
        `Failed to delete citations for ${peptide.slug}: ${deleteCitationsError.message}`,
      );
    }

    const citations = peptide.citations.map((citation) => ({
      peptide_id: upsertedPeptide.id,
      title: citation.title,
      authors: citation.authors,
      journal: citation.source,
      year: citation.year,
      url: citation.url,
    }));

    if (citations.length > 0) {
      const { error: insertCitationsError } = await supabase
        .from("citations")
        .insert(citations);

      if (insertCitationsError) {
        throw new Error(
          `Failed to insert citations for ${peptide.slug}: ${insertCitationsError.message}`,
        );
      }
    }

    peptideCount += 1;
    citationCount += citations.length;
  }

  console.log(`Peptides seeded: ${peptideCount}`);
  console.log(`Citations seeded: ${citationCount}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Supabase seed failed.");
  process.exit(1);
}
