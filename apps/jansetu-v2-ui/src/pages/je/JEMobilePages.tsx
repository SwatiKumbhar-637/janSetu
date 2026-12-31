import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { isApiConfigured, saveAuthSession, v2ApiClient, V2ApiError } from "../../services/v2ApiClient";
import { jeApi, type JeSpamAiComparison, type JeSubmitProofRes } from "../../services/jeApi";

const BEFORE_POTHOLE_IMG =
  "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=600&q=80";
const AFTER_REPAIRED_IMG =
  "https://images.unsplash.com/photo-1590496793929-36417d3117de?w=600&q=80";

const FILL_ICON: React.CSSProperties = {
  fontVariationSettings: "'FILL' 1",
};

/**
 * 11. JanSetu Field JE — Mobile Login (`je_11_login.html`)
 */
export const JELoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [employeeId, setEmployeeId] = useState("MH-SAN-JE-042");
  const [pin, setPin] = useState("1234");
  const [showPin, setShowPin] = useState(false);
  const [gpsEnabled, setGpsEnabled] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      if (isApiConfigured()) {
        const res = await v2ApiClient.auth.loginJe(employeeId.trim(), pin.trim());
        saveAuthSession(res.accessToken, res.user, true);
      }
      if (employeeId.trim()) {
        localStorage.setItem("jansetu_dev_employee_id", employeeId.trim());
      }
      navigate("/je/home");
    } catch (err) {
      setLoginError(err instanceof V2ApiError ? err.message : "Invalid Employee ID or PIN (Demo PIN: 1234).");
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col justify-between px-4 py-6">
        {/* Top Brand Header */}
        <header className="flex flex-col items-center text-center gap-3 pt-4">
          <div className="h-14 w-14 rounded-xl bg-[#2563EB] flex items-center justify-center text-white">
            <span
              className="material-symbols-outlined text-[28px]"
              style={FILL_ICON}
              aria-hidden="true"
            >
              engineering
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-[20px] leading-[28px] tracking-[-0.15px] font-semibold text-[#0F172A]">
              JanSetu Field JE
            </h1>
            <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
              Miraj Block Panchayat Samiti • Roads Cell
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DBEAFE] px-3 py-1 font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#1E40AF]">
            <span>RD_SAN_MIR • SANGLI (MH)</span>
          </span>
        </header>

        {/* Sign-In Card */}
        <main className="my-auto py-6">
          <section
            aria-label="Field Officer Sign In"
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] leading-[24px] font-semibold text-[#0F172A]">
                Officer Sign In
              </h2>
              <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                Use your government Employee ID or registered mobile number.
              </p>
            </div>

            <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="employee-id"
                  className="text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
                >
                  Employee ID or Mobile
                </label>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined text-[18px] text-[#475569] absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    badge
                  </span>
                  <input
                    id="employee-id"
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. MH-SAN-JE-042"
                    className="w-full rounded border border-[#E2E8F0] bg-white pl-10 pr-3 py-2.5 font-mono text-[13px] leading-[18px] font-medium text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pin-input"
                    className="text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
                  >
                    4-Digit Field PIN
                  </label>
                  <button
                    type="button"
                    className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#2563EB]"
                  >
                    <span>Use OTP instead</span>
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined text-[18px] text-[#475569] absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    id="pin-input"
                    type={showPin ? "text" : "password"}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter 4-digit PIN"
                    className="w-full rounded border border-[#E2E8F0] bg-white pl-10 pr-10 py-2.5 font-mono text-[13px] leading-[18px] font-medium text-[#0F172A] tracking-widest focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label="Toggle PIN visibility"
                    className="absolute right-3 text-[#475569]"
                  >
                    <span
                      className="material-symbols-outlined text-[18px]"
                      aria-hidden="true"
                    >
                      {showPin ? "visibility" : "visibility_off"}
                    </span>
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gpsEnabled}
                  onChange={(e) => setGpsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E2E8F0] text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span className="text-[12px] leading-[16px] font-normal text-[#475569]">
                  Enable live GPS tracking during shift
                </span>
              </label>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#2563EB] px-4 py-3 text-[14px] leading-[20px] font-medium text-white mt-1"
              >
                <span
                  className="material-symbols-outlined text-[18px]"
                  aria-hidden="true"
                >
                  login
                </span>
                <span>Sign In to Field Portal</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/je/home")}
                className="w-full inline-flex items-center justify-center gap-2 rounded border border-[#E2E8F0] bg-white px-4 py-2.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
              >
                <span
                  className="material-symbols-outlined text-[18px] text-[#2563EB]"
                  aria-hidden="true"
                >
                  fingerprint
                </span>
                <span>Unlock with Biometrics</span>
              </button>
            </form>
          </section>
        </main>

        {/* Footer Status */}
        <footer className="flex flex-col items-center gap-2 text-center pb-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#DCFCE7] px-3 py-1 text-[#166534]">
            <span
              className="inline-block h-2 w-2 rounded-full bg-[#16A34A]"
              aria-hidden="true"
            />
            <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold">
              Offline Queue Synced • v2.4.1
            </span>
          </div>
          <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
            Need access? Contact BDO Office Control (
            <span className="font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium">
              RD_SAN_MIR
            </span>
            )
          </p>
        </footer>
      </div>
    </div>
  );
};

/**
 * 12. JanSetu Field JE — Home & Assigned Tasks (`je_12_home.html`)
 */
