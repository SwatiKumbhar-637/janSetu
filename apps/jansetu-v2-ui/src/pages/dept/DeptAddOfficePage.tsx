import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getDeptDisplayName,
  getDistrictDisplayName,
  getStoredDeptBadges,
  getStoredUser,
  isAllowedGovEmail,
  saveDeptBadges,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type {
  DeptAreaType,
  DeptAreaUnitItem,
  DeptDistrictItem,
  DeptIssueCategoryItem,
} from "../../types/v2Api";

const ALLOWED_STATES = [{ code: "MH", name: "Maharashtra" }];

function deriveAutoOfficeCodePreview(
  selectedAreas: DeptAreaUnitItem[],
  taluka: string,
  officeName: string
): string {
  const fromArea =
    selectedAreas[0]?.defaultOfficeCode ||
    selectedAreas[0]?.unitCode ||
    "";
  const cleanArea = fromArea.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
  if (cleanArea) return cleanArea.slice(0, 8);

  const cleanTaluka = taluka.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleanTaluka) return cleanTaluka.slice(0, 4);

  const slug = officeName
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["OFFICE", "DEPT", "DEPARTMENT", "SUBDIVISION", "WARD"].includes(w))
    .map((w) => w.slice(0, 3))
    .join("")
    .slice(0, 6);
  return slug || "HQ";
}

