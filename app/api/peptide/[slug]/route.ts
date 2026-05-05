import { NextResponse } from "next/server";

import { requireApiKeyIfEnabled } from "@/lib/auth";
import { getPeptideBySlugAsync } from "@/lib/data";
import { withDisclaimer } from "@/lib/safety";

interface RouteContext {
  params: Promise<{
    slug: string;
  }>;
}

export async function GET(request: Request, context: RouteContext) {
  const auth = requireApiKeyIfEnabled(request);

  if (!auth.ok) {
    return NextResponse.json(
      withDisclaimer({
        error: auth.error,
        message: auth.message,
      }),
      { status: auth.status },
    );
  }

  const { slug } = await context.params;
  let peptide;

  try {
    peptide = await getPeptideBySlugAsync(slug);
  } catch (error) {
    return dataSourceErrorResponse(error);
  }

  if (!peptide) {
    return NextResponse.json(
      withDisclaimer({
        error: "Peptide not found",
      }),
      { status: 404 },
    );
  }

  return NextResponse.json(
    withDisclaimer({
      peptide,
      access_level: auth.access_level,
    }),
  );
}

function dataSourceErrorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : "Failed to load peptide data";

  return NextResponse.json(
    withDisclaimer({
      error: "Data source error",
      message: message.slice(0, 300),
    }),
    { status: 500 },
  );
}
