import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Database,
  Building2,
  Calendar,
  Bell,
  Flag,
  History,
  BarChart3,
  Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  FIRESTORE_PRICING_URL,
  FIRESTORE_UPGRADE_URL,
  isQuotaExceededError,
  isReadQuotaExhausted,
} from '../lib/firebase.ts';
import { COUNSELLING_SYSTEMS, INDIAN_STATES_AND_UTS } from '../config/systems/registry.ts';
import {
  adminResolveDataReport,
  adminRollbackImportBatch,
  adminSeedDemoCatalogToFirestore,
  adminUpsertInstitution,
  adminUpsertNotice,
  adminUpsertSchedule,
  fetchAdminDashboardData,
  makeSafeId,
} from '../lib/firestoreService.ts';
import {
  SEED_CONTENT_ITEMS,
  SEED_CUTOFFS,
  SEED_INSTITUTIONS,
  SEED_NOTICES,
  SEED_PROGRAMMES,
  SEED_SCHEDULES,
} from '../data/demoSeed.ts';
import { CsvImportWorkbench } from '../components/CsvImportWorkbench.tsx';
import {
  AdminConsoleTab,
  AdminOverviewAnalytics,
} from '../components/AdminOverviewAnalytics.tsx';
import {
  AuditLog,
  DataReport,
  ImportLog,
  Institution,
  InstitutionType,
  NoticeItem,
  PublishStatus,
  ScheduleItem,
  UsageMetric,
  UserRegistrationRecord,
  VerificationStatus,
} from '../types/domain.ts';
import { usePageSeo } from '../lib/seo.ts';

type AdminTab = AdminConsoleTab;

