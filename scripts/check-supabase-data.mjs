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
  const { count: peptideCount, error: peptideCountError } = await supabase
    .from("peptides")
    .select("*", { count: "exact", head: true });

  if (peptideCountError) {
    throw new Error(`Failed to count peptides: ${peptideCountError.message}`);
  }

  const { count: citationCount, error: citationCountError } = await supabase
    .from("citations")
    .select("*", { count: "exact", head: true });

  if (citationCountError) {
    throw new Error(`Failed to count citations: ${citationCountError.message}`);
  }

  const { data: bpc157, error: bpcError } = await supabase
    .from("peptides")
    .select("id, slug, name")
    .eq("slug", "bpc-157")
    .maybeSingle();

  if (bpcError) {
    throw new Error(`Failed to query BPC-157: ${bpcError.message}`);
  }

  const { data: citations, error: citationsError } = await supabase
    .from("citations")
    .select("id, peptide_id, title")
    .limit(5);

  if (citationsError) {
    throw new Error(`Failed to query citations: ${citationsError.message}`);
  }

  console.log(`Peptides: ${peptideCount ?? 0}`);
  console.log(`Citations: ${citationCount ?? 0}`);
  console.log(`BPC-157 exists: ${Boolean(bpc157)}`);
  console.log(`Citation query rows: ${citations?.length ?? 0}`);

  if ((peptideCount ?? 0) < 5) {
    throw new Error("Expected at least 5 peptides.");
  }

  if (!bpc157) {
    throw new Error("Expected BPC-157 peptide record.");
  }

  if (!Array.isArray(citations)) {
    throw new Error("Expected citations query to return an array.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Supabase data check failed.");
  process.exit(1);
}
