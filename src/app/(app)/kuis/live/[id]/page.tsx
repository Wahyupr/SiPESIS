import { notFound } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { HostLive } from '@/components/quiz/host-live';

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await guardPage('quiz:manage');
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const own = await withTenant(ctx.schoolId, async (q) =>
    (await q.query('SELECT 1 FROM quiz_sessions WHERE id = $1 AND host_id = $2', [id, ctx.userId])).rowCount);
  if (!own) notFound();
  return <HostLive sessionId={id} />;
}
