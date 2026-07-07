export function isDatabaseUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /can't reach database server|connect ECONNREFUSED|connection refused|prisma.*initialization/i.test(message);
}

export function databaseUnavailableMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lines = message.split("\n").map((line) => line.trim()).filter(Boolean);
  const usefulLine = lines.find((line) => /can't reach database server|connect ECONNREFUSED|connection refused/i.test(line)) ?? lines[0] ?? "database connection failed";
  return `Database unavailable: ${usefulLine}`;
}
