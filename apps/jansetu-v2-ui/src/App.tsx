import { Suspense, lazy } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { AnimatePresence, MotionConfig } from "motion/react";
import { PortalHubPage } from "./pages/PortalHubPage";
import { RouteTransition } from "./components/ui/MotionPrimitives";

// Department Portal (lazy-loaded per route)
const DeptLoginPage = lazy(() =>
  import("./pages/dept/DeptLoginPage").then((m) => ({ default: m.DeptLoginPage }))
);
const DeptDashboardPage = lazy(() =>
  import("./pages/dept/DeptDashboardPage").then((m) => ({ default: m.DeptDashboardPage }))
);
const DeptOfficesPage = lazy(() =>
  import("./pages/dept/DeptOfficesPage").then((m) => ({ default: m.DeptOfficesPage }))
);
const DeptAddOfficePage = lazy(() =>
  import("./pages/dept/DeptAddOfficePage").then((m) => ({ default: m.DeptAddOfficePage }))
);
const DeptOfficeDetailPage = lazy(() =>
  import("./pages/dept/DeptOfficeDetailPage").then((m) => ({ default: m.DeptOfficeDetailPage }))
);
const DeptEscalationsPage = lazy(() =>
  import("./pages/dept/DeptEscalationsPage").then((m) => ({ default: m.DeptEscalationsPage }))
);
const DeptTerritoryMapPage = lazy(() =>
  import("./pages/dept/DeptTerritoryMapPage").then((m) => ({ default: m.DeptTerritoryMapPage }))
);
const DeptReportsPage = lazy(() =>
  import("./pages/dept/DeptReportsPage").then((m) => ({ default: m.DeptReportsPage }))
);
const DeptSettingsPage = lazy(() =>
  import("./pages/dept/DeptSettingsPage").then((m) => ({ default: m.DeptSettingsPage }))
);

// Office Ops Portal (lazy-loaded per route)
const OfficeDashboardPage = lazy(() =>
  import("./pages/office/OfficeDashboardPage").then((m) => ({ default: m.OfficeDashboardPage }))
);
const OfficeIssuesQueuePage = lazy(() =>
  import("./pages/office/OfficeIssuesQueuePage").then((m) => ({ default: m.OfficeIssuesQueuePage }))
);
const OfficeIssueDetailPage = lazy(() =>
  import("./pages/office/OfficeIssueDetailPage").then((m) => ({ default: m.OfficeIssueDetailPage }))
);
const OfficeOfficersPage = lazy(() =>
  import("./pages/office/OfficeOfficersPage").then((m) => ({ default: m.OfficeOfficersPage }))
);
const OfficeAddOfficerPage = lazy(() =>
  import("./pages/office/OfficeAddOfficerPage").then((m) => ({ default: m.OfficeAddOfficerPage }))
);
const OfficeOfficerDetailPage = lazy(() =>
  import("./pages/office/OfficeOfficerDetailPage").then((m) => ({ default: m.OfficeOfficerDetailPage }))
);
const OfficeReportsPage = lazy(() =>
  import("./pages/office/OfficeReportsPage").then((m) => ({ default: m.OfficeReportsPage }))
);
const OfficeTerritoryMapPage = lazy(() =>
  import("./pages/office/OfficeTerritoryMapPage").then((m) => ({ default: m.OfficeTerritoryMapPage }))
);
const OfficeTransfersPage = lazy(() =>
  import("./pages/office/OfficeTransfersPage").then((m) => ({ default: m.OfficeTransfersPage }))
);
const OfficeSettingsPage = lazy(() =>
  import("./pages/office/OfficeSettingsPage").then((m) => ({ default: m.OfficeSettingsPage }))
);

// Admin Portal (lazy-loaded per route)
const AdminLoginPage = lazy(() =>
  import("./pages/admin/AdminLoginPage").then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboardPage = lazy(() =>
  import("./pages/admin/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminDepartmentsPage = lazy(() =>
  import("./pages/admin/AdminDepartmentsPage").then((m) => ({ default: m.AdminDepartmentsPage }))
);
const AdminAddDepartmentPage = lazy(() =>
  import("./pages/admin/AdminAddDepartmentPage").then((m) => ({ default: m.AdminAddDepartmentPage }))
);
const AdminDepartmentDetailPage = lazy(() =>
  import("./pages/admin/AdminDepartmentDetailPage").then((m) => ({ default: m.AdminDepartmentDetailPage }))
);
const AdminAIOversightPage = lazy(() =>
  import("./pages/admin/AdminAIOversightPage").then((m) => ({ default: m.AdminAIOversightPage }))
);
const AdminReportsSettingsPage = lazy(() =>
  import("./pages/admin/AdminReportsSettingsPage").then((m) => ({ default: m.AdminReportsSettingsPage }))
);

// Field JE Mobile Companion (isolated chunk for fast 4G load)
const JELoginPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JELoginPage }))
);
const JEHomePage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEHomePage }))
);
const JETaskDetailPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JETaskDetailPage }))
);
const JECameraCapturePage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JECameraCapturePage }))
);
const JEAiCheckPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEAiCheckPage }))
);
const JEReportSpamPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEReportSpamPage }))
);
const JEHistoryProfilePage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEHistoryProfilePage }))
);
const JEMapPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEMapPage }))
);
const JEHistoryPage = lazy(() =>
  import("./pages/je/JEMobilePages").then((m) => ({ default: m.JEHistoryPage }))
);