export const AdminPage: React.FC = () => {
  const {
    user,
    authLoading,
    isAdmin,
    institutions,
    programmes,
    cutoffs,
    schedules,
    notices,
    quotaExhausted,
    refreshCatalog,
    retryCloudSync,
    showToast,
  } = useApp();

  usePageSeo({
    title: 'Admin Console | Famral Navigator',
    description: 'Internal Famral Navigator administration, versioned CSV imports, and verification queue.',
    canonicalPath: '/admin',
    noIndex: true,
  });

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [reports, setReports] = useState<DataReport[]>([]);
  const [importLogs, setImportLogs] = useState<ImportLog[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [usageMetrics, setUsageMetrics] = useState<UsageMetric[]>([]);
  const [userRegistrations, setUserRegistrations] = useState<UserRegistrationRecord[]>([]);
  const [seeding, setSeeding] = useState(false);

  // New Institution Form
  const [newInstName, setNewInstName] = useState('');
  const [newInstShort, setNewInstShort] = useState('');
  const [newInstType, setNewInstType] = useState<InstitutionType>('NIT');
  const [newInstState, setNewInstState] = useState('Uttar Pradesh');
  const [newInstCity, setNewInstCity] = useState('');
  const [newInstSource, setNewInstSource] = useState('Official JoSAA Participating Institutes List');
  const [newInstIsDemo, setNewInstIsDemo] = useState(false);

  // New Schedule / Notice Forms
  const [schedSystem, setSchedSystem] = useState('josaa');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedPhase, setSchedPhase] = useState('Round 1');
  const [schedStart, setSchedStart] = useState('2026-06-15');
  const [schedEnd, setSchedEnd] = useState('2026-06-20');
  const [schedSource, setSchedSource] = useState('Official JoSAA Schedule');
  const [schedUrl, setSchedUrl] = useState('https://josaa.nic.in');

  const [noticeSystem, setNoticeSystem] = useState('josaa');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeSummary, setNoticeSummary] = useState('');
  const [noticeSource, setNoticeSource] = useState('Official JoSAA Notice');
  const [noticeUrl, setNoticeUrl] = useState('https://josaa.nic.in');

  // Report Note Drafts
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    if (isReadQuotaExhausted()) {
      setLoadingAdminData(false);
      return;
    }
    setLoadingAdminData(true);
    try {
      const data = await fetchAdminDashboardData();
      setReports(data.reports);
      setImportLogs(data.importLogs);
      setAuditLogs(data.auditLogs);
      setUsageMetrics(data.usageMetrics);
      setUserRegistrations(data.userRegistrations);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        // Handled cleanly via the Firestore quota notice banner
        return;
      }
      console.error('Admin data load failed:', err);
      showToast('Failed to load admin logs. Ensure Firestore rules are deployed.');
    } finally {
      setLoadingAdminData(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    if (isAdmin && !quotaExhausted.read) {
      void loadAdminData();
    }
  }, [isAdmin, quotaExhausted.read, loadAdminData]);

  // Auth / RBAC Gate
  if (authLoading) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-600">
        Verifying administrator permissions...
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-20">
        <div className="app-panel rounded-[8px] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6 text-rose-700" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900">403 — Access Denied</h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            The Famral Navigator Admin Console is strictly role-gated. Both the UI and Firestore
            security rules block non-admin accounts from accessing administrative datasets, imports,
            or audit logs.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            {!user ? (
              <Link
                to="/login"
                state={{ from: '/admin' }}
                className="h-9 inline-flex items-center px-4 text-xs font-semibold saas-btn-primary rounded-lg transition-all"
              >
                Sign in with Admin Account
              </Link>
            ) : (
              <Link
                to="/"
                className="h-9 inline-flex items-center px-4 text-xs font-semibold saas-btn-dark rounded-lg transition-all"
              >
                Return to Dashboard
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const actor = { uid: user.uid, email: user.email ?? 'admin@navigator.famral.com' };

  const handleAdminActionError = (err: unknown, fallbackMessage: string) => {
    if (isQuotaExceededError(err)) {
      showToast(
        'Firestore free-tier daily quota reached. Quota resets tomorrow or upgrade the database in Firebase Console.'
      );
      return;
    }
    console.error(err);
    showToast(fallbackMessage);
  };

  const handleSeedDemoCatalog = async () => {
    setSeeding(true);
    try {
      const count = await adminSeedDemoCatalogToFirestore({
        institutions: SEED_INSTITUTIONS,
        programmes: SEED_PROGRAMMES,
        cutoffs: SEED_CUTOFFS,
        schedules: SEED_SCHEDULES,
        notices: SEED_NOTICES,
        contentItems: SEED_CONTENT_ITEMS,
        actor,
      });
      showToast(`Synced ${count} counselling schedule, notice, and guide documents to Firestore.`);
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to sync catalog metadata to Firestore.');
    } finally {
      setSeeding(false);
    }
  };

  const handleRollbackBatch = async (log: ImportLog) => {
    try {
      const archived = await adminRollbackImportBatch(log, actor);
      showToast(`Rolled back batch ${log.batchId} (${archived} records archived).`);
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Rollback failed.');
    }
  };

  const handleCreateInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInstName.trim() || !newInstShort.trim() || !newInstCity.trim()) {
      showToast('Institution name, short name, and city are required.');
      return;
    }
    const slug = newInstShort
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const inst: Institution = {
      id: makeSafeId('inst'),
      slug: slug || makeSafeId('college'),
      name: newInstName.trim(),
      shortName: newInstShort.trim(),
      type: newInstType,
      state: newInstState,
      city: newInstCity.trim(),
      systems: ['josaa', 'csab'],
      feeRangeNote: 'Not available — verify on official institute portal',
      sourceName: newInstSource.trim() || 'Admin Entry',
      academicYear: 2025,
      isDemo: newInstIsDemo,
      status: 'published',
      verificationStatus: newInstIsDemo ? 'unverified' : 'verified',
      verifiedAt: new Date().toISOString().slice(0, 10),
    };
    try {
      await adminUpsertInstitution(inst, actor);
      setNewInstName('');
      setNewInstShort('');
      setNewInstCity('');
      showToast(`Added ${inst.shortName} to Firestore.`);
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to save institution.');
    }
  };

  const handleUpdateInstStatus = async (
    inst: Institution,
    status: PublishStatus,
    verificationStatus: VerificationStatus
  ) => {
    try {
      await adminUpsertInstitution(
        { ...inst, status, verificationStatus, verifiedAt: new Date().toISOString().slice(0, 10) },
        actor
      );
      showToast(`Updated ${inst.shortName} (${status} / ${verificationStatus}).`);
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to update institution status.');
    }
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim()) return;
    const item: ScheduleItem = {
      id: makeSafeId('sched'),
      systemCode: schedSystem,
      academicYear: Number(schedStart.slice(0, 4)) || 2026,
      title: schedTitle.trim(),
      phase: schedPhase.trim() || 'Counselling Phase',
      startDate: schedStart,
      endDate: schedEnd,
      description: `Admin-verified schedule entry for ${schedSystem.toUpperCase()}.`,
      sourceName: schedSource.trim() || 'Official Portal',
      sourceUrl: schedUrl.trim(),
      isOutdated: false,
      isDemo: false,
      verifiedAt: new Date().toISOString().slice(0, 10),
    };
    try {
      await adminUpsertSchedule(item, actor);
      setSchedTitle('');
      showToast('Schedule date saved.');
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to save schedule date.');
    }
  };

  const handleAddNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeSummary.trim()) return;
    const item: NoticeItem = {
      id: makeSafeId('notice'),
      systemCode: noticeSystem,
      academicYear: new Date().getFullYear(),
      title: noticeTitle.trim(),
      summary: noticeSummary.trim(),
      publishedDate: new Date().toISOString().slice(0, 10),
      sourceName: noticeSource.trim() || 'Official Notice',
      sourceUrl: noticeUrl.trim(),
      isOutdated: false,
      isDemo: false,
      verifiedAt: new Date().toISOString().slice(0, 10),
    };
    try {
      await adminUpsertNotice(item, actor);
      setNoticeTitle('');
      setNoticeSummary('');
      showToast('Notice published.');
      await refreshCatalog(true, true);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to publish notice.');
    }
  };

  const handleResolveReport = async (rep: DataReport, status: DataReport['status']) => {
    try {
      await adminResolveDataReport(rep.id, status, reportNotes[rep.id] ?? '', actor);
      showToast(`Marked report as ${status}.`);
      await loadAdminData();
    } catch (err) {
      handleAdminActionError(err, 'Failed to update report status.');
    }
  };

  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const anyQuotaExhausted = quotaExhausted.read || quotaExhausted.write;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="w-4 h-4" />
            Admin Authenticated · {user.email}
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Famral Navigator Admin Console
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding || quotaExhausted.write}
            onClick={() => void handleSeedDemoCatalog()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold saas-btn-dark disabled:opacity-60 rounded-lg transition-all whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Syncing Firestore...' : 'Sync Schedules & Guides to Firestore'}
          </button>
          <button
            type="button"
            onClick={() => {
              void retryCloudSync().then(() => loadAdminData());
            }}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.03)] rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
        </div>
      </div>

      {/* Firestore Free-Tier Daily Quota Alert */}
      {anyQuotaExhausted && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-amber-950">
              <div className="font-semibold">
                Firestore free-tier daily{' '}
                {quotaExhausted.read && quotaExhausted.write
                  ? 'read & write'
                  : quotaExhausted.read
                    ? 'read'
                    : 'write'}{' '}
                quota exceeded
              </div>
              <p className="text-amber-900/90 leading-relaxed">
                This database has hit its daily free-tier limit. Quota resets automatically the next
                day. All locally bundled verified JoSAA 2022–2026 cutoffs, college profiles,
                and CSV validation tools continue working normally, while cloud audit logs and
                Firestore writes are paused.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium">
                <a
                  href={FIRESTORE_UPGRADE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0067C0] hover:underline"
                >
                  Open Firebase Console Upgrade Dialog
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={FIRESTORE_PRICING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-amber-900 hover:underline"
                >
                  View Spark / Enterprise Quota Limits
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void retryCloudSync().then(() => loadAdminData())}
            className="shrink-0 self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Sync
          </button>
        </div>
      )}

      {/* Admin Navigation Tabs */}
      <div className="app-segmented flex-wrap text-xs sm:text-[13px]">
        {[
          { id: 'overview', label: 'Overview & Analytics', icon: BarChart3 },
          { id: 'import', label: 'CSV Import Pipeline', icon: Upload },
          { id: 'institutions', label: `Colleges (${institutions.length})`, icon: Building2 },
          { id: 'counselling', label: 'Dates & Notices', icon: Calendar },
          { id: 'reports', label: `Error Reports (${openReportsCount} open)`, icon: Flag },
          { id: 'audit', label: `Audit Log (${auditLogs.length})`, icon: History },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as AdminTab)}
              className={`px-3 py-2 rounded-[7px] inline-flex items-center gap-1.5 font-medium transition-all whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Analytics */}
      {tab === 'overview' && (
        <AdminOverviewAnalytics
          institutions={institutions}
          programmes={programmes}
          cutoffs={cutoffs}
          schedules={schedules}
          notices={notices}
          reports={reports}
          importLogs={importLogs}
          auditLogs={auditLogs}
          usageMetrics={usageMetrics}
          userRegistrations={userRegistrations}
          quotaExhausted={quotaExhausted}
          loadingAdminData={loadingAdminData}
          onNavigateTab={setTab}
        />
      )}

      {/* TAB 2: Multi-Step CSV Import Pipeline */}
      {tab === 'import' && (
        <CsvImportWorkbench
          institutions={institutions}
          programmes={programmes}
          cutoffs={cutoffs}
          importLogs={importLogs}
          actor={actor}
          onImportSuccess={async () => {
            await refreshCatalog(true, true);
            await loadAdminData();
          }}
          onRollbackBatch={handleRollbackBatch}
          onNavigateToColleges={() => setTab('institutions')}
          showToast={showToast}
        />
      )}

      {/* TAB 3: Institutions CRUD & Verification */}
      {tab === 'institutions' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateInstitution}
            className="app-panel rounded-[8px] p-6 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0067C0]" /> Add Participating Institution
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newInstName}
                onChange={(e) => setNewInstName(e.target.value)}
                placeholder="Full official institute name"
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
              />
              <input
                type="text"
                required
                value={newInstShort}
                onChange={(e) => setNewInstShort(e.target.value)}
                placeholder="Short name (e.g., NIT Rourkela)"
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
              />
              <select
                value={newInstType}
                onChange={(e) => setNewInstType(e.target.value as InstitutionType)}
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg bg-white"
              >
                {['IIT', 'NIT', 'IIIT', 'GFTI', 'Central University'].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <select
                value={newInstState}
                onChange={(e) => setNewInstState(e.target.value)}
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg bg-white"
              >
                {INDIAN_STATES_AND_UTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <input
                type="text"
                required
                value={newInstCity}
                onChange={(e) => setNewInstCity(e.target.value)}
                placeholder="City"
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
              />
              <input
                type="text"
                value={newInstSource}
                onChange={(e) => setNewInstSource(e.target.value)}
                placeholder="Source name"
                className="h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={newInstIsDemo}
                  onChange={(e) => setNewInstIsDemo(e.target.checked)}
                />
                Flag record as Demo data (isDemo = true)
              </label>
              <button
                type="submit"
                className="h-9 px-4 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] rounded-lg transition-colors"
              >
                Save Institution
              </button>
            </div>
          </form>

          <div className="app-panel rounded-[8px] overflow-hidden">
            <div className="overflow-x-auto app-scroll-x">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/75 border-b border-slate-200/80 text-[11.5px] font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Institution</th>
                  <th className="px-4 py-3 font-medium">Type / State</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Verification</th>
                  <th className="px-4 py-3 text-right font-medium">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {institutions.map((inst) => (
                  <tr key={inst.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{inst.name}</div>
                      <div className="text-[11px] text-slate-500">
                        slug: {inst.slug} · {inst.isDemo ? 'Demo' : 'Official'} · Verified: {inst.verifiedAt}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {inst.type} · {inst.city}, {inst.state}
                    </td>
                    <td className="px-4 py-3 font-medium">{inst.status}</td>
                    <td className="px-4 py-3">{inst.verificationStatus}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateInstStatus(
                            inst,
                            inst.status === 'published' ? 'draft' : 'published',
                            inst.verificationStatus
                          )
                        }
                        className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50"
                      >
                        {inst.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdateInstStatus(
                            inst,
                            inst.status,
                            inst.verificationStatus === 'verified' ? 'outdated' : 'verified'
                          )
                        }
                        className="px-2.5 py-1 border border-slate-200 rounded hover:bg-slate-50"
                      >
                        {inst.verificationStatus === 'verified' ? 'Mark Outdated' : 'Mark Verified'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Counselling Schedules & Notices */}
      {tab === 'counselling' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleAddSchedule}
            className="app-panel rounded-[8px] p-6 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0067C0]" /> Publish Counselling Schedule Date
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={schedSystem}
                onChange={(e) => setSchedSystem(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-md bg-white"
              >
                {COUNSELLING_SYSTEMS.map((s) => (
                  <option key={s.code} value={s.code}>{s.shortName}</option>
                ))}
              </select>
              <input
                type="text"
                value={schedPhase}
                onChange={(e) => setSchedPhase(e.target.value)}
                placeholder="Phase (e.g., Round 1)"
                className="px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <input
              type="text"
              required
              value={schedTitle}
              onChange={(e) => setSchedTitle(e.target.value)}
              placeholder="Schedule milestone title"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={schedStart}
                onChange={(e) => setSchedStart(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
              <input
                type="date"
                value={schedEnd}
                onChange={(e) => setSchedEnd(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <input
              type="text"
              value={schedSource}
              onChange={(e) => setSchedSource(e.target.value)}
              placeholder="Source name"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
            <input
              type="url"
              value={schedUrl}
              onChange={(e) => setSchedUrl(e.target.value)}
              placeholder="Official source URL (https://...)"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              className="h-9 px-4 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] rounded-lg transition-colors"
            >
              Publish Schedule Entry ({schedules.length} active)
            </button>
          </form>

          <form
            onSubmit={handleAddNotice}
            className="app-panel rounded-[8px] p-6 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#0067C0]" /> Publish Official Notice Summary
            </h2>
            <select
              value={noticeSystem}
              onChange={(e) => setNoticeSystem(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300/90 rounded-lg bg-white"
            >
              {COUNSELLING_SYSTEMS.map((s) => (
                <option key={s.code} value={s.code}>{s.shortName}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              placeholder="Notice headline"
              className="w-full h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
            />
            <textarea
              rows={3}
              required
              value={noticeSummary}
              onChange={(e) => setNoticeSummary(e.target.value)}
              placeholder="Plain-language summary of the official notice..."
              className="w-full px-3 py-2 text-xs border border-slate-300/90 rounded-lg"
            />
            <input
              type="text"
              value={noticeSource}
              onChange={(e) => setNoticeSource(e.target.value)}
              placeholder="Source name"
              className="w-full h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
            />
            <input
              type="url"
              value={noticeUrl}
              onChange={(e) => setNoticeUrl(e.target.value)}
              placeholder="Official portal URL (https://...)"
              className="w-full h-9 px-3 text-xs border border-slate-300/90 rounded-lg"
            />
            <button
              type="submit"
              className="h-9 px-4 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] rounded-lg transition-colors"
            >
              Publish Notice ({notices.length} active)
            </button>
          </form>
        </div>
      )}

      {/* TAB 6: Error Reports Inbox */}
      {tab === 'reports' && (
        <div className="app-panel rounded-[8px] p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Student Data Error Reports Inbox
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">No student error reports submitted yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {reports.map((rep) => (
                <div key={rep.id} className="py-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-semibold text-[#0B1F3A]">
                      {rep.entityLabel} · <span className="text-slate-500">{rep.issueType}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      Status: {rep.status} · {rep.createdAt?.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{rep.details}</p>
                  <div className="text-[11px] text-slate-500">
                    Submitted by: {rep.reporterEmail || rep.reporterUid}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={reportNotes[rep.id] ?? rep.adminNote ?? ''}
                      onChange={(e) =>
                        setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                      }
                      placeholder="Add resolution note..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-md"
                    />
                    <div className="flex items-center gap-1.5">
                      {(['reviewed', 'resolved', 'dismissed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleResolveReport(rep, st)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-200 hover:bg-slate-50 rounded-md capitalize"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: Audit Log */}
      {tab === 'audit' && (
        <div className="app-panel rounded-[8px] p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Admin Audit Log
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No admin actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto app-scroll-x">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200/80 bg-slate-50/75 text-[11.5px] font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Timestamp</th>
                    <th className="py-2.5 px-3 font-medium">Admin</th>
                    <th className="py-2.5 px-3 font-medium">Action</th>
                    <th className="py-2.5 px-3 font-medium">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {a.createdAt?.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{a.actorEmail}</td>
                      <td className="py-2.5 px-3 font-mono font-medium text-slate-900">{a.action}</td>
                      <td className="py-2.5 px-3 text-slate-600">{a.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
