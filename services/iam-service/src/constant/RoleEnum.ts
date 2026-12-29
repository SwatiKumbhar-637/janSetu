export enum RoleEnum {
  CITIZEN = "CITIZEN",
  DEPT_HEAD = "DEPT_HEAD",
  OFFICE_HEAD = "OFFICE_HEAD",
  FIELD_JE = "FIELD_JE",
  ADMIN = "ADMIN",
}

const VALID_ROLES = new Set<string>(Object.values(RoleEnum));

export function isValidRole(value: unknown): value is RoleEnum {
  return typeof value === "string" && VALID_ROLES.has(value);
}
