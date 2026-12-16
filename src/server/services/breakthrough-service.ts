import { BreakthroughRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';

export async function attemptBreakthrough(
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = BreakthroughRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  return dbRpc.breakthrough(parsed.data.expectedRank, parsed.data.claimAll);
}
