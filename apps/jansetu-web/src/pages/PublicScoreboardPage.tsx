import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet.heat";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { extractApiError } from "../config/apiClient";
import { fetchPublicScoreboard } from "../services/publicApi";
import type { AuthUser, Locale, ScoreboardData } from "../types/api";
import { StitchHeader } from "../components/common/BrandHeader";

interface PublicScoreboardPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  user: AuthUser | null;
  onOpenAuth: (reason?: string, tab?: "CITIZEN" | "OFFICER") => void;
  onApiError: (msg: string, code?: string, corrId?: string) => void;
}

const REP_PAGE_SIZE = 20;

const ScoreboardHeatmapLayer: React.FC<{
  points: ScoreboardData["heatmapPoints"];
  center: [number, number];
}> = ({ points, center }) => {
  const map = useMap();

  useEffect(() => {
    map.setView(center, 12);
  }, [center, map]);

  useEffect(() => {
    if (!points.length) return;
    const heatCoords = points.map(
      (p) => [p.lat, p.lng, p.intensity] as [number, number, number]
    );
    const layer = (
      L as unknown as {
        heatLayer: (
          pts: Array<[number, number, number]>,
          opts: Record<string, unknown>
        ) => L.Layer;
      }
    ).heatLayer(heatCoords, {
      radius: 30,
      blur: 22,
      maxZoom: 15,
      gradient: { 0.3: "#0369a1", 0.65: "#f59e0b", 1.0: "#dc2626" },
    });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, points]);

  return null;
};

