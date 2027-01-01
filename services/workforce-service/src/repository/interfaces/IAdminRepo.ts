import {
  AiAuditEntity,
  DepartmentEntity,
  KillSwitchEntity,
} from "../../dto/AdminModels";
import { OfficeEntity } from "../../dto/DeptModels";

export interface IAdminRepo {
  /** Query all departments via GSI-1 (GSI1_PK = DEPT#ALL). */
  listAllDepartments(): Promise<DepartmentEntity[]>;

  /** Fetch a single department row (PK = DEPT#{state}#{dist}, SK = CODE#{dept}). */
  getDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DepartmentEntity | null>;

  /** Find departments matching deptCode (optionally filtered by districtCode). */
  findDepartmentsByCode(deptCode: string, districtCode?: string): Promise<DepartmentEntity[]>;

  /** Persist a new department with PK = DEPT#{state}#{dist}, SK = CODE#{dept}, GSI1_PK = DEPT#ALL. */
  createDepartment(entity: DepartmentEntity): Promise<DepartmentEntity>;

  /** Update mutable department fields. */
  updateDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string,
    updates: Partial<DepartmentEntity>
  ): Promise<DepartmentEntity>;

  /** List offices under a department via GSI-1 (GSI1_PK = DEPT#{dept}#{dist}, SK begins_with OFFICE#). */
  listOfficesByDepartment(deptCode: string, districtCode: string): Promise<OfficeEntity[]>;

  /** List issues under a department via GSI-1 (GSI1_PK = DEPT#{dept}#{dist}). */
  listIssuesByDepartment?(deptCode: string, districtCode: string): Promise<Array<Record<string, unknown>>>;

  /** Query AI audit log entries (PK = AUDIT#AI, SK = {isoTimestamp}#{semanticIssueId}). */
  listAiAudits(filters?: { outcome?: string; q?: string; limit?: number }): Promise<AiAuditEntity[]>;

  /** Read global social escalation kill-switch (PK = CONFIG#GLOBAL, SK = SOCIAL_KILL_SWITCH). */
  getKillSwitch(): Promise<KillSwitchEntity | null>;

  /** Upsert global social escalation kill-switch (PK = CONFIG#GLOBAL, SK = SOCIAL_KILL_SWITCH). */
  putKillSwitch(entity: KillSwitchEntity): Promise<KillSwitchEntity>;

  /** Count items in the Admin fraud queue via GSI-1 (GSI1_PK = ADMIN#FRAUD_QUEUE). */
  countFraudQueue(): Promise<number>;

  /** Count pending SLA issues via sparse GSI-3 (GSI3_PK = SLA#PENDING). */
  countPendingSlaIssues(): Promise<number>;

  /** Read dynamic email domain allowlist from CONFIG#GLOBAL / ALLOWED_EMAIL_DOMAINS. */
  getGlobalAllowedEmailDomains(): Promise<string[] | null>;
}
