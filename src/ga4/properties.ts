import type { analyticsadmin_v1beta } from "googleapis";
import { propertyName } from "./resourceNames.js";

export async function readProperty(
  client: analyticsadmin_v1beta.Analyticsadmin,
  propertyId: string,
) {
  const res = await client.properties.get({ name: propertyName(propertyId) });
  return res.data;
}
