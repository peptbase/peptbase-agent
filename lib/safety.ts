export const DISCLAIMER =
  "This is for research and educational purposes only, not medical advice. PeptBase does not diagnose, treat, cure, or prevent any disease.";

export function withDisclaimer<T extends Record<string, unknown>>(
  payload: T,
): T & { disclaimer: string } {
  return {
    ...payload,
    disclaimer: DISCLAIMER,
  };
}

export function sanitizeMedicalClaims(text: string): string {
  return text
    .replace(/\bcures\b/gi, "is being studied in relation to")
    .replace(/\btreats\b/gi, "is being studied in relation to")
    .replace(/\bprevents\b/gi, "is being studied in relation to")
    .replace(/\bguaranteed\b/gi, "not guaranteed")
    .replace(/\brisk-free\b/gi, "not risk-free");
}
