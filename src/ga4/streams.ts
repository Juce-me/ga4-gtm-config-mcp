import type { analyticsadmin_v1beta } from "googleapis";
import { propertyName } from "./resourceNames.js";

export async function listDataStreams(
  client: analyticsadmin_v1beta.Analyticsadmin,
  propertyId: string,
) {
  const res = await client.properties.dataStreams.list({ parent: propertyName(propertyId), pageSize: 200 });
  return res.data.dataStreams ?? [];
}
