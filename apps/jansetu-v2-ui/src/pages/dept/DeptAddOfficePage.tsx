import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  isAllowedGovEmail,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type {
  DeptAreaTaluka,
  DeptAreaType,
  DeptDistrictItem,
} from "../../types/v2Api";

export const DeptAddOfficePage: React.FC = () => {
  const navigate = useNavigate();

  // Reference data from API
  const [districts, setDistricts] = useState<DeptDistrictItem[]>([]);
  const [talukas, setTalukas] = useState<DeptAreaTaluka[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; label: string; short: string }>>([]);
  const [loadingRef, setLoadingRef] = useState(true);
  const [loadingAreas, setLoadingAreas] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // Controlled form state
  const [stateCode, setStateCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [talukaCode, setTalukaCode] = useState("");
  const [officeCode, setOfficeCode] = useState("");
  const [officeName, setOfficeName] = useState("");
  const [areaType, setAreaType] = useState<DeptAreaType>("BOTH");
  const [is24x7, setIs24x7] = useState(false);
  const [villages, setVillages] = useState<string[]>([]);
  const [villageInput, setVillageInput] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [popoverOpen, setPopoverOpen] = useState(true);
  const [issueQuery, setIssueQuery] = useState("");

  // Head details
  const [headName, setHeadName] = useState("");
  const [headDesignation, setHeadDesignation] = useState("");
  const [headAisId, setHeadAisId] = useState("");
  const [headPhone, setHeadPhone] = useState("");
  const [headEmail, setHeadEmail] = useState("");

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadDistricts = useCallback(async () => {
    setLoadingRef(true);
    setRefError(null);
    try {
      const res = await v2ApiClient.dept.getDistricts();
      const list = res.districts || [];
      setDistricts(list);
      if (list.length > 0) {
        setStateCode((prev) => prev || list[0].stateCode);
        setDistrictCode((prev) => prev || list[0].districtCode);
      }
    } catch (err) {
      setRefError(
        err instanceof V2ApiError ? err.message : "Failed to load state and district reference data."
      );
    } finally {
      setLoadingRef(false);
    }
  }, []);

  useEffect(() => {
    loadDistricts();
  }, [loadDistricts]);

  const states = useMemo(() => {
    const map = new Map<string, string>();
    districts.forEach((d) => map.set(d.stateCode, d.stateName));
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [districts]);

  const filteredDistricts = useMemo(
    () => districts.filter((d) => d.stateCode === stateCode),
    [districts, stateCode]
  );

  const loadAreas = useCallback(async (st: string, dist: string) => {
    if (!st || !dist) return;
    setLoadingAreas(true);
    setRefError(null);
    try {
      const res = await v2ApiClient.dept.getAreas(st, dist);
      setTalukas(res.talukas || []);
      setCategories(res.categories || []);
      setTalukaCode(res.talukas?.[0]?.talukaCode || "");
      setVillages([]);
    } catch (err) {
      setRefError(
        err instanceof V2ApiError ? err.message : "Failed to load talukas, villages, and categories."
      );
    } finally {
      setLoadingAreas(false);
    }
  }, []);

  useEffect(() => {
    if (stateCode && districtCode) {
      loadAreas(stateCode, districtCode);
    }
  }, [stateCode, districtCode, loadAreas]);

  const selectedTaluka = useMemo(
    () => talukas.find((t) => t.talukaCode === talukaCode) || null,
    [talukas, talukaCode]
  );

  const suggestedVillages = useMemo(() => {
    if (!selectedTaluka) return [];
    if (areaType === "URBAN") return selectedTaluka.urbanAreas || [];
    if (areaType === "RURAL") return selectedTaluka.ruralVillages || [];
    return [...(selectedTaluka.urbanAreas || []), ...(selectedTaluka.ruralVillages || [])];
  }, [selectedTaluka, areaType]);

  const handleStateChange = (newState: string) => {
    setStateCode(newState);
    const matching = districts.filter((d) => d.stateCode === newState);
    setDistrictCode(matching[0]?.districtCode || "");
    setTalukaCode("");
    setVillages([]);
  };

  const handleDistrictChange = (newDist: string) => {
    setDistrictCode(newDist);
    setTalukaCode("");
    setVillages([]);
  };

  const handleAddVillage = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && villageInput.trim()) {
      e.preventDefault();
      const val = villageInput.trim();
      if (!villages.includes(val)) {
        setVillages((prev) => [...prev, val]);
      }
      setVillageInput("");
    }
  };

  const toggleVillageSuggestion = (v: string) => {
    setVillages((prev) => (prev.includes(v) ? prev.filter((item) => item !== v) : [...prev, v]));
  };

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const filteredCategories = categories.filter((c) =>
    c.label.toLowerCase().includes(issueQuery.toLowerCase())
  );

  const officeCodeHasPrefix = /^OFFICE#/i.test(officeCode.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedCode = officeCode.trim().toUpperCase();
    if (!stateCode || !districtCode) {
      setSubmitError("Please select a State and District.");
      return;
    }
    if (!trimmedCode) {
      setSubmitError("Please enter an Office Code (e.g., MIR, WAL, KW).");
      return;
    }
    if (officeCodeHasPrefix) {
      setSubmitError("Office Code must NOT start with the 'OFFICE#' prefix.");
      return;
    }
    if (!officeName.trim()) {
      setSubmitError("Please enter an Office Name.");
      return;
    }
    if (selectedCategories.length === 0) {
      setSubmitError("Please select at least one issue category for this office.");
      return;
    }
    if (!headName.trim() || !headEmail.trim()) {
      setSubmitError("Please enter the Office Head's name and official email.");
      return;
    }
    if (!isAllowedGovEmail(headEmail)) {
      setSubmitError(
        "Office Head email must belong to an allowlisted domain (.gov.in, .nic.in, or nhai.org)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await v2ApiClient.dept.createOffice({
        stateCode,
        districtCode,
        taluka: selectedTaluka?.talukaName || talukaCode,
        officeCode: trimmedCode,
        officeName: officeName.trim(),
        areaType,
        villages,
        categories: selectedCategories,
        is24x7,
        head: {
          fullName: headName.trim(),
          designation: headDesignation.trim(),
          aisId: headAisId.trim(),
          phone: headPhone.trim(),
          email: headEmail.trim().toLowerCase(),
        },
      });
      navigate(`/dept/offices/${encodeURIComponent(created.officeId)}`);
    } catch (err) {
      setSubmitError(
        err instanceof V2ApiError ? err.message : "Failed to create office. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DeptStitchLayout
      activeNav="add-office"
      breadcrumbParent="Offices & Heads"
      breadcrumbParentTo="/dept/offices"
      breadcrumbCurrent="Add New Office"
      searchPlaceholder="Search offices, heads, IDs..."
    >
      <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8 min-w-0">
        <form className="max-w-[920px] mx-auto flex flex-col gap-5" onSubmit={handleSubmit}>
          {/* Page Header & Step Bar */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="font-headline-md text-headline-md text-on-surface">
                  Add New Office &amp; Issue Scope
                </h1>
                <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
                  Configure department jurisdiction, issue categories, and onboard the Office Head.
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl px-4 sm:px-5 py-3 flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-label-md text-label-md">
                  1
                </span>
                <span className="font-label-lg text-label-lg text-on-surface">
                  1. Office Details
                </span>
              </div>
              <div className="h-px flex-1 bg-primary-container/40 min-w-[24px]" />
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-label-md text-label-md">
                  2
                </span>
                <span className="font-label-lg text-label-lg text-primary-container font-semibold">
                  2. Issue Categories
                </span>
              </div>
              <div className="h-px flex-1 bg-outline-variant min-w-[24px]" />
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-6 h-6 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center font-label-md text-label-md">
                  3
                </span>
                <span className="font-label-lg text-label-lg text-on-surface-variant">
                  3. Office Head Details
                </span>
              </div>
              <div className="h-px flex-1 bg-outline-variant min-w-[24px]" />
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-6 h-6 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center font-label-md text-label-md">
                  4
                </span>
                <span className="font-label-lg text-label-lg text-on-surface-variant">
                  4. Send Invite
                </span>
              </div>
            </div>
          </div>

          {refError && (
            <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
                <span className="material-symbols-outlined text-[18px]">error</span>
                <span>{refError}</span>
              </div>
              <button
                type="button"
                onClick={loadDistricts}
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60"
              >
                Retry
              </button>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl bg-error-container/50 border border-error/40 px-4 py-3 flex items-center gap-2 text-error font-body-sm text-body-sm"
            >
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{submitError}</span>
            </div>
          )}

          {/* Card 1: Department / Office Details */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
            <h2 className="font-headline-sm text-headline-sm text-on-surface mb-4">
              1. Department / Office Details
            </h2>
            {loadingRef ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-14 bg-surface-container-low rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    State
                  </label>
                  <select
                    value={stateCode}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                  >
                    <option value="">Select state...</option>
                    {states.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    District
                  </label>
                  <select
                    value={districtCode}
                    disabled={!stateCode}
                    onChange={(e) => handleDistrictChange(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed disabled:bg-surface-container-low"
                  >
                    <option value="">Select district...</option>
                    {filteredDistricts.map((d) => (
                      <option key={d.districtCode} value={d.districtCode}>
                        {d.districtName} ({d.districtCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    Taluka / Block
                  </label>
                  <select
                    value={talukaCode}
                    disabled={loadingAreas || talukas.length === 0}
                    onChange={(e) => setTalukaCode(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed disabled:bg-surface-container-low"
                  >
                    <option value="">
                      {loadingAreas ? "Loading talukas..." : "Select taluka..."}
                    </option>
                    {talukas.map((t) => (
                      <option key={t.talukaCode} value={t.talukaCode}>
                        {t.talukaName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    Office Code
                  </label>
                  <input
                    type="text"
                    value={officeCode}
                    onChange={(e) => setOfficeCode(e.target.value)}
                    placeholder="e.g. MIR, WAL, KW"
                    className={`w-full px-3 py-2 bg-surface-container-lowest border rounded-lg font-label-mono text-label-mono text-on-surface focus:outline-none focus:ring-2 ${
                      officeCodeHasPrefix
                        ? "border-error focus:border-error focus:ring-error-container"
                        : "border-outline-variant focus:border-primary-container focus:ring-primary-fixed"
                    }`}
                  />
                  {officeCodeHasPrefix ? (
                    <p className="mt-1 font-body-sm text-body-sm text-error">
                      Do not include the OFFICE# prefix in officeCode.
                    </p>
                  ) : (
                    <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                      Stored as {`{deptCode}_{districtCode}_{officeCode}`}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    Office Name
                  </label>
                  <input
                    type="text"
                    value={officeName}
                    onChange={(e) => setOfficeName(e.target.value)}
                    placeholder="e.g. Miraj Tehsil Office"
                    className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                  />
                </div>

                <div>
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    Area Type
                  </label>
                  <div className="grid grid-cols-3 p-1 bg-surface-container-low border border-outline-variant rounded-lg">
                    {(["URBAN", "RURAL", "BOTH"] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setAreaType(type)}
                        className={`py-1.5 rounded-md font-label-lg text-label-lg transition-colors ${
                          areaType === type
                            ? "bg-primary-container text-on-primary"
                            : "text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {type === "URBAN" ? "Urban" : type === "RURAL" ? "Rural" : "Both"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-2 flex items-center justify-between gap-4 px-4 py-3 rounded-lg bg-surface-container-low border border-outline-variant/60">
                  <div>
                    <p className="font-label-lg text-label-lg text-on-surface">
                      24x7 Duty / Disaster Response Squad
                    </p>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Enable immediate CRITICAL life-safety emergency routing to this office.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={is24x7}
                    onClick={() => setIs24x7((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary-fixed ${
                      is24x7 ? "bg-primary-container" : "bg-outline-variant"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow-sm ring-0 transition duration-150 mt-0.5 ml-0.5 ${
                        is24x7 ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="md:col-span-2">
                  <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                    Villages / Wards Jurisdiction
                  </label>
                  <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg focus-within:border-primary-container focus-within:ring-2 focus-within:ring-primary-fixed">
                    {villages.map((v) => (
                      <span
                        key={v}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-fixed font-label-md text-label-md"
                      >
                        {v}
                        <button
                          type="button"
                          onClick={() => setVillages((prev) => prev.filter((item) => item !== v))}
                          className="hover:text-error leading-none"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={villageInput}
                      onChange={(e) => setVillageInput(e.target.value)}
                      onKeyDown={handleAddVillage}
                      placeholder="+ Type village/ward and press Enter..."
                      className="flex-1 min-w-[200px] border-0 p-0 bg-transparent font-body-md text-body-md text-on-surface placeholder:text-outline focus:ring-0 focus:outline-none"
                    />
                  </div>
                  {suggestedVillages.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-label-md text-label-md text-on-surface-variant mr-1">
                        Suggested from {selectedTaluka?.talukaName}:
                      </span>
                      {suggestedVillages.map((sv) => {
                        const selected = villages.includes(sv);
                        return (
                          <button
                            key={sv}
                            type="button"
                            onClick={() => toggleVillageSuggestion(sv)}
                            className={`px-2 py-0.5 rounded-full border font-label-md text-label-md transition-colors ${
                              selected
                                ? "bg-primary-fixed border-primary-container/40 text-primary-container"
                                : "bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-on-surface"
                            }`}
                          >
                            {selected ? `✓ ${sv}` : `+ ${sv}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Card 2: Issue Categories Handled by This Office */}
          <section className="bg-surface-container-lowest border border-primary-container ring-4 ring-primary-fixed/60 rounded-xl p-5 sm:p-6 relative">
            <h2 className="font-headline-sm text-headline-sm text-on-surface mb-4">
              2. Issue Categories Handled by This Office
            </h2>

            <div
              onClick={() => setPopoverOpen((v) => !v)}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-surface-container-lowest border border-primary-container rounded-lg cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-md text-label-md shrink-0 tabular-nums">
                  {selectedCategories.length} selected
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedCategories.map((id) => {
                    const cat = categories.find((c) => c.id === id);
                    if (!cat) return null;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed/50 text-on-primary-fixed-variant font-label-md text-label-md"
                      >
                        {cat.short}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCategory(id);
                          }}
                          className="hover:text-error leading-none"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant shrink-0">
                {popoverOpen ? "expand_less" : "expand_more"}
              </span>
            </div>

            {popoverOpen && (
              <div className="mt-2 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-[0_12px_32px_-4px_rgba(15,23,42,0.08),0_4px_12px_-2px_rgba(15,23,42,0.04)] overflow-hidden">
                <div className="p-3 border-b border-outline-variant space-y-2.5">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                      search
                    </span>
                    <input
                      type="text"
                      value={issueQuery}
                      onChange={(e) => setIssueQuery(e.target.value)}
                      placeholder="Search issue categories..."
                      className="w-full pl-9 pr-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                    />
                  </div>
                  <div className="flex items-center justify-between px-1">
                    <span className="font-label-md text-label-md text-on-surface-variant">
                      Available Categories ({categories.length})
                    </span>
                    <div className="flex items-center gap-3 font-label-md text-label-md">
                      <button
                        type="button"
                        onClick={() => setSelectedCategories(categories.map((c) => c.id))}
                        className="text-primary-container hover:underline"
                      >
                        Select all
                      </button>
                      <span className="text-outline-variant">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedCategories([])}
                        className="text-on-surface-variant hover:text-on-surface"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </div>

                {loadingAreas ? (
                  <div className="p-4 space-y-2 animate-pulse">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div key={idx} className="h-7 bg-surface-container-low rounded" />
                    ))}
                  </div>
                ) : filteredCategories.length === 0 ? (
                  <div className="p-6 text-center font-body-sm text-body-sm text-on-surface-variant">
                    {categories.length === 0
                      ? "Select a State and District to load categories."
                      : "No categories match your search."}
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-surface-container">
                    {filteredCategories.map((cat) => (
                      <label
                        key={cat.id}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-container-low cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedCategories.includes(cat.id)}
                          onChange={() => toggleCategory(cat.id)}
                          className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                        />
                        <span className="font-body-md text-body-md text-on-surface">{cat.label}</span>
                      </label>
                    ))}
                  </div>
                )}

                <div className="p-3 bg-surface-container-low border-t border-outline-variant">
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    className="w-full py-2 px-4 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors"
                  >
                    Apply Selection
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Card 3: Office Head Details */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
            <h2 className="font-headline-sm text-headline-sm text-on-surface mb-4">
              3. Office Head Details
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Designation
                </label>
                <input
                  type="text"
                  value={headDesignation}
                  onChange={(e) => setHeadDesignation(e.target.value)}
                  placeholder="e.g. Executive Engineer / BDO"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Government Employee / AIS ID
                </label>
                <input
                  type="text"
                  value={headAisId}
                  onChange={(e) => setHeadAisId(e.target.value)}
                  placeholder="e.g. MH-IAS-2020-0412"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-label-mono text-label-mono text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={headPhone}
                  onChange={(e) => setHeadPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Official Email
                </label>
                <input
                  type="email"
                  value={headEmail}
                  onChange={(e) => setHeadEmail(e.target.value)}
                  placeholder="officer@gov.in or pd.weh@nhai.org"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-1.5">
                  Allowlisted domains: .gov.in, .nic.in, nhai.org
                </p>
              </div>
            </div>
          </section>

          {/* Info Banner */}
          <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-primary-fixed/40 border border-primary-fixed-dim text-on-primary-fixed-variant">
            <span
              className="material-symbols-outlined shrink-0"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              info
            </span>
            <p className="font-body-md text-body-md">
              Ward allocation and Field JE onboarding will be completed by the Office Head upon
              first login.
            </p>
          </div>

          {/* Footer Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 pb-6">
            <button
              type="button"
              onClick={() => navigate("/dept/offices")}
              className="px-5 py-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container-low transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || officeCodeHasPrefix}
              className="px-5 py-2.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors flex items-center gap-2 disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">send</span>
              <span>{submitting ? "Creating..." : "Create Office & Send Invite"}</span>
            </button>
          </div>
        </form>
      </main>
    </DeptStitchLayout>
  );
};
