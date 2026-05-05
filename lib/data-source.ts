import { isSupabaseConfigured } from "@/lib/supabase";

export type DataSource = "local" | "supabase";
type ConfiguredDataSource = DataSource | "auto";

export interface DataSourceStatus {
  configured_source: ConfiguredDataSource;
  active_source: DataSource;
  supabase_configured: boolean;
}

export function getPreferredDataSource(): DataSource {
  const configuredSource = getConfiguredDataSource();

  if (configuredSource === "local") {
    return "local";
  }

  if (configuredSource === "supabase") {
    return "supabase";
  }

  return isSupabaseConfigured() ? "supabase" : "local";
}

export function getDataSourceStatus(): DataSourceStatus {
  const configuredSource = getConfiguredDataSource();

  return {
    configured_source: configuredSource,
    active_source: getPreferredDataSource(),
    supabase_configured: isSupabaseConfigured(),
  };
}

export function getConfiguredDataSource(): ConfiguredDataSource {
  const value = process.env.PEPTBASE_DATA_SOURCE;

  if (value === "local" || value === "supabase" || value === "auto") {
    return value;
  }

  return "auto";
}
