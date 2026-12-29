import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  V2ApiError,
  isAllowedGovEmail,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type {
  AdminDepartmentAreaType,
  DeptDistrictItem,
  DeptIssueCategoryItem,
} from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

export function AdminAddDepartmentPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  // Cascading State -> District from GET /v1/dept/districts
  const [districts, setDistricts] = useState<DeptDistrictItem[]>([]);
  const [loadingDistricts, setLoadingDistricts] = useState(true);
  const [districtsError, setDistrictsError] = useState<string | null>(null);

  const [stateCode, setStateCode] = useState("");
  const [districtCode, setDistrictCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [areaType, setAreaType] = useState<AdminDepartmentAreaType>("BOTH");

  // Dynamic issue category chips (add + remove + live S3 suggestions per deptCode)
  const [categories, setCategories] = useState<string[]>([]);
  const [suggestedIssues, setSuggestedIssues] = useState<DeptIssueCategoryItem[]>([]);
  const [categoryInput, setCategoryInput] = useState("");

  // Dept Head fields (controlled, empty defaults)
  const [headName, setHeadName] = useState("");
  const [designation, setDesignation] = useState("");
  const [aisId, setAisId] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [emailWarning, setEmailWarning] = useState<string | null>(null);

  const loadDistricts = useCallback(async (signal?: AbortSignal) => {
    setLoadingDistricts(true);
    setDistrictsError(null);
    try {
      const res = await v2ApiClient.dept.getDistricts(undefined, signal);
      const list = res.districts ?? [];
      setDistricts(list);
      if (list.length > 0) {
        const firstState = list[0].stateCode;
        setStateCode((prev) => prev || firstState);
        setDistrictCode((prev) => prev || list[0].districtCode);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setDistrictsError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to load states and districts from seed data."
      );
    } finally {
      setLoadingDistricts(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDistricts(controller.signal);
    return () => controller.abort();
  }, [loadDistricts]);

  useEffect(() => {
    const cleanCode = deptCode.trim().toUpperCase();
    if (!cleanCode || cleanCode.length < 2) {
      setSuggestedIssues([]);
      return;
    }
    const controller = new AbortController();
    v2ApiClient.dept
      .getIssueCategories(cleanCode, controller.signal)
      .then((items) => setSuggestedIssues(items))
      .catch(() => setSuggestedIssues([]));
    return () => controller.abort();
  }, [deptCode]);

  const states = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of districts) {
      if (!map.has(d.stateCode)) {
        map.set(d.stateCode, d.stateName || d.stateCode);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [districts]);

  const filteredDistricts = useMemo(() => {
    if (!stateCode) return districts;
    return districts.filter((d) => d.stateCode === stateCode);
  }, [districts, stateCode]);

  const handleStateChange = (nextState: string) => {
    setStateCode(nextState);
    const matching = districts.filter((d) => d.stateCode === nextState);
    setDistrictCode(matching[0]?.districtCode || "");
  };

  const addCategory = () => {
    const trimmed = categoryInput.trim();
    if (!trimmed) return;
    const exists = categories.some(
      (c) => c.toLowerCase() === trimmed.toLowerCase()
    );
    if (!exists) {
      setCategories((prev) => [...prev, trimmed]);
    }
    setCategoryInput("");
  };

  const removeCategory = (cat: string) => {
    setCategories((prev) => prev.filter((item) => item !== cat));
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setEmailWarning(null);
      return;
    }
    if (!isAllowedGovEmail(trimmed)) {
      setEmailWarning(
        "Email domain must be .gov.in, .nic.in, or allowlisted utility domain (e.g. nhai.org)."
      );
    } else {
      setEmailWarning(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const normalizedCode = deptCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
    const normalizedName = deptName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!stateCode || !districtCode) {
      setSubmitError("Please select a State and District / Scope.");
      return;
    }
    if (!normalizedName) {
      setSubmitError("Department Name is required.");
      return;
    }
    if (!normalizedCode) {
      setSubmitError("Department Code is required (e.g. RD, WS, DS, EL, SW, EN).");
      return;
    }
    if (categories.length === 0) {
      setSubmitError("Add at least one issue category for this department.");
      return;
    }
    if (!headName.trim()) {
      setSubmitError("Department Head full name is required.");
      return;
    }
    if (!normalizedEmail || !isAllowedGovEmail(normalizedEmail)) {
      setSubmitError(
        "Official email is invalid. Use a .gov.in, .nic.in, or nhai.org email address."
      );
      return;
    }

    setSubmitting(true);
    try {
      await v2ApiClient.admin.createDepartment({
        stateCode,
        districtCode,
        deptCode: normalizedCode,
        deptName: normalizedName,
        areaType,
        categories,
        head: {
          fullName: headName.trim(),
          designation: designation.trim() || "Department Head",
          aisId: aisId.trim(),
          phone: mobile.trim(),
          email: normalizedEmail,
        },
      });
      navigate("/admin/departments");
    } catch (err) {
      setSubmitError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to create department. Please verify the inputs and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminStitchLayout
      activeKey="add-department"
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Departments", to: "/admin/departments" },
        { label: "Add New Department" },
      ]}
      headerSearch={{
        placeholder: "Search departments, offices...",
        value: search,
        onChange: setSearch,
        widthClass: "w-64",
      }}
    >
      {/* Centered Form Canvas */}
      <main className="flex-1 bg-surface py-6 sm:py-8 px-4 sm:px-6">
        <form onSubmit={handleSubmit} className="max-w-[920px] mx-auto space-y-5">
          {/* Page Header */}
          <div className="mb-6">
            <h1 className="font-headline-md text-headline-md text-on-surface">
              Create Department &amp; Assign Department Head
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-1">
              Set up a new department. Once verified, the Department Head adds all offices and
              Office Heads beneath it.
            </p>
          </div>

          {districtsError && (
            <div
              role="alert"
              className="rounded-xl border border-error-container bg-error-container/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-on-error-container"
            >
              <div className="flex items-center gap-2 font-body-sm text-body-sm">
                <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>
                  error
                </span>
                <span>{districtsError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadDistricts()}
                className="px-3 py-1 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low"
              >
                Retry
              </button>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-error-container bg-error-container/40 px-4 py-3 flex items-center gap-2.5 text-on-error-container font-body-sm text-body-sm"
            >
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>
                error
              </span>
              <span>{submitError}</span>
            </div>
          )}

          {/* Card 1: 1. Department Details */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                1. Department Details
              </h2>
              <span className="font-label-mono text-label-mono text-on-surface-variant shrink-0">
                REQUIRED
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* State */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  State
                </label>
                <select
                  value={stateCode}
                  disabled={loadingDistricts || states.length === 0}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed disabled:opacity-60"
                >
                  {loadingDistricts ? (
                    <option value="">Loading states...</option>
                  ) : states.length === 0 ? (
                    <option value="">No states available</option>
                  ) : (
                    states.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* District / Scope */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  District ({filteredDistricts.length})
                </label>
                <select
                  value={districtCode}
                  disabled={loadingDistricts || filteredDistricts.length === 0}
                  onChange={(e) => setDistrictCode(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed disabled:opacity-60"
                >
                  {loadingDistricts ? (
                    <option value="">Loading districts...</option>
                  ) : filteredDistricts.length === 0 ? (
                    <option value="">No districts available</option>
                  ) : (
                    filteredDistricts.map((d) => (
                      <option key={`${d.stateCode}-${d.districtCode}`} value={d.districtCode}>
                        {d.districtName} ({d.districtCode})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Department Name */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Department Name
                </label>
                <input
                  type="text"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="e.g. Roads & Bridges"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Department Code */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-label-lg text-label-lg text-on-surface">
                    Department Code
                  </label>
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Auto-uppercased
                  </span>
                </div>
                <input
                  type="text"
                  value={deptCode}
                  onChange={(e) =>
                    setDeptCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))
                  }
                  placeholder="e.g. RD, WS, DS, EL, SW, EN"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-label-mono text-label-mono text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Default Area Type */}
              <div className="md:col-span-2">
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Default Area Type
                </label>
                <div className="inline-flex p-1 bg-surface-container-low border border-outline-variant rounded-lg">
                  {(
                    [
                      { value: "URBAN", label: "Urban" },
                      { value: "RURAL", label: "Rural" },
                      { value: "BOTH", label: "Both" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setAreaType(option.value)}
                      className={`px-4 py-1.5 rounded-md font-label-lg text-label-lg transition-colors ${
                        areaType === option.value
                          ? "bg-primary-container text-on-primary shadow-sm"
                          : "text-on-surface-variant hover:text-on-surface"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Card 2: 2. Issue Categories Assigned to Department */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                2. Issue Categories Assigned to Department
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-md text-label-md shrink-0">
                {categories.length} selected
              </span>
            </div>

            {/* Add Category Row */}
            <div className="flex flex-col sm:flex-row gap-2.5 mb-3">
              <input
                type="text"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCategory();
                  }
                }}
                placeholder="Type an issue category (e.g. Potholes & Road Patching) and press Enter"
                className="flex-1 min-w-0 px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
              />
              <button
                type="button"
                onClick={addCategory}
                className="px-4 py-2 bg-primary-container hover:bg-primary text-on-primary rounded-lg font-label-lg text-label-lg transition-colors shrink-0"
              >
                + Add Chip
              </button>
            </div>

            {/* Active Chips Container */}
            <div className="w-full min-h-[52px] px-3.5 py-2.5 bg-surface-container-low border border-outline-variant rounded-lg flex flex-wrap items-center gap-2">
              {categories.length === 0 ? (
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  No categories added yet. Add or pick below.
                </span>
              ) : (
                categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/70 text-primary font-label-md text-label-md"
                  >
                    {cat}
                    <button
                      type="button"
                      aria-label={`Remove ${cat}`}
                      onClick={() => removeCategory(cat)}
                      className="hover:text-on-primary-fixed focus:outline-none"
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
            {suggestedIssues.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="font-label-md text-label-md text-on-surface-variant">
                  Quick add ({deptCode}):
                </span>
                {suggestedIssues.map((item) => {
                  const alreadyAdded = categories.some(
                    (c) => c.toLowerCase() === item.issueName.toLowerCase()
                  );
                  return (
                    <button
                      key={item.issueCode}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() =>
                        setCategories((prev) =>
                          prev.includes(item.issueName) ? prev : [...prev, item.issueName]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full border font-label-md text-label-md transition-colors ${
                        alreadyAdded
                          ? "bg-primary-fixed/40 border-primary-container/30 text-primary opacity-60 cursor-default"
                          : "bg-surface-container-lowest border-outline-variant text-on-surface hover:border-primary-container"
                      }`}
                    >
                      + {item.issueName}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Card 3: 3. Department Head Details */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-5">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                3. Department Head Details
              </h2>
              <span className="font-label-mono text-label-mono text-on-surface-variant shrink-0">
                VERIFICATION REQUIRED
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Full Name */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Enter official full name"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Designation */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Designation
                </label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Superintending Engineer / Dept Head"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Government Employee / AIS ID */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Government Employee / AIS ID
                </label>
                <input
                  type="text"
                  value={aisId}
                  onChange={(e) => setAisId(e.target.value)}
                  placeholder="e.g. MH-AIS-2024-XXXX"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-label-mono text-label-mono text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Mobile Number */}
              <div>
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 XXXXX XXXXX"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              {/* Official Email */}
              <div className="md:col-span-2">
                <label className="block font-label-lg text-label-lg text-on-surface mb-1.5">
                  Official Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => handleEmailChange(e.target.value)}
                  placeholder="officer@gov.in or pd.weh@nhai.org"
                  className={`w-full px-3 py-2 bg-surface-container-lowest border rounded-lg font-body-md text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 ${
                    emailWarning
                      ? "border-error focus:border-error focus:ring-error-container"
                      : "border-outline-variant focus:border-primary-container focus:ring-primary-fixed"
                  }`}
                />
                {emailWarning ? (
                  <p className="font-body-sm text-body-sm text-error mt-1.5">
                    {emailWarning}
                  </p>
                ) : (
                  <p className="font-body-sm text-body-sm text-on-surface-variant mt-1.5">
                    Accepts .gov.in, .nic.in, and allowlisted utility domains (e.g. nhai.org).
                    Blocks consumer domains like gmail.com.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Subtle Ice-Blue Info Banner */}
          <div className="flex items-start gap-3 p-4 rounded-xl bg-primary-fixed/50 border border-primary-fixed-dim text-on-primary-fixed-variant">
            <span
              className="material-symbols-outlined text-primary-container shrink-0 mt-0.5"
              style={{ fontSize: 20, fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20" }}
            >
              auto_awesome
            </span>
            <p className="font-body-md text-body-md">
              <span className="font-label-lg text-label-lg">Autonomous triage enabled:</span>{" "}
              Agentic AI automatically manages issue flagging, social media escalations, and proof
              verification for this department.
            </p>
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 pb-8">
            <button
              type="button"
              onClick={() => navigate("/admin/departments")}
              className="px-4 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-label-lg text-label-lg text-on-surface hover:bg-surface-container-low transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-primary-container text-on-primary rounded-lg font-label-lg text-label-lg hover:bg-primary transition-colors shadow-sm disabled:opacity-60"
            >
              {submitting ? "Creating..." : "Create Department & Send Invite"}
            </button>
          </div>
        </form>
      </main>
    </AdminStitchLayout>
  );
}
