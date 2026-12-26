import type { tagmanager_v2 } from "googleapis";
import { workspacePath, workspacePathFromName } from "./idPaths.js";

export async function listTemplates(
  gtm: tagmanager_v2.Tagmanager,
  accountId: string,
  containerId: string,
  workspaceId: string,
) {
  const templates: tagmanager_v2.Schema$CustomTemplate[] = [];
  let pageToken: string | undefined;
  do {
    const res = await gtm.accounts.containers.workspaces.templates.list({
      parent: workspacePath(accountId, containerId, workspaceId),
      ...(pageToken ? { pageToken } : {}),
    });
    templates.push(...(res.data.template ?? []));
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return templates;
}

/** Imports a Community Template Gallery template and accepts the permissions it declares. */
export async function importGalleryTemplate(
  gtm: tagmanager_v2.Tagmanager,
  workspaceRef: string,
  template: { galleryOwner: string; galleryRepository: string; gallerySha: string },
) {
  const res = await gtm.accounts.containers.workspaces.templates.import_from_gallery({
    parent: workspacePathFromName(workspaceRef),
    ...template,
    acknowledgePermissions: true,
  });
  return res.data;
}
