import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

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

  const handleSubmit = async () => {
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

  return (
    <OfficeStitchLayout
      activeNav="officers"
      breadcrumbParent="Field Officers"
      breadcrumbParentTo="/office/officers"
      breadcrumbCurrent="Add New Field JE"
    >
      {/* Centered Form Card */}
      <main className="p-gutter-xl flex justify-center">
        <div className="w-full max-w-[840px] rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-xl">
          <div className="border-b border-outline-variant pb-gutter-md">
            <h1 className="font-headline text-headline-md text-on-surface">
              Add Field JE / Sub-Officer
            </h1>
            <p className="font-body text-body-sm text-on-surface-variant">
              Register a Junior Engineer under your office jurisdiction and send an OTP onboarding
              invite.
            </p>
          </div>

          {/* 1. Auto-Fetched Department & Office Data */}
          <section className="rounded-lg border border-outline-variant bg-primary-container/25 p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-title text-title-md text-on-surface">
                Auto-Fetched Department &amp; Office Data
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-lowest border border-outline-variant px-2.5 py-0.5 font-label text-label-sm text-on-surface-variant">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  lock
                </span>
                <span>Read-only</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <div>
                <p className="font-label text-label-sm text-on-surface-variant">Department</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.departmentName}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="font-label text-label-sm text-on-surface-variant">Office Name</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.officeName}</p>
              </div>
              <div>
                <p className="font-label text-label-sm text-on-surface-variant">State</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.state}</p>
              </div>
              <div>
                <p className="font-label text-label-sm text-on-surface-variant">District</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.district}</p>
              </div>
              <div>
                <p className="font-label text-label-sm text-on-surface-variant">Area Type</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.areaType}</p>
              </div>
              <div className="sm:col-span-3">
                <p className="font-label text-label-sm text-on-surface-variant">Office Head</p>
                <p className="font-body text-body-md text-on-surface">{officeMeta.officeHeadName}</p>
              </div>
            </div>
          </section>

          {/* 2. Field JE Details */}
          <section className="flex flex-col gap-gutter-lg">
            <h2 className="font-title text-title-lg text-on-surface">Field JE Details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="je-name" className="font-label text-label-md text-on-surface">
                  Full Name
                </label>
                <input
                  id="je-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="je-designation"
                  className="font-label text-label-md text-on-surface"
                >
                  Designation
                </label>
                <input
                  id="je-designation"
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="je-empid" className="font-label text-label-md text-on-surface">
                  Employee ID
                </label>
                <input
                  id="je-empid"
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-mono text-mono-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="je-role" className="font-label text-label-md text-on-surface">
                  Role
                </label>
                <select
                  id="je-role"
                  defaultValue="FIELD_JE"
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option>FIELD_JE</option>
                  <option>SUB_ENGINEER</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="je-email" className="font-label text-label-md text-on-surface">
                  Official Email
                </label>
                <input
                  id="je-email"
                  type="email"
                  value={officialEmail}
                  onChange={(e) => setOfficialEmail(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="je-mobile" className="font-label text-label-md text-on-surface">
                  Mobile Number (OTP)
                </label>
                <input
                  id="je-mobile"
                  type="tel"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
            </div>
          </section>

          {errorMsg && (
            <p className="rounded border border-error bg-error-container/40 px-3 py-2 font-body text-body-sm text-on-error-container">
              {errorMsg}
            </p>
          )}

          {/* 3. Footer Actions */}
          <div className="border-t border-outline-variant pt-gutter-lg flex flex-wrap items-center justify-end gap-gutter-md">
            <button
              type="button"
              onClick={() => navigate("/office/officers")}
              className="rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-low"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="rounded bg-primary px-5 py-2 font-label text-label-lg text-on-primary hover:opacity-95 disabled:opacity-60"
            >
              {submitting ? "Creating..." : "Create Field JE & Send OTP Invite"}
            </button>
          </div>
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
