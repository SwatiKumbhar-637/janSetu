import { UserClaimsDto } from "../../contracts/types";
import {
  AdminDashboardRes,
  AdminReportsRes,
  AiOversightRes,
  CreateDepartmentReq,
  DepartmentDetailRes,
  DepartmentDto,
  KillSwitchRes,
  ReassignDepartmentHeadReq,
  UpdateKillSwitchReq,
} from "../../dto/AdminModels";

export interface IAdminService {
  getDashboard(claims: UserClaimsDto, range?: string): Promise<AdminDashboardRes>;

  listDepartments(
    claims: UserClaimsDto,
    status?: string,
    q?: string,
    districtCode?: string,
    areaType?: string
  ): Promise<DepartmentDto[]>;

  createDepartment(
    claims: UserClaimsDto,
    req: CreateDepartmentReq
  ): Promise<DepartmentDto>;

  getDepartmentDetail(
    claims: UserClaimsDto,
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentDetailRes>;

  resendDepartmentOtp(
    claims: UserClaimsDto,
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentDto>;

  reassignDepartmentHead(
    claims: UserClaimsDto,
    deptCode: string,
    req: ReassignDepartmentHeadReq
  ): Promise<DepartmentDto>;

  getAiOversight(
    claims: UserClaimsDto,
    outcome?: string,
    q?: string
  ): Promise<AiOversightRes>;

  getKillSwitch(claims: UserClaimsDto): Promise<KillSwitchRes>;

  updateKillSwitch(
    claims: UserClaimsDto,
    req: UpdateKillSwitchReq
  ): Promise<KillSwitchRes>;

  getReports(claims: UserClaimsDto, range?: string): Promise<AdminReportsRes>;
}