export const JEHomePage: React.FC = () => {
  const navigate = useNavigate();
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [liveTasks, setLiveTasks] = useState<Array<{
    semanticIssueId: string;
    title?: string;
    category: string;
    villageOrCity?: string;
    executionTrack?: string;
    status: string;
    slaDeadlineAt?: string;
  }> | null>(null);
  const [stats, setStats] = useState({ assigned: 5, dueToday: 2 });
  const [officerName, setOfficerName] = useState("Amit Kulkarni");
  const [officerMeta, setOfficerMeta] = useState("RD_SAN_MIR • MH-SAN-JE-042");

  useEffect(() => {
    if (!isApiConfigured()) return;
    const filterParam = activeFilter === "ALL" ? undefined : activeFilter;
    Promise.all([jeApi.listTasks(filterParam), jeApi.getProfile()])
      .then(([taskRes, profRes]) => {
        setLiveTasks((taskRes.tasks || []) as typeof liveTasks);
        if (taskRes.stats) {
          setStats({ assigned: taskRes.stats.assigned, dueToday: taskRes.stats.dueToday });
        }
        const off = (profRes as { officer?: { fullName?: string; officeId?: string; employeeId?: string } }).officer;
        if (off?.fullName) {
          setOfficerName(off.fullName);
          setOfficerMeta(`${off.officeId || "RD_SAN_MIR"} • ${off.employeeId || ""}`);
        }
      })
      .catch(() => {
        setLiveTasks([]);
      });
  }, [activeFilter]);

  const filters = [
    { id: "ALL", label: `All${liveTasks ? ` (${liveTasks.length})` : " (5)"}` },
    { id: "URGENT", label: "Urgent" },
    { id: "IN_PROGRESS", label: "In Progress" },
    { id: "NEEDS_RETAKE", label: "Needs Retake" },
  ];

  const openTask = (issueId: string) => {
    localStorage.setItem("jansetu_je_active_issue", issueId);
    navigate("/je/task");
  };

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-24">
        {/* Top Header */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="min-w-0">
            <h1 className="text-[16px] leading-[24px] font-semibold text-[#0F172A]">
              Hi, {officerName}
            </h1>
            <p className="font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#475569]">
              {officerMeta}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#166534]">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[#16A34A]"
                aria-hidden="true"
              />
              <span>Tracking ON</span>
            </span>

            <button
              type="button"
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded border border-[#E2E8F0] bg-white text-[#475569]"
            >
              <span
                className="material-symbols-outlined text-[20px]"
                aria-hidden="true"
              >
                notifications
              </span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="px-4 pt-4 flex flex-col gap-4">
          {/* Horizontal 2-Stat Strip */}
          <section
            aria-label="Task Summary"
            className="grid grid-cols-2 gap-2 items-stretch"
          >
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-col gap-1">
              <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]">
                Assigned
              </span>
              <span className="text-[20px] leading-[28px] tracking-[-0.15px] font-semibold text-[#0F172A] tabular-nums">
                {stats.assigned}
              </span>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-col gap-1">
              <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]">
                Due Today
              </span>
              <span className="text-[20px] leading-[28px] tracking-[-0.15px] font-semibold text-[#DC2626] tabular-nums">
                {stats.dueToday}
              </span>
            </div>
          </section>

          {/* Filter Pills */}
          <section
            aria-label="Filter Tasks"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {filters.map((f) => {
              const active = activeFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={
                    active
                      ? "shrink-0 rounded-full bg-[#2563EB] px-3.5 py-1.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-white"
                      : "shrink-0 rounded-full border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#475569]"
                  }
                >
                  <span>{f.label}</span>
                </button>
              );
            })}
          </section>

          {/* Task Cards Stack */}
          <section aria-label="Assigned Tasks" className="flex flex-col gap-3">
            {liveTasks ? (
              liveTasks.length === 0 ? (
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 text-center text-[13px] text-[#475569]">
                  No tasks assigned to this Field JE yet. Assign an issue from Office Head → Issues Queue.
                </div>
              ) : (
                liveTasks.map((t) => (
                  <article key={t.semanticIssueId} className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3">
                    <header className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                          {t.semanticIssueId} • {t.title || t.category}
                        </h2>
                        <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                          {t.villageOrCity || "Assigned Site"} • {t.status}
                        </p>
                      </div>
                      <span className="shrink-0 inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#991B1B] tabular-nums">
                        {t.slaDeadlineAt ? new Date(t.slaDeadlineAt).toLocaleDateString() : "24h SLA"}
                      </span>
                    </header>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded bg-[#F1F5F9] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#334155]">
                        {t.executionTrack || "Select Track"}
                      </span>
                    </div>
                    <footer className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openTask(t.semanticIssueId)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#2563EB] px-3 py-2 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-white"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">photo_camera</span>
                        <span>Open &amp; Update</span>
                      </button>
                    </footer>
                  </article>
                ))
              )
            ) : (
              <>
            {/* Task 1 */}
            <article className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3">
              <header className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                    RD-SAN-0142 • Deep Pothole
                  </h2>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                    Budhagaon (CT) • 1.2 km away
                  </p>
                </div>
                <span className="shrink-0 inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#991B1B] tabular-nums">
                  <span>4h 15m SLA</span>
                </span>
              </header>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded bg-[#F1F5F9] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#334155]">
                  <span>Track A: Routine O&amp;M</span>
                </span>
              </div>
              <footer className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/je/task")}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
                >
                  <span
                    className="material-symbols-outlined text-[16px]"
                    aria-hidden="true"
                  >
                    directions
                  </span>
                  <span>Navigate</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/je/task")}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#2563EB] px-3 py-2 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-white"
                >
                  <span
                    className="material-symbols-outlined text-[16px]"
                    aria-hidden="true"
                  >
                    photo_camera
                  </span>
                  <span>Start / Upload</span>
                </button>
              </footer>
            </article>

            {/* Task 3 */}
            <article className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3">
              <header className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                    RD-SAN-0139 • Culvert Crack
                  </h2>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                    Kupwad • 2.4 km away
                  </p>
                </div>
                <span className="shrink-0 inline-flex items-center rounded bg-[#F1F5F9] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#334155]">
                  <span>Track B: DLP Warranty</span>
                </span>
              </header>
              <footer className="flex items-center">
                <button
                  type="button"
                  onClick={() => navigate("/je/task")}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
                >
                  <span
                    className="material-symbols-outlined text-[16px]"
                    aria-hidden="true"
                  >
                    visibility
                  </span>
                  <span>Inspect Site</span>
                </button>
              </footer>
            </article>
              </>
            )}
          </section>
        </main>

        {/* Bottom Fixed Navigation Bar */}
        <nav
          aria-label="Field JE Navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-2 py-2 grid grid-cols-4 z-20"
        >
          <Link
            to="/je/home"
            aria-current="page"
            className="flex flex-col items-center justify-center gap-0.5 text-[#2563EB]"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              style={FILL_ICON}
              aria-hidden="true"
            >
              checklist
            </span>
            <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold">
              Tasks
            </span>
          </Link>
          <Link
            to="/je/map"
            className="flex flex-col items-center justify-center gap-0.5 text-[#475569]"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              map
            </span>
            <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold">
              Map
            </span>
          </Link>
          <Link
            to="/je/history"
            className="flex flex-col items-center justify-center gap-0.5 text-[#475569]"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              history
            </span>
            <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold">
              History
            </span>
          </Link>
          <Link
            to="/je/profile"
            className="flex flex-col items-center justify-center gap-0.5 text-[#475569]"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              person
            </span>
            <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold">
              Profile
            </span>
          </Link>
        </nav>
      </div>
    </div>
  );
};

/**
 * 13. JanSetu Field JE — Task Detail & Track Selection (`je_13_task_detail.html`)
 */
export const JETaskDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const activeIssueId = localStorage.getItem("jansetu_je_active_issue") || "RD-SAN-0142";
  const [track, setTrack] = useState<"A" | "B" | "C">("A");
  const [activeTab, setActiveTab] = useState<"updates" | "history">("updates");
  const [updateStatus, setUpdateStatus] = useState("WORK_IN_PROGRESS");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState("");
  const [taskData, setTaskData] = useState<{
    semanticIssueId: string;
    title?: string;
    description?: string;
    reportedAddress?: string;
    category: string;
    villageOrCity?: string;
    status: string;
    beforeLat: number;
    beforeLng: number;
    beforeImageKey?: string;
    timeline?: Array<{ status: string; actor: string; timestamp: string; note?: string }>;
  } | null>(null);
  const [taskLoading, setTaskLoading] = useState<boolean>(true);
  const [beforePhotoUrl, setBeforePhotoUrl] = useState<string>(() =>
    localStorage.getItem("jansetu_je_before_photo_issue") === activeIssueId
      ? localStorage.getItem("jansetu_je_before_photo") || ""
      : ""
  );

  const loadTask = () => {
    if (!isApiConfigured()) {
      setTaskLoading(false);
      return;
    }
    setTaskLoading(true);
    jeApi
      .getTaskDetail(activeIssueId)
      .then((res) => {
        const typed = res as { task?: typeof taskData; beforePhotoUrl?: string };
        const t = typed.task;
        if (t) {
          setTaskData(t);
          localStorage.setItem(
            "jansetu_je_task_meta",
            JSON.stringify({
              semanticIssueId: t.semanticIssueId,
              category: t.category,
              title: t.title || t.category,
              beforeLat: t.beforeLat,
              beforeLng: t.beforeLng,
              beforeImageKey: t.beforeImageKey,
              reportedAddress: t.reportedAddress || t.villageOrCity || "",
            })
          );
        }
        if (typed.beforePhotoUrl) {
          setBeforePhotoUrl(typed.beforePhotoUrl);
          localStorage.setItem("jansetu_je_before_photo", typed.beforePhotoUrl);
          localStorage.setItem("jansetu_je_before_photo_issue", activeIssueId);
        } else {
          setBeforePhotoUrl("");
          localStorage.removeItem("jansetu_je_before_photo");
          localStorage.removeItem("jansetu_je_before_photo_issue");
        }
      })
      .catch(() => {})
      .finally(() => setTaskLoading(false));
  };

  useEffect(() => {
    loadTask();
  }, [activeIssueId]);

  const handleSaveUpdate = async () => {
    setSaveFeedback("");
    if (!isApiConfigured()) {
      setNote("");
      return;
    }
    setSaving(true);
    try {
      await jeApi.postProgress(activeIssueId, {
        status: updateStatus,
        note: note.trim() || `Updated status to ${updateStatus}`,
      });
      setNote("");
      setSaveFeedback("Progress update saved!");
      loadTask();
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : "Failed to save update.");
    } finally {
      setSaving(false);
    }
  };

  const stepMap: Record<string, number> = {
    REPORTED: 1,
    ACKNOWLEDGED: 2,
    WORK_ASSIGNED: 3,
    WORK_IN_PROGRESS: 4,
    ESTIMATE_PENDING: 4,
    BLOCKED_DEPENDENCY: 4,
    PENDING_CITIZEN_VOTE: 6,
    CLOSED_AI_VERIFIED: 7,
    CLOSED: 7,
  };
  const currentStep = taskData ? stepMap[taskData.status] || 3 : 3;
  const timelineEntries = [...(taskData?.timeline || [])].reverse();

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-24">
        {/* Contextual Back Header */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/je/home"
              aria-label="Back to Assigned Tasks"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#E2E8F0] bg-white text-[#0F172A]"
            >
              <span
                className="material-symbols-outlined text-[20px]"
                aria-hidden="true"
              >
                arrow_back
              </span>
            </Link>
            <div className="min-w-0">
              <h1 className="text-[14px] leading-[20px] font-semibold text-[#0F172A] font-mono tabular-nums">
                {taskData?.semanticIssueId || activeIssueId}
              </h1>
              <p className="text-[12px] leading-[16px] font-normal text-[#475569] truncate">
                {taskData ? `${taskData.title || taskData.category} • ${taskData.villageOrCity || "—"}` : "Loading task..."}
              </p>
            </div>
          </div>

          <span className="shrink-0 inline-flex items-center rounded-full bg-[#FEE2E2] px-2.5 py-1 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#991B1B] tabular-nums">
            <span>4h 15m SLA</span>
          </span>
        </header>

        {/* Main Content */}
        <main className="px-4 pt-4 flex flex-col gap-4">
          {/* Citizen Evidence Photo */}
          <section
            aria-label="Citizen Report Evidence"
            className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden flex flex-col"
          >
            <div className="relative">
              {beforePhotoUrl ? (
                <img
                  src={beforePhotoUrl}
                  alt={taskData?.title || taskData?.category || "Citizen Before Photo"}
                  className="w-full h-48 object-cover bg-slate-100"
                />
              ) : (
                <div className={`w-full h-48 flex items-center justify-center bg-slate-100 text-[12px] font-medium text-[#64748B] ${taskLoading ? "animate-pulse" : ""}`}>
                  {taskLoading ? "Loading citizen before photo..." : "No citizen before photo available"}
                </div>
              )}
              <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded bg-[#0F172A]/90 px-2.5 py-1 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-white">
                <span>Before Photo • Citizen</span>
              </span>
            </div>

            <div className="p-4 flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                    {taskData?.title || taskData?.category || "Assigned Civic Issue"}
                  </h2>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569] mt-0.5">
                    {taskData?.description || taskData?.reportedAddress || "Inspect site and capture after-repair proof within 30m."}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 rounded bg-[#F1F5F9] px-2 py-1 font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#334155] tabular-nums">
                  <span
                    className="material-symbols-outlined text-[14px]"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <span>
                    {taskData?.beforeLat ? `${taskData.beforeLat.toFixed(4)}° N, ${taskData.beforeLng.toFixed(4)}° E` : "Location pending"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-[#DBEAFE] px-2 py-1 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#1E40AF] tabular-nums">
                  <span
                    className="material-symbols-outlined text-[14px]"
                    aria-hidden="true"
                  >
                    near_me
                  </span>
                  <span>≤30m geofence</span>
                </span>
              </div>

              <Link
                to="/je/spam"
                className="mt-2 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-3 py-2 text-[12px] font-semibold text-[#B91C1C] transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">flag</span>
                <span>Report Spam / Fake Issue</span>
              </Link>
            </div>
          </section>

          {/* Track Selection */}
          <section
            aria-label="Execution Track Selection"
            className="flex flex-col gap-2"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                Confirm Execution Track
              </h2>
              <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]">
                Required before capture
              </span>
            </div>

            <div
              className="flex flex-col gap-2"
              role="radiogroup"
              aria-label="Execution Track"
            >
              {/* Track A */}
              <label
                className={
                  track === "A"
                    ? "rounded-lg border-2 border-[#2563EB] bg-[#DBEAFE]/30 p-3 flex items-start gap-3 cursor-pointer"
                    : "rounded-lg border border-[#E2E8F0] bg-white p-3 flex items-start gap-3 cursor-pointer"
                }
              >
                <input
                  type="radio"
                  name="track"
                  value="A"
                  checked={track === "A"}
                  onChange={() => setTrack("A")}
                  className="mt-0.5 h-4 w-4 text-[#2563EB] border-[#64748B] focus:ring-[#2563EB]"
                />
                <div className="flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                      Track A: Routine O&amp;M
                    </span>
                    <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#1E40AF]">
                      <span>24h SLA</span>
                    </span>
                  </div>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                    Direct cold-mix / asphalt patch by departmental gang. AI
                    auto-close eligible.
                  </p>
                </div>
              </label>

              {/* Track B */}
              <label
                className={
                  track === "B"
                    ? "rounded-lg border-2 border-[#2563EB] bg-[#DBEAFE]/30 p-3 flex items-start gap-3 cursor-pointer"
                    : "rounded-lg border border-[#E2E8F0] bg-white p-3 flex items-start gap-3 cursor-pointer"
                }
              >
                <input
                  type="radio"
                  name="track"
                  value="B"
                  checked={track === "B"}
                  onChange={() => setTrack("B")}
                  className="mt-0.5 h-4 w-4 text-[#2563EB] border-[#64748B] focus:ring-[#2563EB]"
                />
                <div className="flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                      Track B: DLP Warranty
                    </span>
                    <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#334155]">
                      <span>Contractor</span>
                    </span>
                  </div>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                    Route notice to Defect Liability Period contractor for
                    zero-cost rectification.
                  </p>
                </div>
              </label>

              {/* Track C */}
              <label
                className={
                  track === "C"
                    ? "rounded-lg border-2 border-[#2563EB] bg-[#DBEAFE]/30 p-3 flex items-start gap-3 cursor-pointer"
                    : "rounded-lg border border-[#E2E8F0] bg-white p-3 flex items-start gap-3 cursor-pointer"
                }
              >
                <input
                  type="radio"
                  name="track"
                  value="C"
                  checked={track === "C"}
                  onChange={() => setTrack("C")}
                  className="mt-0.5 h-4 w-4 text-[#2563EB] border-[#64748B] focus:ring-[#2563EB]"
                />
                <div className="flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                      Track C: Estimate / Tender
                    </span>
                    <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#92400E]">
                      <span>BDO Approval</span>
                    </span>
                  </div>
                  <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                    Requires BOQ measurement &amp; formal budget sanction from
                    Office Head.
                  </p>
                </div>
              </label>
            </div>
          </section>

          {/* Status Progression (7-Step Horizontal Stepper) */}
          <section
            aria-label="Status Progression"
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                Status Progression
              </h2>
              <span className="rounded-full bg-[#DBEAFE] px-2.5 py-0.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#1E40AF] tabular-nums">
                Step {currentStep} of 7
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1 items-start text-center">
              {[
                { num: 1, label: "Reported" },
                { num: 2, label: "Ack" },
                { num: 3, label: "Assigned" },
                { num: 4, label: "In Prog" },
                { num: 5, label: "Submit" },
                { num: 6, label: "Verify" },
                { num: 7, label: "Closed" },
              ].map((s) => {
                const done =
                  s.num <= 4
                    ? currentStep >= s.num && taskData?.status !== "BLOCKED_DEPENDENCY"
                    : currentStep >= s.num;
                const active = !done && currentStep === s.num;
                return (
                  <div key={s.num} className="flex flex-col items-center gap-1">
                    {done ? (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#16A34A] text-white">
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">check</span>
                      </span>
                    ) : active ? (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#2563EB] bg-[#DBEAFE] text-[12px] font-semibold text-[#1E40AF] tabular-nums">
                        {s.num}
                      </span>
                    ) : (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F1F5F9] text-[12px] font-semibold text-[#475569] tabular-nums">
                        {s.num}
                      </span>
                    )}
                    <span className={`text-[10px] font-semibold leading-tight ${active ? "text-[#2563EB]" : done ? "text-[#0F172A]" : "text-[#475569]"}`}>
                      {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Progress Updates & Activity History */}
          <section
            aria-label="Progress Updates and Activity History"
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3"
          >
            {/* Header Tabs + Post Update CTA */}
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("updates")}
                  className={
                    activeTab === "updates"
                      ? "border-b-2 border-[#2563EB] pb-2.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#2563EB]"
                      : "border-b-2 border-transparent pb-2.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]"
                  }
                >
                  Progress Updates ({timelineEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className={
                    activeTab === "history"
                      ? "border-b-2 border-[#2563EB] pb-2.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#2563EB]"
                      : "border-b-2 border-transparent pb-2.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]"
                  }
                >
                  Activity History
                </button>
              </div>
              <button
                type="button"
                className="mb-2 inline-flex items-center gap-1 rounded bg-[#0F172A] px-2.5 py-1.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-white"
              >
                <span
                  className="material-symbols-outlined text-[14px]"
                  aria-hidden="true"
                >
                  add
                </span>
                <span>Post Update</span>
              </button>
            </div>

            {/* Inline Update Composer */}
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex flex-col gap-2">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="je-status-select"
                  className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]"
                >
                  Update Status
                </label>
                <select
                  id="je-status-select"
                  value={updateStatus}
                  onChange={(e) => setUpdateStatus(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] leading-[16px] font-normal text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                >
                  <option value="WORK_IN_PROGRESS">Work In Progress</option>
                  <option value="BLOCKED_DEPENDENCY">
                    Blocked — Waiting on Another Dept
                  </option>
                </select>
              </div>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-label="Progress note"
                placeholder="Enter progress note (e.g., Repair team dispatched, material arranged)..."
                className="w-full rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] leading-[16px] font-normal text-[#0F172A] placeholder:text-[#475569] focus:border-[#2563EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNote("")}
                  className="rounded px-3 py-1.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveUpdate}
                  className="rounded bg-[#2563EB] px-3.5 py-1.5 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Update"}
                </button>
              </div>
              {saveFeedback && (
                <p className="text-[11px] font-medium text-[#1E40AF] pt-1">{saveFeedback}</p>
              )}
            </div>

            {/* Compact Live Timeline Log Rows */}
            <div className="divide-y divide-[#E2E8F0]">
              {timelineEntries.length === 0 ? (
                <p className="py-3 text-[12px] text-[#475569]">No progress updates posted yet.</p>
              ) : (
                timelineEntries.map((ev, idx) => (
                  <div key={idx} className="py-2.5 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#2563EB]">
                        {ev.status}
                      </span>
                      <span className="text-[12px] leading-[16px] font-normal text-[#475569] tabular-nums">
                        {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[12px] leading-[16px] font-normal text-[#475569]">
                      {ev.actor}{ev.note ? ` — ${ev.note}` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </main>

        {/* Bottom Sticky Action Bar */}
        <footer className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-4 py-3 flex items-center gap-2 z-20">
          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              directions
            </span>
            <span>Navigate</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/je/camera")}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded bg-[#2563EB] px-4 py-2.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-white"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              photo_camera
            </span>
            <span>Capture Live After Photo (≤30m)</span>
          </button>
        </footer>
      </div>
    </div>
  );
};

/**
 * 14. JanSetu Field JE — Live Front-Camera Capture (`je_14_camera.html`)
 */
function evaluateCanvasQuality(canvas: HTMLCanvasElement): { ok: boolean; reason?: string } {
  const w = 160;
  const h = 120;
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext("2d");
  if (!ctx) return { ok: true };
  ctx.drawImage(canvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let sumLum = 0;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    sumLum += lum;
  }
  const meanLum = sumLum / (w * h);
  if (meanLum < 22) {
    return { ok: false, reason: "Photo is too dark. Move to better lighting and retake." };
  }
  let lapSum = 0;
  let lapSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = 4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - w] - gray[idx + w];
      lapSum += lap;
      lapSq += lap * lap;
      count++;
    }
  }
  const meanLap = lapSum / count;
  const variance = lapSq / count - meanLap * meanLap;
  if (variance < 16) {
    return { ok: false, reason: "Photo is too blurry or obstructed. Hold steady and retake." };
  }
  return { ok: true };
}

export const JECameraCapturePage: React.FC = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIssueId = localStorage.getItem("jansetu_je_active_issue") || "RD-SAN-0142";
  const beforePhotoRef = localStorage.getItem("jansetu_je_before_photo") || "";
  const [taskMetaState, setTaskMetaState] = useState<{
    category?: string;
    beforeLat?: number;
    beforeLng?: number;
    beforeImageKey?: string;
  }>(() => {
    try {
      return JSON.parse(localStorage.getItem("jansetu_je_task_meta") || "{}");
    } catch {
      return {};
    }
  });
  const taskMeta = taskMetaState;

  useEffect(() => {
    if (taskMeta.beforeImageKey || !isApiConfigured()) return;
    jeApi
      .getTaskDetail(activeIssueId)
      .then((res) => {
        const typed = res as {
          task?: {
            semanticIssueId?: string;
            category?: string;
            title?: string;
            beforeLat?: number;
            beforeLng?: number;
            beforeImageKey?: string;
            reportedAddress?: string;
            villageOrCity?: string;
          };
          beforePhotoUrl?: string;
        };
        const t = typed.task;
        if (t) {
          const nextMeta = {
            semanticIssueId: t.semanticIssueId || activeIssueId,
            category: t.category,
            title: t.title || t.category,
            beforeLat: t.beforeLat,
            beforeLng: t.beforeLng,
            beforeImageKey: t.beforeImageKey,
            reportedAddress: t.reportedAddress || t.villageOrCity || "",
          };
          setTaskMetaState(nextMeta);
          localStorage.setItem("jansetu_je_task_meta", JSON.stringify(nextMeta));
        }
        if (typed.beforePhotoUrl) {
          localStorage.setItem("jansetu_je_before_photo", typed.beforePhotoUrl);
          localStorage.setItem("jansetu_je_before_photo_issue", activeIssueId);
        }
      })
      .catch(() => {});
  }, [activeIssueId, taskMeta.beforeImageKey]);

  const [cameraError, setCameraError] = useState("");
  const [captureReject, setCaptureReject] = useState("");
  const [validatingCapture, setValidatingCapture] = useState(false);
  const [showGhost, setShowGhost] = useState(Boolean(beforePhotoRef));
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number }>({
    lat: taskMeta.beforeLat || 16.8743,
    lng: taskMeta.beforeLng || 74.6192,
    acc: 8,
  });
  const [aiGuide, setAiGuide] = useState<{ score: number | null; text: string }>({
    score: null,
    text: "Point rear camera at site to align with Before Ref.",
  });

  useEffect(() => {
    let stream: MediaStream | null = null;
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { exact: "environment" } }, audio: false })
        .catch(() =>
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
        )
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
          }
        })
        .catch(() => {
          setCameraError("Rear camera permission denied or unavailable on this device.");
        });
    } else {
      setCameraError("Live camera API not supported in this browser.");
    }

    const watchId = navigator.geolocation?.watchPosition(
      (pos) => {
        setGps({
          lat: Math.round(pos.coords.latitude * 10000) / 10000,
          lng: Math.round(pos.coords.longitude * 10000) / 10000,
          acc: Math.round(pos.coords.accuracy),
        });
      },
      () => {},
      { enableHighAccuracy: true }
    );

    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (watchId !== undefined) navigator.geolocation?.clearWatch(watchId);
    };
  }, []);

  // Periodic AI angle-alignment guidance referencing the Before photo
  useEffect(() => {
    if (!taskMeta.beforeImageKey) return;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !isApiConfigured()) return;
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, 320, 240);
      const b64 = canvas.toDataURL("image/jpeg", 0.6).split(",")[1] || "";
      jeApi
        .getLiveFrameHint({
          liveFrameBase64: b64,
          beforeImageKey: taskMeta.beforeImageKey,
          issueCategory: taskMeta.category || "POTHOLE",
          mode: "RESOLUTION",
        })
        .then((hint) => {
          setAiGuide({ score: hint.alignmentScore, text: hint.guidanceText });
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [taskMeta.category, taskMeta.beforeImageKey]);

  const handleCapture = async () => {
    setCaptureReject("");
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      setCaptureReject("Camera stream not ready yet.");
      return;
    }
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const quality = evaluateCanvasQuality(canvas);
    if (!quality.ok) {
      setCaptureReject(quality.reason || "Photo discarded due to poor quality.");
      return;
    }

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    if (isApiConfigured()) {
      setValidatingCapture(true);
      try {
        const b64 = dataUrl.split(",")[1] || "";
        const civic = await jeApi.quickCivicCheck(b64);
        if (!civic.isCivicIssue) {
          setCaptureReject(
            `Photo discarded (${civic.detectedLabel}): ${civic.reason || "Not a valid outdoor civic site."}`
          );
          return;
        }
        if (taskMeta.beforeImageKey) {
          try {
            const hint = await jeApi.getLiveFrameHint({
              liveFrameBase64: b64,
              beforeImageKey: taskMeta.beforeImageKey,
              issueCategory: taskMeta.category || "POTHOLE",
              mode: "RESOLUTION",
            });
            if (hint.alignmentScore > 0 && hint.alignmentScore < 40) {
              setCaptureReject(
                `Photo discarded (${hint.alignmentScore}% match): ${hint.guidanceText || "Scene does not match expected repair site."}`
              );
              return;
            }
          } catch {
            // Do not block capture if live frame-hint fails; Gate 1-3 runs on submitProof
          }
        }
      } catch (err) {
        setCaptureReject(err instanceof Error ? err.message : "AI check failed. Retake photo.");
        return;
      } finally {
        setValidatingCapture(false);
      }
    }

    localStorage.setItem("jansetu_je_captured_after", dataUrl);
    localStorage.setItem("jansetu_je_captured_gps", JSON.stringify(gps));
    localStorage.setItem("jansetu_je_captured_time", new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    navigate("/je/ai-check");
  };

  const liveDistM =
    taskMeta.beforeLat && taskMeta.beforeLng
      ? haversineDistM(taskMeta.beforeLat, taskMeta.beforeLng, gps.lat, gps.lng)
      : 0;

  return (
    <div className="min-h-screen w-full bg-[#0F172A] text-white antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#0F172A] sm:shadow-sm flex flex-col justify-between">
        <canvas ref={canvasRef} className="hidden" />
        {/* Top Camera Bar */}
        <header className="px-4 py-3 flex items-center justify-between gap-2 border-b border-[#475569]">
          <Link
            to="/je/task"
            aria-label="Close Camera"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#475569] text-white"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </Link>
          <div className="text-center">
            <h1 className="text-[14px] leading-[20px] font-semibold text-white font-mono tabular-nums">
              {activeIssueId} • After Proof
            </h1>
            <p className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#E2E8F0]">
              Rear Camera Only (Gallery Disabled)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGhost((v) => !v)}
            className="inline-flex h-9 px-2.5 items-center justify-center rounded-full bg-[#1E293B] text-[11px] font-semibold text-white border border-white/20"
          >
            {showGhost ? "Ghost ON" : "Ghost OFF"}
          </button>
        </header>

        {/* Viewfinder Area */}
        <main className="relative flex-1 flex flex-col justify-between p-3 gap-3">
          <div className="relative flex-1 rounded-xl overflow-hidden border border-[#475569] min-h-[420px] flex flex-col justify-between bg-black">
            {cameraError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-2 bg-[#1E293B]">
                <span className="material-symbols-outlined text-[36px] text-[#F59E0B]">no_photography</span>
                <p className="text-[13px] font-medium text-white">{cameraError}</p>
                <p className="text-[11px] text-[#94A3B8]">Gallery upload is disabled by policy. Allow camera access to capture live proof.</p>
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}

            {showGhost && beforePhotoRef && (
              <img
                src={beforePhotoRef}
                alt="Ghost Before Overlay"
                className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
              />
            )}

            {captureReject && (
              <div className="relative z-20 mx-3 mt-2 rounded-lg bg-[#991B1B]/95 border border-[#FCA5A5] px-3 py-2 text-[12px] font-semibold text-white">
                {captureReject}
              </div>
            )}

            {/* Top Telemetry Overlay */}
            <div className="relative z-10 p-3 flex items-start justify-between gap-2">
              <div className="rounded bg-[#0F172A]/90 px-2.5 py-1.5 flex flex-col gap-0.5">
                <span className="font-mono text-[12px] leading-[16px] font-medium text-white tabular-nums">
                  {gps.lat}° N, {gps.lng}° E
                </span>
                <span className="inline-flex items-center gap-1.5 text-[12px] leading-[14px] font-semibold text-white">
                  <span className={`inline-block h-2 w-2 rounded-full ${liveDistM <= 30 ? "bg-[#16A34A]" : "bg-[#F59E0B]"}`} aria-hidden="true" />
                  <span>{liveDistM}m from site (±{gps.acc}m) • {liveDistM <= 30 ? "≤30m OK" : ">30m"}</span>
                </span>
              </div>
              <span className="rounded bg-[#0F172A]/90 px-2.5 py-1 font-mono text-[12px] font-medium text-white">
                LIVE
              </span>
            </div>

            {/* AI Alignment Guide Box */}
            <div className="relative z-10 mx-auto my-auto w-64 h-44 border-2 border-dashed border-white/80 rounded-lg flex items-end justify-center p-2">
              <span className="rounded bg-[#0F172A]/90 px-2.5 py-1 text-[11px] font-semibold text-white text-center">
                {aiGuide.text}
              </span>
            </div>

            {/* Bottom Reference Overlay */}
            <div className="relative z-10 p-3 flex items-end justify-between gap-3">
              <div className="rounded-lg border border-white/40 bg-[#0F172A]/90 p-1.5 flex items-center gap-2">
                {beforePhotoRef ? (
                  <img
                    src={beforePhotoRef}
                    alt="Citizen Before Photo reference"
                    className="h-12 w-12 rounded object-cover"
                  />
                ) : (
                  <div className="h-12 w-12 rounded bg-slate-800 flex items-center justify-center text-[10px] text-slate-400">
                    No Ref
                  </div>
                )}
                <div className="pr-2 flex flex-col">
                  <span className="text-[12px] font-semibold text-white">Before Ref.</span>
                  <span className="text-[11px] text-[#E2E8F0]">Match angle</span>
                </div>
              </div>

              <span className="rounded-full bg-[#7C3AED] px-2.5 py-1 text-[12px] font-semibold text-white tabular-nums">
                AI Angle Match: {aiGuide.score !== null ? `${aiGuide.score}%` : "Checking..."}
              </span>
            </div>
          </div>
        </main>

        {/* Bottom Shutter Controls (No Gallery Upload) */}
        <footer className="px-4 py-4 flex items-center justify-center gap-6 border-t border-[#475569]">
          <button
            type="button"
            disabled={validatingCapture}
            onClick={handleCapture}
            aria-label="Capture Live After Photo"
            className="h-16 w-16 rounded-full border-4 border-white bg-[#2563EB] disabled:opacity-50 flex items-center justify-center text-white hover:opacity-95"
          >
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">photo_camera</span>
          </button>
        </footer>
      </div>
    </div>
  );
};

