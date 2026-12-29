import React, { useEffect, useState } from "react";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

interface OfficeSettingsInfo {
  officeId: string;
  officeName: string;
  deptCode: string;
  departmentName: string;
  state: string;
  district: string;
  areaType: string;
  officeHeadName: string;
  villagesOrCitiesCovered?: string[];
  issuesSolved?: string[];
}

export const OfficeSettingsPage: React.FC = () => {
  const [info, setInfo] = useState<OfficeSettingsInfo>({
    officeId: "RD_SAN_MIR",
    officeName: "Miraj Block Panchayat Samiti - Roads Cell",
    deptCode: "RD",
    departmentName: "Roads & Bridges Department",
    state: "Maharashtra (MH)",
    district: "Sangli (SAN)",
    areaType: "BOTH",
    officeHeadName: "Pravin Shinde (BDO)",
    villagesOrCitiesCovered: ["Miraj", "Budhagaon CT", "Kupwad", "Wanlesswadi", "Bedag"],
    issuesSolved: ["Potholes", "Culverts", "Road Resurfacing"],
  });

  useEffect(() => {
    if (!isApiConfigured()) return;
    officeApi
      .getDashboard()
      .then((res) => {
        if (res.office) {
          setInfo(res.office as OfficeSettingsInfo);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <OfficeStitchLayout
      activeNav="settings"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Office Settings"
    >
      <main className="p-gutter-xl flex flex-col gap-gutter-xl w-full">
        {/* Full-Width Read-Only Office Identity Card */}
        <section className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant pb-gutter-md">
            <div>
              <h1 className="font-title text-title-lg text-on-surface">
                Office Identity &amp; Territory (Managed by Dept Head)
              </h1>
              <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                Jurisdiction, villages covered, and issue categories assigned to this office.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary-container px-3 py-1 font-label text-label-sm text-on-secondary-container shrink-0">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                lock
              </span>
              Locked by Dept Head
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Office ID</p>
              <p className="font-mono text-mono-md text-on-surface mt-0.5">{info.officeId}</p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Department</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">
                {info.departmentName} ({info.deptCode})
              </p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60 lg:col-span-2">
              <p className="font-label text-label-sm text-on-surface-variant">Office Name</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">{info.officeName}</p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">State</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">{info.state}</p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">District</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">{info.district}</p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Area Type</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">{info.areaType}</p>
            </div>
            <div className="rounded-md bg-surface-container-low p-3 border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Office Head</p>
              <p className="font-body text-body-md text-on-surface mt-0.5">{info.officeHeadName}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg pt-1">
            <div className="flex flex-col gap-2">
              <p className="font-label text-label-sm text-on-surface-variant">
                Villages / Cities Covered
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(info.villagesOrCitiesCovered || []).map((v) => (
                  <span
                    key={v}
                    className="rounded-full bg-primary-container px-3 py-1 font-label text-label-sm text-on-primary-container"
                  >
                    {v}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p className="font-label text-label-sm text-on-surface-variant">Issues Solved</p>
              <div className="flex flex-wrap gap-1.5">
                {(info.issuesSolved || []).map((iss) => (
                  <span
                    key={iss}
                    className="rounded-full bg-secondary-container px-3 py-1 font-label text-label-sm text-on-secondary-container"
                  >
                    {iss}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    </OfficeStitchLayout>
  );
};
