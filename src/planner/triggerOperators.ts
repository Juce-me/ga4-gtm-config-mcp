import { MCPError } from "../utils/errors.js";

// Spec operator → Tag Manager API v2 Condition.type.
const API_TYPE_BY_OPERATOR = new Map<string, string>([
  ["equals", "equals"],
  ["contains", "contains"],
  ["starts_with", "startsWith"],
  ["ends_with", "endsWith"],
  ["matches_regex", "matchRegex"],
]);

const OPERATOR_BY_API_TYPE = new Map([...API_TYPE_BY_OPERATOR].map(([operator, apiType]) => [apiType, operator]));

export function operatorToApiType(operator: string): string {
  const apiType = API_TYPE_BY_OPERATOR.get(operator);
  if (apiType === undefined) {
    throw new MCPError("SPEC_INVALID", `unsupported trigger filter operator "${operator}"`, { operator });
  }
  return apiType;
}

// Lowercasing also maps the legacy uppercase names (e.g. "MATCHES_REGEX") to
// their spec operators; unknown API types are passed through lowercased.
export function apiTypeToOperator(apiType: string): string {
  return OPERATOR_BY_API_TYPE.get(apiType) ?? apiType.toLowerCase();
}