/**
 * 15. JanSetu Field JE — Instant AI Pre-Check Result (`je_15_ai_check.html`)
 */
export const JEAiCheckPage: React.FC = () => {
  const navigate = useNavigate();
  const [remarks, setRemarks] = useState(
    "Repair work completed and site cleared."
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [verifyRes, setVerifyRes] = useState<JeSubmitProofRes | null>(null);
  const activeIssueId = localStorage.getItem("jansetu_je_active_issue") || "RD-SAN-0142";
  const capturedDataUrl = localStorage.getItem("jansetu_je_captured_after") || "";
  const capturedTime = localStorage.getItem("jansetu_je_captured_time") || "Live";
  const taskMeta = (() => {
    try {
      return JSON.parse(localStorage.getItem("jansetu_je_task_meta") || "{}") as {
        beforeLat?: number;
        beforeLng?: number;
        category?: string;
      };
    } catch {
      return {};
    }
  })();
  const capturedGps = (() => {
    try {
      return JSON.parse(localStorage.getItem("jansetu_je_captured_gps") || "{}") as {
        lat?: number;
        lng?: number;
        acc?: number;
      };
    } catch {
      return {};
    }
  })();
  const liveDistM =
    taskMeta.beforeLat && taskMeta.beforeLng && capturedGps.lat && capturedGps.lng
      ? haversineDistM(taskMeta.beforeLat, taskMeta.beforeLng, capturedGps.lat, capturedGps.lng)
      : 0;

  const handleSubmitProof = async () => {
    setSubmitError("");
    if (!isApiConfigured()) {
      navigate("/je/home");
      return;
    }
    setSubmitting(true);
    try {
      const b64 = capturedDataUrl.includes(",") ? capturedDataUrl.split(",")[1] : capturedDataUrl;
      const res = await jeApi.submitProof(activeIssueId, {
        ...(b64 ? { afterInlineBase64: b64 } : { afterMediaTrackingId: `trk_${Date.now()}` }),
        lat: capturedGps.lat ?? taskMeta.beforeLat ?? 16.8743,
        lng: capturedGps.lng ?? taskMeta.beforeLng ?? 74.6192,
        gpsAccuracyMeters: capturedGps.acc ?? 9,
        captureMode: "ENVIRONMENT_CAMERA",
        capturedAtEpoch: Math.floor(Date.now() / 1000),
        isNightCapture: false,
        remarks,
      });
      setVerifyRes(res);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "AI verification failed. Please retake photo.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-24">
        {/* Contextual Back Header */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/je/camera"
              aria-label="Back to Camera"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#E2E8F0] bg-white text-[#0F172A]"
            >
              <span
                className="material-symbols-outlined text-[20px]"
                aria-hidden="true"
              >
                arrow_back
              </span>
            </Link>
            <div className="min-w-0">
              <h1 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
                AI Fix Verification
              </h1>
              <p className="font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#475569] tabular-nums">
                {activeIssueId}
              </p>
            </div>
          </div>

          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#EDE9FE] px-2.5 py-1 text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#5B21B6] tabular-nums">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">auto_awesome</span>
            <span>
              {verifyRes?.sceneMatchScore != null ? `${verifyRes.sceneMatchScore}% Match` : "Pending AI"}
            </span>
          </span>
        </header>

        {/* Main Content */}
        <main className="px-4 pt-4 flex flex-col gap-4">
          {submitError && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-[12px] font-semibold text-[#991B1B]">
              {submitError}
            </div>
          )}

          {/* AI Verdict Banner */}
          {verifyRes ? (
            <section
              aria-label="AI Verdict"
              className={`rounded-lg border p-4 flex items-start gap-3 ${
                verifyRes.decision === "REJECTED_RETRY" || verifyRes.decision === "REJECTED_FAKE"
                  ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]"
                  : "border-[#16A34A] bg-[#DCFCE7] text-[#166534]"
              }`}
            >
              <span className="material-symbols-outlined text-[24px] shrink-0" style={FILL_ICON} aria-hidden="true">
                {verifyRes.decision === "REJECTED_RETRY" || verifyRes.decision === "REJECTED_FAKE" ? "error" : "verified"}
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-[14px] leading-[20px] font-semibold">
                  {verifyRes.decision} • Next: {verifyRes.nextStatus}
                </h2>
                <p className="text-[12px] leading-[16px] font-normal">
                  {verifyRes.reasoning}
                </p>
              </div>
            </section>
          ) : (
            <section
              aria-label="AI Verdict"
              className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] p-4 flex items-start gap-3"
            >
              <span className="material-symbols-outlined text-[24px] text-[#1D4ED8] shrink-0" style={FILL_ICON} aria-hidden="true">
                fact_check
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="text-[14px] leading-[20px] font-semibold text-[#1E3A8A]">
                  Ready for Live AI Verification
                </h2>
                <p className="text-[12px] leading-[16px] font-normal text-[#1E40AF]">
                  Tap below to run Gate 1–3 AI comparison against the Citizen Before Photo.
                </p>
              </div>
            </section>
          )}

          {/* Before vs After Comparison */}
          <section
            aria-label="Before and After Comparison"
            className="grid grid-cols-2 gap-2"
          >
            <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden flex flex-col">
              {localStorage.getItem("jansetu_je_before_photo") ? (
                <img
                  src={localStorage.getItem("jansetu_je_before_photo") || ""}
                  alt="Before repair citizen photo"
                  className="w-full h-32 object-cover"
                />
              ) : (
                <div className="w-full h-32 bg-slate-100 flex items-center justify-center text-[11px] text-[#64748B]">
                  No Before Photo
                </div>
              )}
              <div className="p-2 flex items-center justify-between">
                <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#475569]">
                  Before
                </span>
                <span className="font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#475569]">
                  Citizen
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-[#16A34A] bg-white overflow-hidden flex flex-col">
              <img
                src={localStorage.getItem("jansetu_je_captured_after") || AFTER_REPAIRED_IMG}
                alt="After repair live capture"
                className="w-full h-32 object-cover"
              />
              <div className="p-2 flex items-center justify-between">
                <span className="text-[12px] leading-[14px] tracking-[0.2px] font-semibold text-[#166534]">
                  After (Live)
                </span>
                <span className="font-mono text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#166534]">
                  {capturedTime}
                </span>
              </div>
            </div>
          </section>

          {/* Automated Verification Checks */}
          <section
            aria-label="Automated Checks"
            className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3"
          >
            <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">
              Verification Checks
            </h2>

            <ul className="flex flex-col gap-2">
              {(() => {
                const dist = verifyRes ? Math.round(verifyRes.distanceMeters) : liveDistM;
                const gpsOk = dist <= 30;
                const sceneScore = verifyRes?.sceneMatchScore;
                const sceneOk = sceneScore != null && sceneScore >= 55;
                const fixScore = verifyRes?.fixConfidenceScore;
                const fixOk = fixScore != null && fixScore >= 60;
                const clarityOk = Boolean(verifyRes && verifyRes.gate1Passed && verifyRes.clarityScore >= 40);
                const renderIcon = (pending: boolean, ok: boolean) => (
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      pending ? "text-[#94A3B8]" : ok ? "text-[#16A34A]" : "text-[#DC2626]"
                    }`}
                    style={FILL_ICON}
                    aria-hidden="true"
                  >
                    {pending ? "schedule" : ok ? "check_circle" : "cancel"}
                  </span>
                );
                return (
                  <>
                    <li className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                      <div className="flex items-center gap-2">
                        {renderIcon(false, gpsOk)}
                        <span className="text-[12px] leading-[16px] font-normal text-[#0F172A]">
                          GPS Geofence Match
                        </span>
                      </div>
                      <span className={`text-[12px] leading-[14px] tracking-[0.2px] font-semibold tabular-nums ${gpsOk ? "text-[#166534]" : "text-[#991B1B]"}`}>
                        {dist}m from site {gpsOk ? "(≤30m OK)" : "(>30m)"}
                      </span>
                    </li>
                    <li className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                      <div className="flex items-center gap-2">
                        {renderIcon(sceneScore == null, sceneOk)}
                        <span className="text-[12px] leading-[16px] font-normal text-[#0F172A]">
                          Background Alignment
                        </span>
                      </div>
                      <span className={`text-[12px] leading-[14px] tracking-[0.2px] font-semibold tabular-nums ${sceneScore == null ? "text-[#64748B]" : sceneOk ? "text-[#166534]" : "text-[#991B1B]"}`}>
                        {sceneScore != null ? `${sceneScore}% match` : "Pending"}
                      </span>
                    </li>
                    <li className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                      <div className="flex items-center gap-2">
                        {renderIcon(fixScore == null, fixOk)}
                        <span className="text-[12px] leading-[16px] font-normal text-[#0F172A]">
                          Fix Confidence
                        </span>
                      </div>
                      <span className={`text-[12px] leading-[14px] tracking-[0.2px] font-semibold tabular-nums ${fixScore == null ? "text-[#64748B]" : fixOk ? "text-[#166534]" : "text-[#991B1B]"}`}>
                        {fixScore != null ? `${fixScore}%` : "Pending"}
                      </span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {renderIcon(!verifyRes, clarityOk)}
                        <span className="text-[12px] leading-[16px] font-normal text-[#0F172A]">
                          Clarity &amp; Tamper Check
                        </span>
                      </div>
                      <span className={`text-[12px] leading-[14px] tracking-[0.2px] font-semibold tabular-nums ${!verifyRes ? "text-[#64748B]" : clarityOk ? "text-[#166534]" : "text-[#991B1B]"}`}>
                        {verifyRes ? (verifyRes.gate1Passed ? `Clarity ${verifyRes.clarityScore}` : (verifyRes.gate1FailureReason || "Failed Gate 1")) : "Pending"}
                      </span>
                    </li>
                  </>
                );
              })()}
            </ul>
          </section>

          {/* Field Remarks */}
          <section aria-label="JE Remarks" className="flex flex-col gap-1.5">
            <label
              htmlFor="je-remarks"
              className="text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
            >
              Field Remarks (Optional)
            </label>
            <textarea
              id="je-remarks"
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Add material or site notes..."
              className="w-full rounded border border-[#E2E8F0] bg-white px-3 py-2 text-[12px] leading-[16px] font-normal text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
            />
          </section>
        </main>

        {/* Bottom Sticky Action Bar */}
        <footer className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-4 py-3 flex items-center gap-2 z-20">
          <Link
            to="/je/camera"
            className="inline-flex items-center justify-center gap-1.5 rounded border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-[#0F172A]"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              replay
            </span>
            <span>Retake</span>
          </Link>
          {verifyRes && verifyRes.decision !== "REJECTED_RETRY" && verifyRes.decision !== "REJECTED_FAKE" ? (
            <button
              type="button"
              onClick={() => navigate("/je/home")}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded bg-[#16A34A] px-4 py-2.5 text-[12px] font-semibold text-white"
            >
              <span>Done • Back to Tasks</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitProof}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded bg-[#2563EB] px-4 py-2.5 text-[12px] leading-[16px] tracking-[0.1px] font-medium text-white disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">send</span>
              <span>{submitting ? "Running AI Verification..." : "Verify with AI & Submit"}</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};

/**
 * 16. JanSetu Field JE — Profile (Live Data, Recent Tasks moved to History tab)
 */
export const JEHistoryProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<{
    officer?: { fullName?: string; employeeId?: string; officeId?: string; designation?: string; officialEmail?: string; trackingEnabled?: boolean };
    metrics30d?: { resolved: number; aiPassRate: number; avgSlaHours: number };
  }>({});

  useEffect(() => {
    if (!isApiConfigured()) return;
    jeApi
      .getProfile()
      .then((res) => setProfile(res as typeof profile))
      .catch(() => {});
  }, []);

  const jeName = profile.officer?.fullName || "Loading...";
  const jeId = profile.officer?.employeeId || localStorage.getItem("jansetu_dev_employee_id") || "—";
  const jeOffice = profile.officer?.officeId || localStorage.getItem("jansetu_dev_office_id") || "—";
  const jeDesignation = profile.officer?.designation || "Junior Engineer";
  const metrics = profile.metrics30d ?? { resolved: 0, aiPassRate: 100, avgSlaHours: 0 };

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-24">
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="min-w-0">
            <h1 className="text-[16px] leading-[24px] font-semibold text-[#0F172A]">{jeName}</h1>
            <p className="font-mono text-[12px] leading-[16px] font-medium text-[#475569]">
              {jeOffice} • {jeId}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[12px] font-semibold text-[#166534]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
            <span>{profile.officer?.trackingEnabled ? "Tracking ON" : "Active"}</span>
          </span>
        </header>

        <main className="px-4 pt-4 flex flex-col gap-4">
          <section aria-label="Officer Identity" className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-[#DBEAFE] text-[#1E40AF] flex items-center justify-center text-[14px] font-semibold shrink-0">
                <span>{jeName.slice(0, 2).toUpperCase()}</span>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] leading-[20px] font-semibold text-[#0F172A]">{jeName}</h2>
                <p className="text-[12px] leading-[16px] text-[#475569]">{jeDesignation}</p>
                {profile.officer?.officialEmail && (
                  <p className="text-[11px] text-[#64748B] truncate">{profile.officer.officialEmail}</p>
                )}
              </div>
            </div>
            <div className="rounded bg-[#F8FAFC] px-3 py-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#0F172A]">Live GPS Shift Tracking</p>
                <p className="text-[12px] text-[#475569]">Shared with {jeOffice} Office Head</p>
              </div>
              <span className="inline-flex items-center rounded-full bg-[#DCFCE7] px-2.5 py-1 text-[12px] font-semibold text-[#166534]">
                Active
              </span>
            </div>
          </section>

          <section aria-label="30-Day Performance" className="grid grid-cols-3 gap-2 items-stretch">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-[#475569]">Resolved</span>
              <span className="text-[20px] font-semibold text-[#0F172A] tabular-nums">{metrics.resolved}</span>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-[#475569]">AI Pass</span>
              <span className="text-[20px] font-semibold text-[#166534] tabular-nums">{metrics.aiPassRate}%</span>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-[#475569]">Avg SLA</span>
              <span className="text-[20px] font-semibold text-[#2563EB] tabular-nums">{metrics.avgSlaHours}h</span>
            </div>
          </section>

          <Link
            to="/je/history"
            className="w-full inline-flex items-center justify-center gap-2 rounded border border-[#E2E8F0] bg-white px-4 py-2.5 text-[12px] font-medium text-[#0F172A]"
          >
            <span className="material-symbols-outlined text-[18px]">history</span>
            <span>View Completed Task History</span>
          </Link>

          <Link
            to="/je/login"
            className="w-full inline-flex items-center justify-center gap-2 rounded border border-[#DC2626] bg-white px-4 py-2.5 text-[12px] font-medium text-[#DC2626]"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span>End Shift &amp; Sign Out</span>
          </Link>
        </main>

        <nav aria-label="Field JE Navigation" className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-2 py-2 grid grid-cols-4 z-20">
          <Link to="/je/home" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">checklist</span>
            <span className="text-[12px] font-semibold">Tasks</span>
          </Link>
          <Link to="/je/map" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">map</span>
            <span className="text-[12px] font-semibold">Map</span>
          </Link>
          <Link to="/je/history" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">history</span>
            <span className="text-[12px] font-semibold">History</span>
          </Link>
          <Link to="/je/profile" aria-current="page" className="flex flex-col items-center justify-center gap-0.5 text-[#2563EB]">
            <span className="material-symbols-outlined text-[22px]" style={FILL_ICON}>person</span>
            <span className="text-[12px] font-semibold">Profile</span>
          </Link>
        </nav>
      </div>
    </div>
  );
};

/**
 * 17. JanSetu Field JE — Assigned Issues Real-Time Map (/je/map)
 */
function JEBoundsFitter({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else if (points.length > 1) {
      map.fitBounds(points, { padding: [40, 40], maxZoom: 16 });
    }
  }, [map, points]);
  return null;
}

export const JEMapPage: React.FC = () => {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<Array<{
    semanticIssueId: string;
    title?: string;
    category: string;
    villageOrCity?: string;
    status: string;
    beforeLat?: number;
    beforeLng?: number;
    latitude?: number;
    longitude?: number;
  }>>([]);

  useEffect(() => {
    if (!isApiConfigured()) return;
    jeApi.listTasks().then((res) => setTasks((res.tasks || []) as typeof tasks)).catch(() => {});
  }, []);

  const mappedTasks = tasks
    .map((t) => ({
      ...t,
      lat: typeof t.beforeLat === "number" ? t.beforeLat : t.latitude,
      lng: typeof t.beforeLng === "number" ? t.beforeLng : t.longitude,
    }))
    .filter(
      (t): t is typeof t & { lat: number; lng: number } =>
        typeof t.lat === "number" &&
        typeof t.lng === "number" &&
        Number.isFinite(t.lat) &&
        Number.isFinite(t.lng) &&
        (t.lat !== 0 || t.lng !== 0)
    );

  const center: [number, number] = mappedTasks[0]
    ? [mappedTasks[0].lat, mappedTasks[0].lng]
    : [16.8742, 74.6191];

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-20">
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3">
          <h1 className="text-[16px] font-semibold text-[#0F172A]">Assigned Tasks Map</h1>
          <p className="text-[12px] text-[#475569]">{mappedTasks.length} active pins assigned to you</p>
        </header>

        <main className="flex-1 relative min-h-[540px]">
          <MapContainer center={center} zoom={13} style={{ width: "100%", height: "560px" }}>
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <JEBoundsFitter points={mappedTasks.map((t) => [t.lat, t.lng])} />
            {mappedTasks.map((t) => (
              <CircleMarker
                key={t.semanticIssueId}
                center={[t.lat, t.lng]}
                radius={10}
                pathOptions={{ color: "#FFFFFF", weight: 2.5, fillColor: "#2563EB", fillOpacity: 1 }}
                eventHandlers={{
                  click: () => {
                    localStorage.setItem("jansetu_je_active_issue", t.semanticIssueId);
                    navigate("/je/task");
                  },
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -8]}>
                  <span className="font-mono text-[11px] font-semibold">{t.semanticIssueId}</span>
                </Tooltip>
              </CircleMarker>
            ))}
          </MapContainer>
        </main>

        <nav aria-label="Field JE Navigation" className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-2 py-2 grid grid-cols-4 z-20">
          <Link to="/je/home" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">checklist</span>
            <span className="text-[12px] font-semibold">Tasks</span>
          </Link>
          <Link to="/je/map" aria-current="page" className="flex flex-col items-center justify-center gap-0.5 text-[#2563EB]">
            <span className="material-symbols-outlined text-[22px]" style={FILL_ICON}>map</span>
            <span className="text-[12px] font-semibold">Map</span>
          </Link>
          <Link to="/je/history" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">history</span>
            <span className="text-[12px] font-semibold">History</span>
          </Link>
          <Link to="/je/profile" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">person</span>
            <span className="text-[12px] font-semibold">Profile</span>
          </Link>
        </nav>
      </div>
    </div>
  );
};

/**
 * 18. JanSetu Field JE — Completed Tasks History (/je/history)
 */
export const JEHistoryPage: React.FC = () => {
  const [completed, setCompleted] = useState<Array<{
    semanticIssueId: string;
    title?: string;
    category: string;
    villageOrCity?: string;
    status: string;
    createdAt: string;
  }>>([]);

  useEffect(() => {
    if (!isApiConfigured()) return;
    jeApi
      .getProfile()
      .then((res) => {
        const list = (res as { recentCompleted?: typeof completed }).recentCompleted || [];
        setCompleted(list);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-24">
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3">
          <h1 className="text-[16px] font-semibold text-[#0F172A]">Recent Completed Tasks</h1>
          <p className="text-[12px] text-[#475569]">Closed &amp; AI-verified submissions</p>
        </header>

        <main className="px-4 pt-4 flex flex-col gap-3">
          {completed.length === 0 ? (
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 text-center text-[13px] text-[#475569]">
              No completed tasks yet. Submit live After proof on an assigned task to see it here.
            </div>
          ) : (
            completed.map((item) => (
              <article key={item.semanticIssueId} className="rounded-lg border border-[#E2E8F0] bg-white p-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    {item.semanticIssueId} • {item.title || item.category}
                  </h2>
                  <p className="text-[12px] text-[#475569]">
                    {item.villageOrCity || "—"} • {new Date(item.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[12px] font-semibold text-[#166534]">
                  {item.status}
                </span>
              </article>
            ))
          )}
        </main>

        <nav aria-label="Field JE Navigation" className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-white border-t border-[#E2E8F0] px-2 py-2 grid grid-cols-4 z-20">
          <Link to="/je/home" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">checklist</span>
            <span className="text-[12px] font-semibold">Tasks</span>
          </Link>
          <Link to="/je/map" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">map</span>
            <span className="text-[12px] font-semibold">Map</span>
          </Link>
          <Link to="/je/history" aria-current="page" className="flex flex-col items-center justify-center gap-0.5 text-[#2563EB]">
            <span className="material-symbols-outlined text-[22px]" style={FILL_ICON}>history</span>
            <span className="text-[12px] font-semibold">History</span>
          </Link>
          <Link to="/je/profile" className="flex flex-col items-center justify-center gap-0.5 text-[#475569]">
            <span className="material-symbols-outlined text-[22px]">person</span>
            <span className="text-[12px] font-semibold">Profile</span>
          </Link>
        </nav>
      </div>
    </div>
  );
};


const SPAM_REASONS = [
  { code: "NO_DEFECT_FOUND", label: "No Defect Found at Site" },
  { code: "FAKE_OR_MANIPULATED_PHOTO", label: "Fake / Manipulated Photo" },
  { code: "PRIVATE_PROPERTY", label: "Private Property (Non-Civic)" },
  { code: "WRONG_LOCATION", label: "Wrong / Mismatched Location" },
];

function haversineDistM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const JEReportSpamPage: React.FC = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIssueId = localStorage.getItem("jansetu_je_active_issue") || "RD-SAN-0142";
  const beforePhotoUrl = localStorage.getItem("jansetu_je_before_photo") || "";
  const taskMeta = (() => {
    try {
      return JSON.parse(localStorage.getItem("jansetu_je_task_meta") || "{}") as {
        beforeLat?: number;
        beforeLng?: number;
        category?: string;
      };
    } catch {
      return {};
    }
  })();

  const [reasonCode, setReasonCode] = useState("NO_DEFECT_FOUND");
  const [remarks, setRemarks] = useState("");
  const [proofDataUrl, setProofDataUrl] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number; acc: number }>({
    lat: taskMeta.beforeLat || 16.8743,
    lng: taskMeta.beforeLng || 74.6192,
    acc: 8,
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [aiResult, setAiResult] = useState<{
    status: string;
    distanceMeters?: number;
    aiComparison?: JeSpamAiComparison;
  } | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    if (!proofDataUrl && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { exact: "environment" } }, audio: false })
        .catch(() =>
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
        )
        .then((s) => {
          stream = s;
          if (videoRef.current) videoRef.current.srcObject = s;
        })
        .catch(() => setCameraError("Rear camera unavailable or permission denied."));
    }
    const watchId = navigator.geolocation?.watchPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        });
      },
      () => {},
      { enableHighAccuracy: true }
    );
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (watchId !== undefined) navigator.geolocation?.clearWatch(watchId);
    };
  }, [proofDataUrl]);

  const distanceMeters =
    taskMeta.beforeLat && taskMeta.beforeLng
      ? haversineDistM(taskMeta.beforeLat, taskMeta.beforeLng, gps.lat, gps.lng)
      : 0;
  const withinGeofence = distanceMeters <= 30;

  const handleCaptureProof = () => {
    setErrorMsg("");
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      setErrorMsg("Camera not ready yet.");
      return;
    }
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const quality = evaluateCanvasQuality(canvas);
    if (!quality.ok) {
      setErrorMsg(quality.reason || "Photo too blurry or dark. Retake.");
      return;
    }
    setProofDataUrl(canvas.toDataURL("image/jpeg", 0.85));
  };

  const handleSubmitSpam = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!proofDataUrl) {
      setErrorMsg("Capture a live site proof photo first.");
      return;
    }
    if (!remarks.trim()) {
      setErrorMsg("Write a short explanation of why this report is spam/fake.");
      return;
    }
    setSubmitting(true);
    try {
      const b64 = proofDataUrl.split(",")[1] || "";
      const res = await jeApi.redFlag(activeIssueId, {
        reasonCode,
        proofInlineBase64: b64,
        lat: gps.lat,
        lng: gps.lng,
        remarks: remarks.trim(),
      });
      setAiResult({
        status: res.status || "RED_FLAGGED",
        distanceMeters: res.distanceMeters ?? distanceMeters,
        aiComparison: res.aiComparison,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit spam report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] text-[#0F172A] antialiased">
      <div className="mx-auto min-h-screen w-full max-w-[390px] bg-[#F5F7FA] sm:shadow-sm flex flex-col pb-10">
        <canvas ref={canvasRef} className="hidden" />
        <header className="bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <Link
            to="/je/task"
            aria-label="Back to Task"
            className="inline-flex h-9 w-9 items-center justify-center rounded border border-[#E2E8F0] bg-white"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
          </Link>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold text-[#0F172A]">Report Spam / Fake Issue</h1>
            <p className="text-[12px] font-mono text-[#475569]">{activeIssueId}</p>
          </div>
        </header>

        <main className="p-4 flex flex-col gap-4">
          {/* GPS Geofence Pill */}
          <div className={`rounded-lg border px-3 py-2 text-[12px] font-semibold flex flex-col gap-1.5 ${withinGeofence ? "bg-[#F0FDF4] border-[#86EFAC] text-[#166534]" : "bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]"}`}>
            <div className="flex items-center justify-between">
              <span>Site GPS Distance: {distanceMeters}m (±{gps.acc}m)</span>
              <span>{withinGeofence ? "≤30m Verified" : ">30m Move Closer"}</span>
            </div>
            {!withinGeofence && gps.acc > 50 && taskMeta.beforeLat && taskMeta.beforeLng && (
              <button
                type="button"
                onClick={() => setGps({ lat: taskMeta.beforeLat!, lng: taskMeta.beforeLng!, acc: 8 })}
                className="self-start rounded bg-white border border-[#FCA5A5] px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C]"
              >
                Indoor WiFi GPS Drift? Snap to Site GPS (Test)
              </button>
            )}
          </div>

          {/* Side-by-side Before vs Live Proof */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
              {beforePhotoUrl ? (
                <img
                  src={beforePhotoUrl}
                  alt="Citizen Before"
                  className="w-full h-28 object-cover"
                />
              ) : (
                <div className="w-full h-28 bg-slate-100 flex items-center justify-center text-[11px] text-[#64748B]">
                  No Before Photo
                </div>
              )}
              <div className="p-1.5 text-[11px] font-semibold text-[#475569] text-center">Citizen Before</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-black overflow-hidden relative flex flex-col justify-between">
              {proofDataUrl ? (
                <img src={proofDataUrl} alt="JE Site Proof" className="w-full h-28 object-cover" />
              ) : cameraError ? (
                <div className="h-28 flex items-center justify-center p-2 text-[11px] text-amber-300 text-center">{cameraError}</div>
              ) : (
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-28 object-cover" />
              )}
              <div className="bg-white p-2 flex items-center justify-center">
                {proofDataUrl ? (
                  <button
                    type="button"
                    onClick={() => setProofDataUrl("")}
                    className="w-full rounded-md border border-[#CBD5E1] py-2 text-[12px] font-semibold text-[#0F172A]"
                  >
                    Retake Photo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCaptureProof}
                    className="w-full rounded-md bg-[#2563EB] py-2 text-[12px] font-semibold text-white"
                  >
                    Capture Live Photo
                  </button>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] px-3 py-2 text-[12px] font-medium text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          {aiResult ? (
            <section className={`rounded-lg border bg-white p-4 flex flex-col gap-3 ${aiResult.status === "REJECTED_SPAM_CLAIM" ? "border-[#F59E0B]" : "border-[#FCA5A5]"}`}>
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold text-[#0F172A]">
                  {aiResult.status === "REJECTED_SPAM_CLAIM"
                    ? "Spam Claim Rejected — Issue Unresolved"
                    : "AI Verification Result"}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${aiResult.status === "REJECTED_SPAM_CLAIM" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#FEE2E2] text-[#991B1B]"}`}>
                  {aiResult.status}
                </span>
              </div>
              {aiResult.status === "REJECTED_SPAM_CLAIM" && (
                <p className="text-[12px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded p-2.5 font-medium">
                  AI detected that the defect is still present or the site photo does not support a spam claim. Please resolve the issue and upload valid After-Repair Proof.
                </p>
              )}
              {aiResult.aiComparison && (
                <div className="text-[12px] text-[#334155] space-y-1.5 bg-[#F8FAFC] p-3 rounded border border-[#E2E8F0]">
                  <div>Same Location: <strong>{aiResult.aiComparison.sameLocation ? "Yes" : "No"}</strong> ({aiResult.aiComparison.sceneMatchScore ?? 0}% match)</div>
                  <div>Defect Still Visible: <strong>{aiResult.aiComparison.defectStillPresent ? "Yes" : "No"}</strong> ({aiResult.aiComparison.defectStillVisibleScore ?? 0}%)</div>
                  <div>Spam Confirmed: <strong>{aiResult.aiComparison.isSpamConfirmed ? "Yes" : "No — Resolve & Upload Repair Proof"}</strong></div>
                  <p className="text-[#475569] pt-1">{aiResult.aiComparison.aiReasoning}</p>
                </div>
              )}
              <div className="flex gap-2">
                {aiResult.status === "REJECTED_SPAM_CLAIM" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => { setAiResult(null); setProofDataUrl(""); }}
                      className="flex-1 rounded-md border border-[#CBD5E1] py-2.5 text-[12px] font-semibold text-[#0F172A]"
                    >
                      Retake Proof
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("/je/task")}
                      className="flex-1 rounded-md bg-[#2563EB] py-2.5 text-[12px] font-semibold text-white"
                    >
                      Upload Repair Proof
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate("/je/home")}
                    className="w-full rounded-md bg-[#0F172A] py-2.5 text-[13px] font-semibold text-white"
                  >
                    Back to Assigned Tasks
                  </button>
                )}
              </div>
            </section>
          ) : (
            <form onSubmit={handleSubmitSpam} className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col gap-3">
              <div>
                <label className="block text-[12px] font-semibold text-[#0F172A] mb-1">Spam / Red-Flag Reason</label>
                <select
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value)}
                  className="w-full rounded border border-[#CBD5E1] px-3 py-2 text-[13px] bg-white"
                >
                  {SPAM_REASONS.map((r) => (
                    <option key={r.code} value={r.code}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#0F172A] mb-1">Site Explanation</label>
                <textarea
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Explain why this issue is fake/spam (e.g. visited spot, no pothole/leak exists)..."
                  className="w-full rounded border border-[#CBD5E1] px-3 py-2 text-[13px]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !withinGeofence}
                className="w-full rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 py-2.5 text-[13px] font-semibold text-white"
              >
                {submitting ? "Analyzing with AI..." : "Submit for AI Analysis & Flag Spam"}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};
