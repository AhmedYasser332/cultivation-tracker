import { refreshTogglProjects } from '@/server/connectors/toggl';
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const latest = await getLatestSettingsVersion();
  const workspaceId = latest.config_json.toggl.workspace_id;
  if (!workspaceId) {
    return jsonNoStore({ error: 'VALIDATION_ERROR', detail: 'اختر مساحة عمل Toggl أولًا' }, 400);
  }

  const res = await refreshTogglProjects(workspaceId);
  return jsonNoStore(res, res.ok ? 200 : res.status);
}