export const DeptAddOfficePage: React.FC = () => {
  const navigate = useNavigate();
  const user = useMemo(() => getStoredUser(), []);
  const activeDeptCode = (user?.deptCode || "RD").trim().toUpperCase();
  const activeDeptName = getDeptDisplayName(activeDeptCode);

  // Stepper & reference data
  const [districts, setDistricts] = useState<DeptDistrictItem[]>([]);
  const [areaUnits, setAreaUnits] = useState<DeptAreaUnitItem[]>([]);
  const [deptIssues, setDeptIssues] = useState<DeptIssueCategoryItem[]>([]);
  const [loadingAreas, setLoadingAreas] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);

  // Card 1: Department / Office Scope (blank initially — populated only after user selects State -> District)
  const [stateCode, setStateCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [areaType, setAreaType] = useState<DeptAreaType>("BOTH");
  const [taluka, setTaluka] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [villageDropdownOpen, setVillageDropdownOpen] = useState(false);
  const [villages, setVillages] = useState<string[]>([]);
  const [officeName, setOfficeName] = useState("");
  const [is24x7, setIs24x7] = useState(false);

  // Card 2: Department-Specific Issue Categories (Strictly scoped to activeDeptCode)
  const [issueDropdownOpen, setIssueDropdownOpen] = useState(false);
  const [issueFilter, setIssueFilter] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  // Card 3: Office Head Details
  const [headName, setHeadName] = useState("");
  const [designation, setDesignation] = useState("Sub-Divisional Engineer");
  const [aisId, setAisId] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Load Department-Specific Issue Categories once on mount
  useEffect(() => {
    const controller = new AbortController();
    setLoadingCategories(true);
    v2ApiClient.dept
      .getIssueCategories(activeDeptCode, controller.signal)
      .then((items) => {
        setDeptIssues(items);
        setSelectedCategories([]);
      })
      .catch(() => {
        setDeptIssues([]);
      })
      .finally(() => setLoadingCategories(false));

    return () => controller.abort();
  }, [activeDeptCode]);

  // Load Districts only after State is explicitly chosen (keep District blank initially)
  useEffect(() => {
    setDistrictCode("");
    setAreaUnits([]);
    setTaluka("");
    setVillages([]);
    setVillageDropdownOpen(false);
    if (!stateCode) {
      setDistricts([]);
      return;
    }
    const controller = new AbortController();
    v2ApiClient.dept
      .getDistricts(stateCode, controller.signal)
      .then((res) => {
        setDistricts(res.districts || []);
      })
      .catch(() => {
        setDistricts([]);
      });
    return () => controller.abort();
  }, [stateCode]);

  // Load Area Units only after District is explicitly chosen
  useEffect(() => {
    setTaluka("");
    setVillages([]);
    setVillageDropdownOpen(false);
    if (!stateCode || !districtCode) {
      setAreaUnits([]);
      return;
    }
    const controller = new AbortController();
    setLoadingAreas(true);
    v2ApiClient.dept
      .getAreas(stateCode, districtCode, controller.signal)
      .then((res) => {
        setAreaUnits(res.areas || []);
      })
      .catch(() => {
        setAreaUnits([]);
      })
      .finally(() => setLoadingAreas(false));
    return () => controller.abort();
  }, [stateCode, districtCode]);

  // 1. All Talukas under the selected District (with area counts)
  const availableTalukas = useMemo(() => {
    const counts = new Map<string, number>();
    for (const unit of areaUnits) {
      const t = unit.taluka?.trim();
      if (t) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [areaUnits]);

  // 2. Areas filtered by selected Taluka (before Area Type split so counts are accurate)
  const unitsInTaluka = useMemo(() => {
    if (!taluka) return areaUnits;
    return areaUnits.filter((unit) => (unit.taluka || "").trim() === taluka);
  }, [areaUnits, taluka]);

  // 3. Areas filtered by Taluka AND Area Type (Rural vs Urban)
  const unitsByAreaType = useMemo(() => {
    if (areaType === "BOTH") return unitsInTaluka;
    return unitsInTaluka.filter((a) => (a.areaType || "").toUpperCase() === areaType);
  }, [unitsInTaluka, areaType]);

  // Reset invalid taluka / village selections cleanly when District / Taluka / Area Type changes
  useEffect(() => {
    if (taluka && !availableTalukas.some((t) => t.name === taluka)) {
      setTaluka("");
    }
  }, [availableTalukas, taluka]);

  // 4. Dropdown rows matching optional search filter (strictly Rural or Urban or Both)
  const visibleAreaUnits = useMemo(() => {
    const q = villageFilter.trim().toLowerCase();
    return unitsByAreaType.filter((unit) => {
      if (q) {
        const hay = `${unit.areaName} ${unit.taluka || ""} ${unit.unitCode || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unitsByAreaType, villageFilter]);

  const selectedAreaObjects = useMemo(
    () => areaUnits.filter((u) => villages.includes(u.areaName)),
    [areaUnits, villages]
  );

  const autoOfficeCode = useMemo(
    () => deriveAutoOfficeCodePreview(selectedAreaObjects, taluka, officeName),
    [selectedAreaObjects, taluka, officeName]
  );

  const emailInvalid = email.trim().length > 0 && !isAllowedGovEmail(email);

  const step1Done =
    Boolean(districtCode) && villages.length > 0 && officeName.trim().length >= 3;
  const step2Done = selectedCategories.length > 0;
  const step3Done =
    headName.trim().length > 1 && email.trim().length > 3 && isAllowedGovEmail(email);
  const currentStep = !step1Done ? 1 : !step2Done ? 2 : !step3Done ? 3 : 4;

  const toggleVillage = (areaName: string) => {
    setVillages((prev) =>
      prev.includes(areaName) ? prev.filter((v) => v !== areaName) : [...prev, areaName]
    );
  };

  const selectAllVisibleVillages = () => {
    const names = visibleAreaUnits.map((u) => u.areaName);
    setVillages((prev) => Array.from(new Set([...prev, ...names])));
  };

  const toggleCategory = (issueCode: string) => {
    setSelectedCategories((prev) =>
      prev.includes(issueCode) ? prev.filter((c) => c !== issueCode) : [...prev, issueCode]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!districtCode) {
      setError("Please select a district.");
      return;
    }
    if (villages.length === 0) {
      setError("Please select at least one village or ward from the district seed list.");
      return;
    }
    if (!officeName.trim()) {
      setError("Please enter an official Office Name.");
      return;
    }
    if (selectedCategories.length === 0) {
      setError(`Please select at least one ${activeDeptCode} issue category handled by this office.`);
      return;
    }
    if (!headName.trim() || !designation.trim() || !email.trim()) {
      setError("Office Head name, designation, and official government email are required.");
      return;
    }
    if (!isAllowedGovEmail(email)) {
      setError("Office Head email must end with @gov.in, @nic.in, or @nhai.org.");
      return;
    }

    setSubmitting(true);
    try {
      const effectiveTaluka =
        taluka || selectedAreaObjects[0]?.taluka || availableTalukas[0]?.name || districtCode;

      const created = await v2ApiClient.dept.createOffice({
        stateCode,
        districtCode,
        taluka: effectiveTaluka,
        officeCode: "", // Backend auto-generates collision-safe code from taluka/areas/name
        officeName: officeName.trim(),
        deptCode: activeDeptCode,
        areaType,
        villages,
        categories: selectedCategories,
        is24x7,
        head: {
          fullName: headName.trim(),
          designation: designation.trim(),
          aisId: aisId.trim(),
          phone: phone.trim(),
          email: email.trim().toLowerCase(),
        },
      });

      const currentBadges = getStoredDeptBadges();
      if (currentBadges) {
        saveDeptBadges({
          officesCount: (currentBadges.officesCount || 0) + 1,
          escalationsCount: currentBadges.escalationsCount ?? 0,
        });
      }

      setToast(`Office ${created.officeId} created and OTP invite queued!`);
      window.setTimeout(() => {
        navigate(`/dept/offices/${encodeURIComponent(created.officeId)}`);
      }, 900);
    } catch (err) {
      setError(
        err instanceof V2ApiError ? err.message : "Failed to create office. Please verify inputs."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const districtDisplay = districtCode ? getDistrictDisplayName(districtCode) : "";
  const officeCodePreview = districtCode
    ? `${activeDeptCode}_${districtCode}_${autoOfficeCode}`
    : `${activeDeptCode}_PENDING`;

  return (
    <DeptStitchLayout
      activeNav="add-office"
      breadcrumbParent="Offices & Heads"
      breadcrumbParentTo="/dept/offices"
      breadcrumbCurrent="Add New Office"
      districtPill={
        stateCode && districtCode
          ? `${stateCode === "MH" ? "Maharashtra" : stateCode} • ${districtDisplay}`
          : activeDeptName
      }
    >
      <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Header + Auto-Fetched Department Badge */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-headline-md text-headline-md text-on-surface">
              Add New Office
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
              Select jurisdiction, issue categories, and Office Head.
            </p>
          </div>
          <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-primary-fixed/60 border border-primary-container/30">
            <span className="px-2 py-0.5 rounded bg-primary-container text-on-primary font-label-mono text-label-mono font-semibold">
              {activeDeptCode}
            </span>
            <div className="text-left">
              <div className="font-label-lg text-label-lg text-on-surface leading-tight">
                {activeDeptName}
              </div>
              <div className="font-label-md text-label-md text-on-surface-variant">
                Active Department
              </div>
            </div>
          </div>
        </div>

        {/* 4-Step Progress Bar */}
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {[
            { num: 1, label: "1. Area & Jurisdiction" },
            { num: 2, label: `2. ${activeDeptCode} Issues` },
            { num: 3, label: "3. Office Head Details" },
            { num: 4, label: "4. Create & Send Invite" },
          ].map((s, idx) => {
            const done = currentStep > s.num;
            const active = currentStep === s.num;
            return (
              <React.Fragment key={s.num}>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center font-label-mono text-label-mono font-semibold ${
                      done
                        ? "bg-tertiary text-on-tertiary"
                        : active
                          ? "bg-primary-container text-on-primary"
                          : "bg-surface-container-high text-on-surface-variant"
                    }`}
                  >
                    {done ? "✓" : s.num}
                  </span>
                  <span
                    className={`font-label-lg text-label-lg ${
                      active || done ? "text-on-surface font-semibold" : "text-on-surface-variant"
                    }`}
                  >
                    {s.label}
                  </span>
                </div>
                {idx < 3 && <div className="hidden sm:block flex-1 h-px bg-outline-variant" />}
              </React.Fragment>
            );
          })}
        </div>

        {error && (
          <div className="px-4 py-3 rounded-xl bg-error-container border border-error/30 text-on-error-container font-body-sm text-body-sm flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Card 1: Geographic Scope (State -> District -> Taluka -> Area Type -> Seeded Villages) */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-3">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                1. Department / Office Scope
              </h2>
              <span className="font-label-mono text-label-mono text-primary-container bg-primary-fixed/50 px-2.5 py-1 rounded-md">
                {officeCodePreview}
              </span>
            </div>

            {/* Row 1: State & District */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  State *
                </label>
                <select
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
                >
                  <option value="">Select State</option>
                  {ALLOWED_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  District *
                </label>
                <select
                  value={districtCode}
                  disabled={!stateCode}
                  onChange={(e) => setDistrictCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container disabled:opacity-60"
                >
                  <option value="">
                    {stateCode ? `Select District (${districts.length})` : "Select State first"}
                  </option>
                  {districts.map((d) => (
                    <option key={d.districtCode} value={d.districtCode}>
                      {d.districtName} ({d.districtCode})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 2: Taluka / Block FIRST -> Area Type Filter (Rural / Urban / Both) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Taluka {districtCode ? `(${availableTalukas.length})` : ""}
                </label>
                <select
                  value={taluka}
                  onChange={(e) => {
                    setTaluka(e.target.value);
                    if (districtCode) setVillageDropdownOpen(true);
                  }}
                  disabled={!districtCode || loadingAreas}
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container disabled:opacity-60"
                >
                  <option value="">
                    {!districtCode
                      ? "Select District first"
                      : loadingAreas
                        ? "Loading talukas..."
                        : `All Talukas (${areaUnits.length})`}
                  </option>
                  {availableTalukas.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.count})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Area Type
                </label>
                <div className="grid grid-cols-3 rounded-lg border border-outline-variant overflow-hidden bg-surface-container-low p-0.5">
                  {(["RURAL", "URBAN", "BOTH"] as DeptAreaType[]).map((type) => {
                    const count =
                      type === "BOTH"
                        ? unitsInTaluka.length
                        : unitsInTaluka.filter((u) => (u.areaType || "").toUpperCase() === type).length;
                    return (
                      <button
                        key={type}
                        type="button"
                        disabled={!districtCode || loadingAreas}
                        onClick={() => {
                          setAreaType(type);
                          setVillageDropdownOpen(true);
                        }}
                        className={`py-2 rounded-md font-label-lg text-label-lg transition-colors disabled:opacity-60 ${
                          areaType === type
                            ? "bg-primary-container text-on-primary shadow-sm"
                            : "text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {type === "URBAN" ? "Urban" : type === "RURAL" ? "Rural" : "Both"}
                        {districtCode && (
                          <span className="opacity-75 text-[11px]"> ({count})</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 3: Structured Dropdown for Villages (Rural) / Cities & Wards (Urban) */}
            <div className="space-y-2.5 relative">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-label-md text-label-md text-on-surface-variant">
                  {areaType === "RURAL"
                    ? "Rural Villages"
                    : areaType === "URBAN"
                      ? "Urban Cities / Towns / Wards"
                      : "Villages & Urban Areas"}{" "}
                  Covered ({villages.length} selected) *
                </label>
                <div className="flex items-center gap-3">
                  {districtCode && visibleAreaUnits.length > 0 && (
                    <button
                      type="button"
                      onClick={selectAllVisibleVillages}
                      className="font-label-md text-label-md text-primary-container hover:underline"
                    >
                      Select all ({visibleAreaUnits.length})
                    </button>
                  )}
                  {villages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setVillages([])}
                      className="font-label-md text-label-md text-error hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {loadingAreas ? (
                <div className="px-4 py-3 rounded-lg border border-outline-variant bg-surface-container-low font-body-sm text-body-sm text-on-surface-variant animate-pulse">
                  Loading areas...
                </div>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    disabled={!districtCode}
                    onClick={() => setVillageDropdownOpen((o) => !o)}
                    className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface flex items-center justify-between hover:border-primary-container focus:outline-none focus:border-primary-container disabled:opacity-60"
                  >
                    <span className="truncate text-left">
                      {!districtCode
                        ? "Select District first"
                        : villages.length > 0
                          ? `${villages.length} selected (${villages.slice(0, 3).join(", ")}${villages.length > 3 ? ` +${villages.length - 3}` : ""})`
                          : `Select ${areaType === "RURAL" ? "Villages" : areaType === "URBAN" ? "Urban Areas" : "Areas"} (${visibleAreaUnits.length})`}
                    </span>
                    <span className="material-symbols-outlined text-[20px] text-on-surface-variant shrink-0 ml-2">
                      {villageDropdownOpen ? "expand_less" : "expand_more"}
                    </span>
                  </button>

                  {villageDropdownOpen && (
                    <div className="mt-1.5 w-full bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg overflow-hidden z-20">
                      <div className="p-2.5 border-b border-outline-variant bg-surface-container-low flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                          search
                        </span>
                        <input
                          type="search"
                          value={villageFilter}
                          onChange={(e) => setVillageFilter(e.target.value)}
                          placeholder={`Search ${visibleAreaUnits.length} ${areaType === "RURAL" ? "rural villages" : areaType === "URBAN" ? "urban towns/wards" : "areas"}...`}
                          className="flex-1 bg-transparent font-body-sm text-body-sm text-on-surface focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setVillageDropdownOpen(false)}
                          className="px-2.5 py-1 rounded bg-primary-container text-on-primary font-label-md text-label-md"
                        >
                          Done
                        </button>
                      </div>

                      {visibleAreaUnits.length === 0 ? (
                        <div className="p-4 text-center font-body-sm text-body-sm text-on-surface-variant">
                          No {areaType === "BOTH" ? "" : areaType.toLowerCase() + " "}areas found in {taluka || districtDisplay}. Try switching to &ldquo;Both&rdquo;.
                        </div>
                      ) : (
                        <div className="max-h-64 overflow-y-auto divide-y divide-outline-variant/60">
                          {visibleAreaUnits.map((unit) => {
                            const checked = villages.includes(unit.areaName);
                            return (
                              <label
                                key={unit.areaId}
                                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                  checked
                                    ? "bg-primary-fixed/30"
                                    : "hover:bg-surface-container-low"
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleVillage(unit.areaName)}
                                    className="w-4 h-4 rounded border-outline-variant text-primary-container shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-label-lg text-label-lg text-on-surface truncate">
                                      {unit.areaName}
                                    </div>
                                    <div className="font-label-md text-label-md text-on-surface-variant">
                                      {unit.taluka || districtCode} Taluka
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {unit.unitCode && (
                                    <span className="font-label-mono text-[10px] text-outline">
                                      {unit.unitCode}
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 rounded font-label-mono text-[10px] ${
                                      unit.areaType === "RURAL"
                                        ? "bg-tertiary-fixed/60 text-tertiary"
                                        : "bg-secondary-container text-on-secondary-container"
                                    }`}
                                  >
                                    {unit.areaType}
                                  </span>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Selected Villages / Areas Pills */}
              {villages.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {villages.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/50 border border-primary-container/30 font-label-md text-label-md text-on-surface"
                    >
                      <span>{name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${name}`}
                        onClick={() => toggleVillage(name)}
                        className="text-on-surface-variant hover:text-error font-bold leading-none"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Row 4: Office Name + Auto-Generated Office Code Read-Only Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div className="sm:col-span-2">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Office Name *
                </label>
                <input
                  type="text"
                  required
                  value={officeName}
                  onChange={(e) => setOfficeName(e.target.value)}
                  placeholder={
                    districtCode
                      ? `e.g. ${taluka || districtDisplay.replace(" District", "")} ${activeDeptCode} Sub-Division Office`
                      : `e.g. ${activeDeptCode} Sub-Division Office`
                  }
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
                />
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Auto-Generated Office ID
                </label>
                <div className="w-full px-3.5 py-2.5 bg-surface-container-low border border-outline-variant rounded-lg font-label-mono text-label-mono text-primary-container font-semibold flex items-center justify-between">
                  <span className="truncate">
                    {officeCodePreview}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-on-surface-variant ml-2 shrink-0">
                    Auto
                  </span>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={is24x7}
                onChange={(e) => setIs24x7(e.target.checked)}
                className="w-4 h-4 rounded border-outline-variant text-primary-container"
              />
              <span className="font-body-sm text-body-sm text-on-surface">
                24x7 Emergency / Disaster Squad
              </span>
            </label>
          </section>

          {/* Card 2: Strictly Department-Filtered Issue Categories Dropdown */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-3">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                2. {activeDeptName} Issues ({selectedCategories.length} selected) *
              </h2>
              {deptIssues.length > 0 && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCategories(
                        selectedCategories.length === deptIssues.length
                          ? []
                          : deptIssues.map((i) => i.issueCode)
                      )
                    }
                    className="font-label-md text-label-md text-primary-container hover:underline"
                  >
                    {selectedCategories.length === deptIssues.length
                      ? "Clear all"
                      : `Select all (${deptIssues.length})`}
                  </button>
                </div>
              )}
            </div>

            {loadingCategories ? (
              <div className="px-4 py-3 rounded-lg bg-surface-container-low font-body-sm text-body-sm text-on-surface-variant animate-pulse">
                Loading {activeDeptCode} issues...
              </div>
            ) : deptIssues.length === 0 ? (
              <div className="px-4 py-3 rounded-lg bg-surface-container-low font-body-sm text-body-sm text-on-surface-variant">
                No issues found for {activeDeptCode}.
              </div>
            ) : (
              <div className="space-y-2.5 relative">
                <button
                  type="button"
                  onClick={() => setIssueDropdownOpen((o) => !o)}
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface flex items-center justify-between hover:border-primary-container focus:outline-none focus:border-primary-container"
                >
                  <span className="truncate text-left">
                    {selectedCategories.length > 0
                      ? `${selectedCategories.length} issue(s) selected (${deptIssues
                          .filter((i) => selectedCategories.includes(i.issueCode))
                          .slice(0, 2)
                          .map((i) => i.issueName)
                          .join(", ")}${selectedCategories.length > 2 ? ` +${selectedCategories.length - 2}` : ""})`
                      : `Choose ${activeDeptCode} issues (${deptIssues.length} available)`}
                  </span>
                  <span className="material-symbols-outlined text-[20px] text-on-surface-variant shrink-0 ml-2">
                    {issueDropdownOpen ? "expand_less" : "expand_more"}
                  </span>
                </button>

                {issueDropdownOpen && (
                  <div className="mt-1.5 w-full bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg overflow-hidden z-20">
                    <div className="p-2.5 border-b border-outline-variant bg-surface-container-low flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                        search
                      </span>
                      <input
                        type="search"
                        value={issueFilter}
                        onChange={(e) => setIssueFilter(e.target.value)}
                        placeholder={`Filter ${activeDeptCode} issues...`}
                        className="flex-1 bg-transparent font-body-sm text-body-sm text-on-surface focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setIssueDropdownOpen(false)}
                        className="px-2.5 py-1 rounded bg-primary-container text-on-primary font-label-md text-label-md"
                      >
                        Done
                      </button>
                    </div>

                    <div className="max-h-60 overflow-y-auto divide-y divide-outline-variant/60">
                      {deptIssues
                        .filter((item) => {
                          const q = issueFilter.trim().toLowerCase();
                          if (!q) return true;
                          return `${item.issueName} ${item.issueCode}`.toLowerCase().includes(q);
                        })
                        .map((item) => {
                          const active = selectedCategories.includes(item.issueCode);
                          return (
                            <label
                              key={item.issueCode}
                              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                active ? "bg-primary-fixed/30" : "hover:bg-surface-container-low"
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={active}
                                  onChange={() => toggleCategory(item.issueCode)}
                                  className="w-4 h-4 rounded border-outline-variant text-primary-container shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-label-lg text-label-lg text-on-surface truncate">
                                    {item.issueName}
                                  </div>
                                  <div className="font-label-mono text-[11px] text-primary-container">
                                    {item.issueCode}
                                  </div>
                                </div>
                              </div>
                              {item.defaultSlaHours && (
                                <span className="px-2 py-0.5 rounded bg-surface-container-high font-label-mono text-[11px] text-on-surface-variant shrink-0">
                                  {item.defaultSlaHours}h SLA
                                </span>
                              )}
                            </label>
                          );
                        })}
                    </div>
                  </div>
                )}

                {selectedCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {deptIssues
                      .filter((i) => selectedCategories.includes(i.issueCode))
                      .map((item) => (
                        <span
                          key={item.issueCode}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/50 border border-primary-container/30 font-label-md text-label-md text-on-surface"
                        >
                          <span>{item.issueName}</span>
                          {item.defaultSlaHours && (
                            <span className="text-[11px] text-on-surface-variant">
                              ({item.defaultSlaHours}h)
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove ${item.issueName}`}
                            onClick={() => toggleCategory(item.issueCode)}
                            className="text-on-surface-variant hover:text-error font-bold leading-none"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Card 3: Office Head Onboarding & OTP Invitation */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-outline-variant pb-3">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                3. Office Head &amp; Invite
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="e.g. Suresh Chavan"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
                />
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Designation *
                </label>
                <input
                  type="text"
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Sub-Divisional Engineer / BDO"
                  className="w-full px-3.5 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
                />
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                  Official Government Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="officer@maharashtra.gov.in"
                  className={`w-full px-3.5 py-2.5 bg-surface-container-lowest border rounded-lg font-body-md text-body-md text-on-surface focus:outline-none ${
                    emailInvalid
                      ? "border-error focus:border-error"
                      : "border-outline-variant focus:border-primary-container"
                  }`}
                />
                {emailInvalid && (
                  <p className="mt-1 font-label-md text-label-md text-error">
                    Must end with @gov.in, @nic.in, or @nhai.org.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                    Officer / AIS ID
                  </label>
                  <input
                    type="text"
                    value={aisId}
                    onChange={(e) => setAisId(e.target.value)}
                    placeholder={`MH-${activeDeptCode}-OH-01`}
                    className="w-full px-3 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-label-mono text-label-mono text-on-surface focus:outline-none focus:border-primary-container"
                  />
                </div>
                <div>
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              to="/dept/offices"
              className="px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest font-label-lg text-label-lg text-on-surface hover:bg-surface-container-low"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors disabled:opacity-60 inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">add_business</span>
              {submitting ? "Creating Office..." : "Create Office & Send OTP Invite"}
            </button>
          </div>
        </form>
      </div>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg">
          <span className="material-symbols-outlined text-[18px] text-tertiary-fixed">
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </DeptStitchLayout>
  );
};