export const PublicScoreboardPage: React.FC<PublicScoreboardPageProps> = ({
  locale,
  onLocaleChange,
  user,
  onOpenAuth,
  onApiError,
}) => {
  const navigate = useNavigate();

  const [districtCode, setDistrictCode] = useState<"MUM" | "SAT">("MUM");
  const [data, setData] = useState<ScoreboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<
    "slaCompliancePercent" | "citizenApprovalPercent"
  >("slaCompliancePercent");
  const [repQuery, setRepQuery] = useState("");
  const [repPage, setRepPage] = useState(1);
  const [activeCluster, setActiveCluster] = useState<{
    title: string;
    desc: string;
  }>({
    title: "Loading live clusters...",
    desc: "Fetching hotspot telemetry",
  });
  const [isTracked, setIsTracked] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicScoreboard(districtCode)
      .then((res) => {
        if (!active) return;
        setData(res);
        setRepPage(1);
        const topPoint = res.heatmapPoints[0];
        setActiveCluster(
          topPoint
            ? {
                title: topPoint.label,
                desc: `${res.heatmapPoints.length} active hotspots · ${res.districtName}`,
              }
            : {
                title: res.districtName,
                desc: "No active hotspot clusters in this district",
              }
        );
      })
      .catch((err) => {
        const parsed = extractApiError(err);
        onApiError(parsed.message, parsed.code, parsed.correlationId);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [districtCode, onApiError]);

  const sortedTable = useMemo(() => {
    if (!data) return [];
    return [...data.departmentTable].sort((a, b) => b[sortBy] - a[sortBy]);
  }, [data, sortBy]);

  const filteredReps = useMemo(() => {
    if (!data) return [];
    if (!repQuery.trim()) return data.representatives;
    const q = repQuery.toLowerCase();
    return data.representatives.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.constituency.toLowerCase().includes(q)
    );
  }, [data, repQuery]);

  useEffect(() => {
    setRepPage(1);
  }, [repQuery]);

  const repTotalPages = Math.max(1, Math.ceil(filteredReps.length / REP_PAGE_SIZE));
  const pagedReps = filteredReps.slice(
    (repPage - 1) * REP_PAGE_SIZE,
    repPage * REP_PAGE_SIZE
  );

  const mapCenter: [number, number] =
    districtCode === "SAT" ? [17.9912, 74.4321] : [19.115, 72.855];

  return (
    <div className="bg-canvas text-ink min-h-[100dvh] flex flex-col">
      <StitchHeader
        variant="stack"
        title="Public Dashboard"
        locale={locale}
        onLocaleChange={onLocaleChange}
        user={user}
        onBack={() => navigate("/")}
        onOpenAuth={() => onOpenAuth()}
      />

      <main className="w-full max-w-5xl mx-auto px-4 pt-20 pb-24 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div>
            <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              Civic Intelligence
            </span>
            <h2 className="font-heading text-xl sm:text-2xl font-semibold text-ink leading-tight">
              Public Accountability
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card border border-line text-ink-secondary text-[11px] font-semibold">
            <span className="w-2 h-2 rounded-full bg-tertiary" aria-hidden="true" />
            15s Live Edge Cache
          </span>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => setDistrictCode((d) => (d === "MUM" ? "SAT" : "MUM"))}
            className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-civic hover:bg-civic-hover text-white text-xs font-semibold mobile-pressable"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              location_city
            </span>
            <span>
              {data?.districtName ||
                (districtCode === "MUM" ? "Mumbai (BMC)" : "Satara Rural (ZP)")}
            </span>
            <span className="material-symbols-outlined text-[16px] opacity-85" aria-hidden="true">
              swap_horiz
            </span>
          </button>

          <span className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-card border border-line text-ink text-xs font-medium tabular-nums">
            <span className="material-symbols-outlined text-[15px] text-civic" aria-hidden="true">
              my_location
            </span>
            <span>
              {data
                ? `${data.kpis.activeUnresolved} Active · ${data.heatmapPoints.length} Hotspots`
                : "Loading telemetry..."}
            </span>
          </span>

          <span className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-card border border-line text-ink-muted text-xs font-medium">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              calendar_today
            </span>
            <span>Last 30 Days</span>
          </span>
        </div>

        {loading || !data ? (
          <div className="bg-card rounded-2xl border border-line grid grid-cols-2 lg:grid-cols-4 divide-x divide-line animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-4 space-y-2">
                <div className="h-3 w-24 rounded bg-subtle" />
                <div className="h-7 w-16 rounded bg-subtle" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Hairline 4-KPI Strip */}
            <section
              aria-label="District KPIs"
              className="bg-card rounded-2xl border border-line shadow-card grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden"
            >
              {[
                {
                  label: "Active Unresolved",
                  value: data.kpis.activeUnresolved,
                  color: "text-ink",
                },
                {
                  label: "Tier-4 Escalated",
                  value: data.kpis.activeTier4Escalations,
                  color: "text-error",
                },
                {
                  label: "AI SLA Compliance",
                  value: `${data.kpis.aiSlaCompliancePercent}%`,
                  color: "text-tertiary",
                  isZero: data.kpis.aiSlaCompliancePercent === 0,
                },
                {
                  label: "Citizen Closed (>50% Vote)",
                  value: data.kpis.citizenVerifiedClosed,
                  color: "text-civic",
                },
              ].map((kpi) => {
                const dim = kpi.isZero || kpi.value === 0;
                return (
                  <div key={kpi.label} className="p-4 min-w-0">
                    <div className="text-xs font-medium text-ink-muted truncate">{kpi.label}</div>
                    <div
                      className={`mt-1 font-heading text-2xl font-semibold tabular-nums tracking-tight ${
                        dim ? "text-ink-dim" : kpi.color
                      }`}
                    >
                      {kpi.value}
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Hotspot Heatmap + Department SLA League Table */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-card rounded-2xl border border-line p-4 shadow-card flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-base font-semibold text-ink">
                      Civic Hotspot Heatmap
                    </h3>
                    <p className="text-xs text-ink-muted">
                      CLOSED &amp; DISCARDED issues excluded
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-subtle border border-line text-ink-secondary text-[11px] font-semibold">
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      layers
                    </span>
                    Live
                  </span>
                </div>

                <div className="relative w-full h-56 rounded-xl overflow-hidden border border-line">
                  <MapContainer
                    center={mapCenter}
                    zoom={12}
                    zoomControl={false}
                    className="w-full h-full"
                  >
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    <ScoreboardHeatmapLayer
                      points={data.heatmapPoints}
                      center={mapCenter}
                    />
                  </MapContainer>

                  {data.heatmapPoints.slice(0, 2).map((pt, idx) => (
                    <button
                      key={`${pt.label}-${idx}`}
                      type="button"
                      onClick={() =>
                        setActiveCluster({
                          title: pt.label,
                          desc: `Severity intensity ${Math.round(pt.intensity * 100)}% · ${data.districtName}`,
                        })
                      }
                      className={`absolute ${
                        idx === 0
                          ? "top-1/3 left-1/4 w-10 h-10 bg-error/25"
                          : "top-1/2 left-2/3 w-9 h-9 bg-civic/25"
                      } -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center rounded-full`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full ${
                          idx === 0 ? "bg-error text-white" : "bg-civic text-white"
                        } text-[11px] font-semibold flex items-center justify-center shadow-card`}
                      >
                        #{idx + 1}
                      </span>
                    </button>
                  ))}

                  <div className="absolute bottom-2.5 left-2.5 right-2.5 z-20 bg-white/92 backdrop-blur-md border border-line rounded-xl px-3 py-2 shadow-float flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="material-symbols-outlined text-error text-[18px] shrink-0"
                        style={{ fontVariationSettings: "'FILL' 1" }}
                        aria-hidden="true"
                      >
                        local_fire_department
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-semibold text-ink truncate">
                          {activeCluster.title}
                        </span>
                        <span className="text-[11px] text-ink-muted truncate">
                          {activeCluster.desc}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-card rounded-2xl border border-line p-4 shadow-card flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-heading text-base font-semibold text-ink">
                    Department SLA League Table
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSortBy((s) =>
                        s === "slaCompliancePercent"
                          ? "citizenApprovalPercent"
                          : "slaCompliancePercent"
                      )
                    }
                    className="min-h-[32px] text-[11px] font-semibold text-civic bg-civic-soft border border-civic-border px-2.5 rounded-full mobile-pressable"
                  >
                    Sort:{" "}
                    {sortBy === "slaCompliancePercent"
                      ? "AI SLA %"
                      : "Citizen Vote %"}
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  {sortedTable.map((row) => (
                    <div key={row.departmentCode} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-ink truncate">
                          {row.departmentName}
                        </span>
                        <span className="font-mono font-semibold text-ink tabular-nums shrink-0">
                          {row.slaCompliancePercent}% SLA{" "}
                          <span className="text-civic font-normal">
                            ({row.citizenApprovalPercent}% Vote)
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full bg-civic transition-[width] duration-300"
                          style={{ width: `${row.slaCompliancePercent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums">
                        <span className={row.activeCount === 0 ? "text-ink-dim" : undefined}>
                          {row.activeCount} active
                        </span>
                        <span>Avg fix: {row.avgResolutionHours}h</span>
                        {row.overdueOrTweetedCount > 0 && (
                          <span className="text-error font-semibold">
                            {row.overdueOrTweetedCount} Auto-Tweeted
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Recharts SLA Comparison */}
            <div className="bg-card rounded-2xl border border-line p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-heading text-base font-semibold text-ink">
                  AI SLA vs Citizen Approval Rate (%)
                </h3>
                <span className="text-xs text-ink-muted">{data.districtName}</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.departmentTable}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="departmentCode" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip />
                    <Bar
                      dataKey="slaCompliancePercent"
                      name="AI SLA %"
                      fill="#0369A1"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="citizenApprovalPercent"
                      name="Citizen Vote %"
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Recurring Problems + Representative Scorecard + Tier-4 Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-4">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-base font-semibold text-ink">
                      Recurring Civic Problems
                    </h3>
                    <span className="text-[11px] font-semibold text-on-error-container bg-error-container border border-error/25 px-2.5 py-0.5 rounded-full">
                      High Priority
                    </span>
                  </div>

                  {data.recentEscalations[0] ? (
                    <div className="bg-card rounded-2xl border border-line p-4 shadow-card flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-error-container text-error flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                              warning
                            </span>
                          </div>
                          <div className="min-w-0">
                            <div className="font-heading text-sm font-semibold text-ink truncate">
                              {data.recentEscalations[0].location}
                            </div>
                            <div className="text-xs text-ink-muted tabular-nums">
                              {data.recentEscalations[0].departmentName} · Pending{" "}
                              {data.recentEscalations[0].hoursPending}h (AI SLA{" "}
                              {data.recentEscalations[0].aiHours}h)
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsTracked((v) => !v)}
                          className={`shrink-0 inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors mobile-pressable ${
                            isTracked
                              ? "bg-civic text-white"
                              : "bg-subtle border border-line text-ink"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            {isTracked ? "check" : "notifications_active"}
                          </span>
                          <span>{isTracked ? "Tracking" : "Track"}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between bg-canvas border border-line rounded-xl px-3 py-2 gap-2">
                        <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
                          <span className="material-symbols-outlined text-[16px] text-civic shrink-0" aria-hidden="true">
                            trending_up
                          </span>
                          <span className="truncate">
                            Tagged:{" "}
                            {data.recentEscalations[0].handlesTagged.join(", ") ||
                              "@JanSetuOfficial"}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-civic shrink-0 tabular-nums">
                          {data.recentEscalations[0].semanticIssueId}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-card rounded-2xl border border-line p-4 shadow-card text-xs text-ink-muted">
                      No active Tier-4 / recurring SLA escalations in {data.districtName}.
                    </div>
                  )}
                </div>

                {/* Elected Representative Scorecard */}
                <div className="bg-card rounded-2xl border border-line p-4 shadow-card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-base font-semibold text-ink">
                      Elected Representative Scorecard
                    </h3>
                    <input
                      type="text"
                      value={repQuery}
                      onChange={(e) => setRepQuery(e.target.value)}
                      placeholder="Search MLA / Ward / GP..."
                      className="h-9 px-3 rounded-lg bg-canvas border border-line text-xs text-ink placeholder:text-ink-dim focus:bg-card focus:border-civic focus:outline-none"
                    />
                  </div>
                  <div className="space-y-2">
                    {pagedReps.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">
                            {rep.name}
                          </div>
                          <div className="text-[11px] text-ink-muted truncate">
                            {rep.constituency} ·{" "}
                            <span className="font-mono text-civic">{rep.handle}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-semibold text-civic tabular-nums">
                            {rep.resolutionRatePercent}% Resolved
                          </div>
                          <div
                            className={`text-[10px] font-mono tabular-nums ${
                              rep.tier4AlertCount === 0 ? "text-ink-dim" : "text-ink-muted"
                            }`}
                          >
                            {rep.tier4AlertCount} X Alerts
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {repTotalPages > 1 && (
                    <div className="flex items-center justify-between pt-1 text-xs text-ink-muted">
                      <span className="tabular-nums">
                        Page {repPage} of {repTotalPages}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={repPage <= 1}
                          onClick={() => setRepPage((p) => Math.max(1, p - 1))}
                          className="min-h-[32px] px-2.5 rounded-lg bg-canvas border border-line text-ink font-medium disabled:opacity-40"
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          disabled={repPage >= repTotalPages}
                          onClick={() =>
                            setRepPage((p) => Math.min(repTotalPages, p + 1))
                          }
                          className="min-h-[32px] px-2.5 rounded-lg bg-canvas border border-line text-ink font-medium disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Tier-4 Social Escalation Feed */}
              <div className="bg-card rounded-2xl border border-line p-4 shadow-card space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-base font-semibold text-ink">
                    Recent Tier-4 Auto-Escalation Feed
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-ink text-white text-[10px] font-semibold">
                    Twitter / X
                  </span>
                </div>

                <div className="space-y-3">
                  {data.recentEscalations.length === 0 ? (
                    <p className="text-xs text-ink-muted py-4 text-center">
                      No recent public escalations in this district.
                    </p>
                  ) : (
                    data.recentEscalations.map((post) => (
                      <div
                        key={post.semanticIssueId}
                        className="p-3.5 rounded-xl bg-canvas border border-line space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-ink tabular-nums">
                            {post.semanticIssueId}
                          </span>
                          <a
                            href={post.tweetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-civic font-semibold hover:underline"
                          >
                            View Post ↗
                          </a>
                        </div>
                        <p className="text-xs text-ink-secondary leading-relaxed">
                          {post.text}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {post.handlesTagged.map((h) => (
                            <span
                              key={h}
                              className="px-2 py-0.5 rounded bg-card border border-line text-civic font-mono text-[10px] font-medium"
                            >
                              {h}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