function RouteFallback() {
  return (
    <div
      role="status"
      aria-label="Loading workspace"
      className="min-h-[100dvh] w-full bg-canvas flex flex-col items-center justify-center gap-3 px-6"
    >
      <div className="w-8 h-8 rounded-full border-2 border-line border-t-civic animate-spin" />
      <p className="text-xs font-medium text-ink-muted">Loading portal…</p>
    </div>
  );
}

function AnimatedPortalRoutes() {
  const location = useLocation();
  const navType = useNavigationType();
  const direction: 1 | -1 = navType === "POP" ? -1 : 1;
  const isMobileJE = location.pathname.startsWith("/je");

  return (
    <Suspense fallback={<RouteFallback />}>
      <AnimatePresence mode="wait" initial={false}>
        <RouteTransition
          key={location.pathname}
          routeKey={location.pathname}
          direction={direction}
          mode={isMobileJE ? "mobile" : "desktop"}
        >
          <Routes location={location}>
            <Route path="/" element={<PortalHubPage />} />

            {/* Department Portal */}
            <Route path="/dept/login" element={<DeptLoginPage />} />
            <Route path="/dept/dashboard" element={<DeptDashboardPage />} />
            <Route path="/dept/offices" element={<DeptOfficesPage />} />
            <Route path="/dept/offices/new" element={<DeptAddOfficePage />} />
            <Route path="/dept/offices/:officeId" element={<DeptOfficeDetailPage />} />
            <Route path="/dept/escalations" element={<DeptEscalationsPage />} />
            <Route path="/dept/map" element={<DeptTerritoryMapPage />} />
            <Route path="/dept/reports" element={<DeptReportsPage />} />
            <Route path="/dept/settings" element={<DeptSettingsPage />} />

            {/* Office Ops Portal */}
            <Route path="/office/dashboard" element={<OfficeDashboardPage />} />
            <Route path="/office/issues" element={<OfficeIssuesQueuePage />} />
            <Route path="/office/issues/:issueId" element={<OfficeIssueDetailPage />} />
            <Route path="/office/officers" element={<OfficeOfficersPage />} />
            <Route path="/office/officers/new" element={<OfficeAddOfficerPage />} />
            <Route path="/office/officers/:officerId" element={<OfficeOfficerDetailPage />} />
            <Route path="/office/reports" element={<OfficeReportsPage />} />
            <Route path="/office/map" element={<OfficeTerritoryMapPage />} />
            <Route path="/office/transfers" element={<OfficeTransfersPage />} />
            <Route path="/office/settings" element={<OfficeSettingsPage />} />

            {/* Admin Portal */}
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
            <Route path="/admin/departments/new" element={<AdminAddDepartmentPage />} />
            <Route path="/admin/departments/:deptId" element={<AdminDepartmentDetailPage />} />
            <Route path="/admin/ai-oversight" element={<AdminAIOversightPage />} />
            <Route path="/admin/reports" element={<AdminReportsSettingsPage />} />

            {/* Field JE Mobile Companion */}
            <Route path="/je/login" element={<JELoginPage />} />
            <Route path="/je/home" element={<JEHomePage />} />
            <Route path="/je/map" element={<JEMapPage />} />
            <Route path="/je/history" element={<JEHistoryPage />} />
            <Route path="/je/task" element={<JETaskDetailPage />} />
            <Route path="/je/camera" element={<JECameraCapturePage />} />
            <Route path="/je/ai-check" element={<JEAiCheckPage />} />
            <Route path="/je/spam" element={<JEReportSpamPage />} />
            <Route path="/je/profile" element={<JEHistoryProfilePage />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </RouteTransition>
      </AnimatePresence>
    </Suspense>
  );
}

export default function App() {
  const rawBase = (import.meta as ImportMeta & { env?: Record<string, string> }).env?.BASE_URL || "/";
  const baseUrl = rawBase === "/" ? "/" : rawBase.replace(/\/+$/, "");
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter basename={baseUrl}>
        <AnimatedPortalRoutes />
      </BrowserRouter>
    </MotionConfig>
  );
}
