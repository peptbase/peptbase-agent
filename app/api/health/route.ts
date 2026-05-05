import { NextResponse } from "next/server";

import { getDataSourceStatus } from "@/lib/data-source";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "peptbase-agent",
    version: "0.1.0",
    data_source: getDataSourceStatus(),
  });
}
