import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import { ActionPill, PageHeader } from "../../components/ui/Primitives";

export const OfficeAddOfficerPage: React.FC = () => {
  const navigate = useNavigate();

  const [officeMeta, setOfficeMeta] = useState({
    departmentName: "Loading...",
    officeName: "Loading...",
    state: "—",
    district: "—",
    areaType: "—",
    officeHeadName: "—",
  });
  const [availableAreas, setAvailableAreas] = useState<string[]>([]);

  const [fullName, setFullName] = useState("");
  const [designation, setDesignation] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [officialEmail, setOfficialEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!isApiConfigured()) return;
    officeApi
      .getDashboard()
      .then((res) => {
        setOfficeMeta({
          departmentName: `${res.office.departmentName} (${res.office.deptCode})`,
          officeName: `${res.office.officeName} (${res.office.officeId})`,
          state: res.office.state,
          district: res.office.district,
          areaType: res.office.areaType,
          officeHeadName: res.office.officeHeadName,
        });
        const areas = (res.office as { villagesOrCitiesCovered?: string[] }).villagesOrCitiesCovered;
        if (Array.isArray(areas) && areas.length > 0) {
          setAvailableAreas(areas);
        }
      })
      .catch(() => {
        setErrorMsg("Unable to load office metadata.");
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!fullName.trim() || !employeeId.trim() || !officialEmail.trim()) {
      setErrorMsg("Full name, Employee ID, and official email are required.");
      return;
    }
    if (!isApiConfigured()) {
      navigate("/office/officers");
      return;
    }
    setSubmitting(true);
    try {
      await officeApi.createOfficer({
        fullName: fullName.trim(),
        designation: designation.trim() || "Junior Engineer",
        employeeId: employeeId.trim(),
        role: "FIELD_JE",
        officialEmail: officialEmail.trim(),
        mobileNumber: mobileNumber.trim(),
        assignedScope: availableAreas,
        trackingEnabled: true,
      });
      navigate("/office/officers");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create Field JE.");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full h-10 rounded-lg border border-line bg-card px-3 text-sm text-ink placeholder:text-ink-dim focus:border-civic focus:outline-none focus:ring-2 focus:ring-civic-soft transition-colors";

  return (
    <OfficeStitchLayout
      activeNav="officers"
      breadcrumbParent="Field Officers"
      breadcrumbParentTo="/office/officers"
      breadcrumbCurrent="Add New Field JE"
    >
      <main className="p-4 sm:p-6 max-w-[880px] w-full mx-auto space-y-5">
        <PageHeader
          title="Add Field JE / Sub-Officer"
          subtitle="Register a Junior Engineer under your office jurisdiction and send an OTP onboarding invite."
        />

        <form onSubmit={handleSubmit} className="civic-card p-5 sm:p-6 space-y-6">
          {/* 1. Auto-Fetched Department & Office Data */}
          <section className="rounded-lg border border-line bg-canvas p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-ink">
                Auto-Fetched Department &amp; Office Context
              </h2>
              <ActionPill tone="neutral" dot={false}>
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  lock
                </span>
                Read-only
              </ActionPill>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <div>
                <p className="text-xs text-ink-muted">Department</p>
                <p className="font-medium text-ink mt-0.5 break-words">{officeMeta.departmentName}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-ink-muted">Office Name</p>
                <p className="font-medium text-ink mt-0.5 break-words">{officeMeta.officeName}</p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">State</p>
                <p className={`mt-0.5 ${officeMeta.state === "—" ? "text-ink-dim" : "font-medium text-ink"}`}>
                  {officeMeta.state}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">District</p>
                <p className={`mt-0.5 ${officeMeta.district === "—" ? "text-ink-dim" : "font-medium text-ink"}`}>
                  {officeMeta.district}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Area Type</p>
                <p className={`mt-0.5 ${officeMeta.areaType === "—" ? "text-ink-dim" : "font-medium text-ink"}`}>
                  {officeMeta.areaType}
                </p>
              </div>
              <div className="sm:col-span-3 pt-2 border-t border-line">
                <p className="text-xs text-ink-muted">Office Head</p>
                <p className={`mt-0.5 ${officeMeta.officeHeadName === "—" ? "text-ink-dim" : "font-medium text-ink"}`}>
                  {officeMeta.officeHeadName}
                </p>
              </div>
            </div>
          </section>

          {/* 2. Field JE Details */}
          <section className="space-y-4">
            <h2 className="font-display text-base font-semibold text-ink">Field JE Details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="je-name" className="block text-xs font-medium text-ink-secondary">
                  Full Name <span className="text-danger">*</span>
                </label>
                <input
                  id="je-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rajesh Kulkarni"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="je-designation"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Designation
                </label>
                <input
                  id="je-designation"
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Junior Engineer"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="je-empid" className="block text-xs font-medium text-ink-secondary">
                  Employee ID <span className="text-danger">*</span>
                </label>
                <input
                  id="je-empid"
                  type="text"
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="JE-MH-2041"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="je-role" className="block text-xs font-medium text-ink-secondary">
                  Role
                </label>
                <select id="je-role" defaultValue="FIELD_JE" className={inputClass}>
                  <option value="FIELD_JE">FIELD_JE</option>
                  <option value="SUB_ENGINEER">SUB_ENGINEER</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="je-email" className="block text-xs font-medium text-ink-secondary">
                  Official Email <span className="text-danger">*</span>
                </label>
                <input
                  id="je-email"
                  type="email"
                  required
                  value={officialEmail}
                  onChange={(e) => setOfficialEmail(e.target.value)}
                  placeholder="je.ward@gov.in"
                  className={inputClass}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="je-mobile" className="block text-xs font-medium text-ink-secondary">
                  Mobile Number (OTP)
                </label>
                <input
                  id="je-mobile"
                  type="tel"
                  inputMode="tel"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            </div>
          </section>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger-dark flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* 3. Footer Actions */}
          <div className="border-t border-line pt-4 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/office/officers")}
              className="civic-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="civic-btn-primary disabled:opacity-60"
            >
              {submitting ? "Creating..." : "Create Field JE & Send OTP Invite"}
            </button>
          </div>
        </form>
      </main>
    </OfficeStitchLayout>
  );
};
