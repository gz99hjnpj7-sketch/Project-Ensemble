import { NextResponse } from "next/server";
import { getHealthStatus } from "@/ensemble/serving/health";

export async function GET() {
  return NextResponse.json(await getHealthStatus());
}
