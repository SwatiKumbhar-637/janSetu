import React, { useEffect, useState } from "react";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import { ActionPill, EmptyState, PageHeader } from "../../components/ui/Primitives";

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
  const [info, setInfo] = useState<OfficeSettingsInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isApiConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    officeApi
      .getDashboard()
      .then((res) => {
        if (res.office) {
          setInfo(res.office as OfficeSettingsInfo);
        } else {
          setError("Office profile details are not available.");
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load office settings.");
      })
      .finally(() => setLoading(false));
  }, []);

  const renderFieldValue = (val?: string, mono = false) => {
    const empty = !val || val === "—";
    return (
      <p
        className={`mt-1 text-sm break-words ${mono ? "font-mono tabular-nums" : "font-medium"} ${
          empty ? "text-ink-dim" : "text-ink"
        }`}
      >
        {empty ? "—" : val}
      </p>
    );
  };

  return (
    <OfficeStitchLayout
      activeNav="settings"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Office Settings"
    >
      <main className="p-4 sm:p-6 max-w-[1200px] w-full mx-auto space-y-5">
        <PageHeader
          title="Office Settings"
          subtitle="Jurisdiction, villages covered, and issue categories assigned to this office."
          badge={
            <ActionPill tone="neutral" dot={false}>
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                lock
              </span>
              Managed by Dept Head
            </ActionPill>
          }
        />

        <section className="civic-card p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
            <div>
              <h2 className="font-display text-base font-semibold text-ink">
                Office Identity &amp; Territory
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Read-only jurisdiction record synced from Department administration.
              </p>
            </div>
            {info?.officeId && (
              <span className="font-mono text-xs text-ink-secondary bg-subtle border border-line px-2.5 py-1 rounded-md tabular-nums">
                {info.officeId}
              </span>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 animate-pulse">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-16 rounded-lg bg-subtle border border-line" />
              ))}
            </div>
          ) : error || !info ? (
            <EmptyState
              icon="error_outline"
              title="Unable to load office profile"
              description={error || "Office profile details are currently unavailable."}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">Office ID</p>
                  {renderFieldValue(info.officeId, true)}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">Department</p>
                  {renderFieldValue(
                    info.departmentName
                      ? `${info.departmentName} (${info.deptCode})`
                      : info.deptCode
                  )}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line lg:col-span-2">
                  <p className="text-xs font-medium text-ink-muted">Office Name</p>
                  {renderFieldValue(info.officeName)}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">State</p>
                  {renderFieldValue(info.state)}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">District</p>
                  {renderFieldValue(info.district)}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">Area Type</p>
                  {renderFieldValue(info.areaType)}
                </div>
                <div className="rounded-lg bg-canvas p-3.5 border border-line">
                  <p className="text-xs font-medium text-ink-muted">Office Head</p>
                  {renderFieldValue(info.officeHeadName)}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-line">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Villages / Cities Covered
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-ink-dim">
                      {(info.villagesOrCitiesCovered || []).length}
                    </span>
                  </div>
                  {(info.villagesOrCitiesCovered || []).length === 0 ? (
                    <p className="text-sm text-ink-dim">None assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(info.villagesOrCitiesCovered || []).map((v) => (
                        <span
                          key={v}
                          className="rounded-md bg-civic-soft border border-civic-border px-2.5 py-1 text-xs font-medium text-civic-deep"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Issues Solved
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-ink-dim">
                      {(info.issuesSolved || []).length}
                    </span>
                  </div>
                  {(info.issuesSolved || []).length === 0 ? (
                    <p className="text-sm text-ink-dim">None assigned.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(info.issuesSolved || []).map((iss) => (
                        <span
                          key={iss}
                          className="rounded-md bg-subtle border border-line px-2.5 py-1 text-xs font-medium text-ink-secondary"
                        >
                          {iss}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </OfficeStitchLayout>
  );
};
