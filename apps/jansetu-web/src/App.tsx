import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { AnimatePresence, MotionConfig } from "motion/react";
import { CitizenRouteTransition } from "./components/common/MotionPrimitives";
import { AuthModal } from "./components/auth/AuthModal";
import {
  LiveCaptureModal,
  type CaptureModalMode,
} from "./components/camera/LiveCaptureModal";
import {
  RuralOfflineBanner,
  TraceableErrorToast,
} from "./components/common/StatusBadge";
import { MobileBottomDock } from "./components/layout/MobileBottomDock";
import { useAuth } from "./hooks/useAuth";
import { useGeolocation } from "./hooks/useGeolocation";
import { useTranslator } from "./i18n/translations";
import { CitizenHomeMapPage } from "./pages/CitizenHomeMapPage";
import { IssueDetailPage } from "./pages/IssueDetailPage";
import { MyActivityPage } from "./pages/MyActivityPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { VotePage } from "./pages/VotePage";
import type {
  AuthTokenResponse,
  Locale,
} from "./types/api";

const PublicScoreboardPage = React.lazy(() =>
  import("./pages/PublicScoreboardPage").then((m) => ({
    default: m.PublicScoreboardPage,
  }))
);

export default function App() {
  const location = useLocation();

  const { user, setSession, logout } = useAuth();
  const {
    latitude,
    longitude,
    accuracy,
    isWeakSignal,
    refreshLocation,
    setSimulatedLocation,
  } = useGeolocation(true);

  const [locale, setLocale] = useState<Locale>(() => {
    const saved = localStorage.getItem("jansetu_locale");
    return saved === "hi" || saved === "mr" ? saved : "en";
  });
  const t = useTranslator(locale);

  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [pendingVerifyCount, setPendingVerifyCount] = useState(1);

  const [authOpen, setAuthOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureModalMode>("NEW_ISSUE");
  const [captureTargetId, setCaptureTargetId] = useState<string | undefined>(
    undefined
  );
  const [captureContext, setCaptureContext] = useState<{
    beforeImageUrl?: string;
    category?: string;
    lat?: number;
    lng?: number;
  }>({});

  const [toastError, setToastError] = useState<{
    message: string;
    code?: string;
    correlationId?: string;
  } | null>(null);

  useEffect(() => {
    const onExpired = () => {
      setCaptureOpen(false);
      setAuthReason("Session expired. Please sign in with your +91 mobile number.");
      setAuthOpen(true);
    };
    window.addEventListener("jansetu-auth-expired", onExpired);
    return () => window.removeEventListener("jansetu-auth-expired", onExpired);
  }, []);

  useEffect(() => {
    localStorage.setItem("jansetu_locale", locale);
  }, [locale]);

  useEffect(() => {
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const showApiError = useCallback(
    (message: string, code?: string, correlationId?: string) => {
      setToastError({ message, code, correlationId });
    },
    []
  );

  const openAuthModal = useCallback(
    (
      reason?: string,
      _tab: "CITIZEN" | "OFFICER" | "ADMIN" = "CITIZEN",
      onAfterAuth?: () => void
    ) => {
      setAuthReason(reason ?? null);
      pendingActionRef.current = onAfterAuth ?? null;
      setAuthOpen(true);
    },
    []
  );

  const handleAuthenticated = (
    payload: AuthTokenResponse,
    phoneMasked?: string
  ) => {
    setSession(payload, phoneMasked);
    const nextAction = pendingActionRef.current;
    pendingActionRef.current = null;
    if (nextAction) nextAction();
  };

  const openNewReportFlow = useCallback(() => {
    const launch = () => {
      setCaptureMode("NEW_ISSUE");
      setCaptureTargetId(undefined);
      setCaptureOpen(true);
    };
    if (!user) {
      openAuthModal(
        "Verify your +91 mobile number (SHA-256 hashed) to submit a live civic report.",
        "CITIZEN",
        launch
      );
      return;
    }
    launch();
  }, [user, openAuthModal]);

  const openAddEvidenceFlow = useCallback(
    (
      semanticId: string,
      ctx?: { beforeImageUrl?: string; category?: string; lat?: number; lng?: number }
    ) => {
      const launch = () => {
        setCaptureMode(ctx?.beforeImageUrl ? "REOPEN_PROOF" : "ADD_EVIDENCE");
        setCaptureTargetId(semanticId);
        setCaptureContext(ctx ?? {});
        setCaptureOpen(true);
      };
      if (!user) {
        openAuthModal(
          "Verify your +91 mobile number to attach live camera evidence.",
          "CITIZEN",
          launch
        );
        return;
      }
      launch();
    },
    [user, openAuthModal]
  );

  const navType = useNavigationType();
  const direction: 1 | -1 = navType === "POP" ? -1 : 1;

  // Show bottom 5-tab navigation on Stitch mobile_tab routes
  const showBottomDock =
    location.pathname === "/" ||
    location.pathname === "/activity" ||
    location.pathname === "/notifications";

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <RuralOfflineBanner visible={offline} text={t("noNetworkToast")} />

      <Suspense
        fallback={
          <div className="min-h-[100dvh] flex items-center justify-center bg-canvas">
            <div className="px-5 py-3 rounded-xl bg-card border border-line shadow-sm text-xs font-semibold text-civic animate-pulse">
              Loading JanSetu...
            </div>
          </div>
        }
      >
        <AnimatePresence mode="wait" initial={false}>
          <CitizenRouteTransition
            key={location.pathname}
            routeKey={location.pathname}
            direction={direction}
            isSiblingTab={showBottomDock}
          >
            <Routes location={location}>
          <Route
            path="/"
            element={
              <CitizenHomeMapPage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                userLat={latitude}
                userLng={longitude}
                gpsAccuracy={accuracy}
                isWeakSignal={isWeakSignal}
                onRecenterGps={refreshLocation}
                onSimulateRegion={setSimulatedLocation}
                onOpenAuth={(reason, tab) => openAuthModal(reason, tab)}
                onOpenNewReport={openNewReportFlow}
                onApiError={showApiError}
                refreshSignal={refreshSignal}
                onPinsCountUpdate={setPendingVerifyCount}
              />
            }
          />
          <Route
            path="/issue/:semanticId"
            element={
              <IssueDetailPage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                onOpenAuth={(reason, tab) => openAuthModal(reason, tab)}
                onOpenAddEvidence={openAddEvidenceFlow}
                onDataChanged={() => setRefreshSignal((s) => s + 1)}
                onApiError={showApiError}
              />
            }
          />
          <Route
            path="/activity"
            element={
              <MyActivityPage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                onOpenAuth={(reason, tab) => openAuthModal(reason, tab)}
                onApiError={showApiError}
                refreshSignal={refreshSignal}
              />
            }
          />
          <Route
            path="/notifications"
            element={
              <NotificationsPage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                onOpenAuth={(reason, tab) => openAuthModal(reason, tab)}
              />
            }
          />
          <Route
            path="/vote/:semanticId"
            element={
              <VotePage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                onRequireCitizenAuth={(reason) =>
                  openAuthModal(reason, "CITIZEN")
                }
                onOpenAttachBrokenPhoto={openAddEvidenceFlow}
                onOpenAuth={() => openAuthModal(undefined, "CITIZEN")}
                onDataChanged={() => setRefreshSignal((s) => s + 1)}
                onApiError={showApiError}
              />
            }
          />
          <Route
            path="/dashboard"
            element={
              <PublicScoreboardPage
                locale={locale}
                onLocaleChange={setLocale}
                user={user}
                onOpenAuth={(reason, tab) => openAuthModal(reason, tab)}
                onApiError={showApiError}
              />
            }
          />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </CitizenRouteTransition>
        </AnimatePresence>
      </Suspense>

      {showBottomDock && (
        <MobileBottomDock
          locale={locale}
          pendingVerifyCount={pendingVerifyCount}
          user={user}
          onOpenReportCamera={openNewReportFlow}
          onOpenProfileMenu={() => openAuthModal(undefined, "CITIZEN")}
        />
      )}

      <AuthModal
        open={authOpen}
        locale={locale}
        currentUser={user}
        reasonBanner={authReason}
        onLocaleChange={setLocale}
        onClose={() => setAuthOpen(false)}
        onLogout={() => {
          logout();
          setAuthOpen(false);
        }}
        onAuthenticated={handleAuthenticated}
      />

      <LiveCaptureModal
        open={captureOpen}
        mode={captureMode}
        locale={locale}
        initialLat={latitude}
        initialLng={longitude}
        gpsAccuracy={accuracy}
        targetSemanticId={captureTargetId}
        targetBeforeImageUrl={captureContext.beforeImageUrl}
        targetIssueLat={captureContext.lat}
        targetIssueLng={captureContext.lng}
        targetIssueCategory={captureContext.category}
        onClose={() => setCaptureOpen(false)}
        onIssueCreated={() => setRefreshSignal((s) => s + 1)}
        onEvidenceAdded={() => setRefreshSignal((s) => s + 1)}
      />

      {toastError && (
        <TraceableErrorToast
          message={toastError.message}
          code={toastError.code}
          correlationId={toastError.correlationId}
          onDismiss={() => setToastError(null)}
        />
      )}
    </div>
    </MotionConfig>
  );
}
