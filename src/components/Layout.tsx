import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronRight,
  Compass,
  ExternalLink,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { FIRESTORE_PRICING_URL, FIRESTORE_UPGRADE_URL } from '../lib/firebase.ts';
import { PWAInstallButton, OfflineIndicator } from './PWAInstallButton.tsx';
import { ReportErrorModal } from './ReportErrorModal.tsx';
import { CommandPalette } from './CommandPalette.tsx';
import {
  FluentAdminIcon,
  FluentChoicesIcon,
  FluentCompareIcon,
  FluentCutoffsIcon,
  FluentDashboardIcon,
  FluentIconProps,
  FluentPaneToggleIcon,
  FluentPredictorIcon,
} from './FluentNavIcons.tsx';

interface SidebarNavItem {
  to: string;
  label: string;
  hint: string;
  icon: React.ComponentType<FluentIconProps>;
  accentText: string;
  accentBar: string;
  accentTileBg: string;
  accentTileActiveBg: string;
  accentCountBg: string;
  end?: boolean;
  count?: number;
}

interface SidebarSection {
  title: string;
  items: SidebarNavItem[];
}

function getRouteMeta(pathname: string): { section: string; title: string } {
  if (pathname === '/' || pathname.startsWith('/dashboard')) return { section: 'Workspace', title: 'Dashboard' };
  if (pathname.startsWith('/predictor')) return { section: 'Workspace', title: 'College Predictor' };
  if (pathname.startsWith('/choice-builder')) return { section: 'Workspace', title: 'Preference List' };
  if (pathname.startsWith('/cutoffs')) return { section: 'Workspace', title: 'Cutoff Explorer' };
  if (pathname.startsWith('/compare')) return { section: 'Workspace', title: 'Compare Colleges' };
  if (pathname.startsWith('/shared/')) return { section: 'Workspace', title: 'Shared Choice List' };
  if (pathname.startsWith('/admin')) return { section: 'Admin', title: 'Admin Console' };
  if (pathname.startsWith('/login')) return { section: 'Account', title: 'Sign In' };
  if (pathname.startsWith('/signup')) return { section: 'Account', title: 'Create Account' };
  return { section: 'Navigator', title: 'Workspace' };
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    profile,
    isAdmin,
    t,
    logout,
    toastMessage,
    choiceLists,
    comparisons,
    quotaExhausted,
    retryCloudSync,
  } = useApp();

  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('famral_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  const totalChoiceItems = useMemo(
    () => choiceLists.reduce((acc, l) => acc + l.items.length, 0),
    [choiceLists]
  );

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('famral_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setProfileMenuOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const routeMeta = getRouteMeta(location.pathname);

  const sections = useMemo<SidebarSection[]>(() => {
    const base: SidebarSection[] = [
      {
        title: 'Admission Tools',
        items: [
          {
            to: '/',
            label: t('navHome'),
            hint: 'Overview & saved lists',
            icon: FluentDashboardIcon,
            accentText: 'text-[#0067C0]',
            accentBar: 'bg-[#0067C0]',
            accentTileBg: 'bg-sky-50/90 group-hover:bg-sky-100/90',
            accentTileActiveBg: 'bg-sky-100/95 ring-1 ring-sky-200/80',
            accentCountBg: 'bg-sky-100 text-[#0067C0]',
            end: true,
          },
          {
            to: '/predictor',
            label: t('navPredictor'),
            hint: 'Match colleges by rank',
            icon: FluentPredictorIcon,
            accentText: 'text-teal-600',
            accentBar: 'bg-teal-600',
            accentTileBg: 'bg-teal-50/90 group-hover:bg-teal-100/90',
            accentTileActiveBg: 'bg-teal-100/95 ring-1 ring-teal-200/80',
            accentCountBg: 'bg-teal-100 text-teal-700',
          },
          {
            to: '/choice-builder',
            label: t('navChoiceBuilder'),
            hint: 'Order & export choices',
            icon: FluentChoicesIcon,
            accentText: 'text-indigo-600',
            accentBar: 'bg-indigo-600',
            accentTileBg: 'bg-indigo-50/90 group-hover:bg-indigo-100/90',
            accentTileActiveBg: 'bg-indigo-100/95 ring-1 ring-indigo-200/80',
            accentCountBg: 'bg-indigo-100 text-indigo-700',
            count: user && totalChoiceItems > 0 ? totalChoiceItems : undefined,
          },
          {
            to: '/cutoffs',
            label: t('navCutoffs'),
            hint: '2022–2026 rank trends',
            icon: FluentCutoffsIcon,
            accentText: 'text-amber-600',
            accentBar: 'bg-amber-600',
            accentTileBg: 'bg-amber-50/90 group-hover:bg-amber-100/90',
            accentTileActiveBg: 'bg-amber-100/95 ring-1 ring-amber-200/80',
            accentCountBg: 'bg-amber-100 text-amber-700',
          },
          {
            to: '/compare',
            label: t('navCompare'),
            hint: 'Side-by-side matrix',
            icon: FluentCompareIcon,
            accentText: 'text-rose-600',
            accentBar: 'bg-rose-600',
            accentTileBg: 'bg-rose-50/90 group-hover:bg-rose-100/90',
            accentTileActiveBg: 'bg-rose-100/95 ring-1 ring-rose-200/80',
            accentCountBg: 'bg-rose-100 text-rose-700',
            count: comparisons.length > 0 ? comparisons.length : undefined,
          },
        ],
      },
    ];

    if (isAdmin) {
      base.push({
        title: 'Administration',
        items: [
          {
            to: '/admin',
            label: t('navAdmin'),
            hint: 'Datasets & moderation',
            icon: FluentAdminIcon,
            accentText: 'text-violet-600',
            accentBar: 'bg-violet-600',
            accentTileBg: 'bg-violet-50/90 group-hover:bg-violet-100/90',
            accentTileActiveBg: 'bg-violet-100/95 ring-1 ring-violet-200/80',
            accentCountBg: 'bg-violet-100 text-violet-700',
          },
        ],
      });
    }

    return base;
  }, [t, isAdmin, user, totalChoiceItems, comparisons.length]);

  const userDisplayName =
    profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Student';
  const userInitials = userDisplayName
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const renderSidebarNav = (isCompact: boolean, onItemClick?: () => void) => (
    <nav
      aria-label="Workspace Navigation"
      className="flex-1 overflow-y-auto app-sidebar-scroll py-2.5 px-2.5 space-y-4"
    >
      {/* Quick-Launch Primary Action */}
      <div className="px-0.5">
        <Link
          to={user ? '/choice-builder?step=details' : '/login'}
          state={user ? undefined : { from: '/choice-builder?step=details' }}
          onClick={onItemClick}
          title={isCompact ? 'New JoSAA Choice List' : undefined}
          aria-label="Create new JoSAA Choice List"
          className={`group flex items-center ${
            isCompact ? 'justify-center w-10 h-10 mx-auto px-0' : 'justify-between px-3 h-9 w-full'
          } rounded-[8px] saas-btn-primary text-xs font-semibold transition-all duration-150 active:scale-[0.99]`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {!isCompact && <span className="truncate">New Choice List</span>}
          </span>
          {!isCompact && (
            <ChevronRight
              className="w-3.5 h-3.5 opacity-75 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          )}
        </Link>
      </div>

      {sections.map((section, sectionIdx) => (
        <div
          key={section.title}
          className={`space-y-1 ${sectionIdx > 0 ? 'pt-3 border-t border-black/[0.06]' : ''}`}
        >
          {!isCompact && (
            <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              {section.title}
            </div>
          )}
          {section.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onItemClick}
                title={isCompact ? `${item.label} — ${item.hint}` : undefined}
                aria-label={isCompact ? item.label : undefined}
                className={({ isActive }) =>
                  `group relative flex items-center ${
                    isCompact
                      ? 'justify-center w-10 h-10 mx-auto px-0 rounded-[8px]'
                      : 'justify-between pl-2.5 pr-2.5 py-2 rounded-[8px]'
                  } transition-all duration-150 ${
                    isActive
                      ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.07)] ring-1 ring-black/[0.06]'
                      : 'text-slate-700 hover:bg-white/70 hover:text-slate-950 active:bg-white/90'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {/* Signature Fluent 2 active vertical selection bar */}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full ${item.accentBar}`}
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-[6px] flex items-center justify-center shrink-0 transition-colors duration-150 ${
                          isActive ? item.accentTileActiveBg : item.accentTileBg
                        }`}
                      >
                        <Icon
                          active={isActive}
                          className={`w-[16px] h-[16px] transition-colors duration-150 ${item.accentText}`}
                        />
                      </span>
                      {!isCompact && (
                        <span className="min-w-0">
                          <span
                            className={`block text-[13px] leading-tight truncate ${
                              isActive ? 'font-semibold text-slate-950' : 'font-medium text-slate-800'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span className="block text-[10.5px] leading-tight text-slate-500 truncate mt-0.5">
                            {item.hint}
                          </span>
                        </span>
                      )}
                    </span>
                    {!isCompact && item.count !== undefined && (
                      <span
                        className={`font-mono text-[10.5px] tabular-nums shrink-0 px-1.5 py-0.5 rounded-[5px] ${
                          isActive
                            ? `${item.accentCountBg} font-semibold`
                            : 'bg-slate-100/90 text-slate-600'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-transparent text-slate-900">
      {/* Skip to main content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-slate-950 focus:text-white focus:px-4 focus:py-2 focus:rounded-lg text-sm font-medium shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Microsoft Fluent 2 Mica Navigation Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 fluent-mica-sidebar text-slate-700 border-r border-slate-200/80 transition-[width] duration-200 no-print ${
          collapsed ? 'w-[68px]' : 'w-[260px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-[56px] flex items-center shrink-0 border-b border-black/[0.05] ${
            collapsed ? 'justify-center px-2' : 'px-3.5'
          }`}
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 min-w-0 group"
            title="Famral Navigator"
          >
            <span className="w-8 h-8 rounded-[8px] bg-gradient-to-br from-[#0067C0] via-[#0284C7] to-[#4F46E5] text-white flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,103,192,0.32),inset_0_1px_0_rgba(255,255,255,0.28)]">
              <Compass className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            {!collapsed && (
              <span className="min-w-0">
                <span className="block font-display font-bold text-[14px] text-slate-950 tracking-tight truncate leading-tight">
                  Famral Navigator
                </span>
                <span className="block text-[10.5px] font-medium text-slate-500 truncate leading-tight mt-0.5">
                  JoSAA · JEE · CSAB
                </span>
              </span>
            )}
          </Link>
        </div>

        {/* Fluent Sidebar Search Trigger */}
        <div className="px-2.5 pt-2.5 pb-1 shrink-0">
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-10 h-9 mx-auto flex items-center justify-center rounded-[8px] bg-white/80 hover:bg-white border border-black/[0.07] text-slate-600 hover:text-slate-950 transition-colors"
              title="Search colleges, cutoffs (⌘K)"
              aria-label="Open quick search"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full h-9 px-2.5 flex items-center justify-between gap-2 rounded-[8px] bg-white/95 hover:bg-white border border-black/[0.08] border-b-black/[0.18] text-xs text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all"
              aria-label="Open quick search (Command K)"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Search colleges, cutoffs...</span>
              </span>
              <kbd className="font-mono text-[10px] font-medium text-slate-500 bg-slate-100/90 border border-black/[0.07] px-1.5 py-0.5 rounded-[4px] shrink-0">
                ⌘K
              </kbd>
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        {renderSidebarNav(collapsed)}

        {/* Fluent Bottom Footer Dock (PWA Install + Collapse Toggle) */}
        <div className="border-t border-black/[0.06] p-2.5 space-y-2 shrink-0 bg-white/40">
          {!collapsed && (
            <div className="empty:hidden">
              <PWAInstallButton />
            </div>
          )}

          {/* Persistent Footer Navigation Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={toggleCollapsed}
            className={`w-full h-8 flex items-center ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
            } rounded-[6px] text-xs font-medium text-slate-600 hover:text-slate-950 hover:bg-black/[0.045] active:bg-black/[0.06] transition-colors`}
            title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <FluentPaneToggleIcon collapsed={collapsed} className="w-[16px] h-[16px] shrink-0 text-slate-500" />
            {!collapsed && <span className="truncate">Collapse sidebar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Fluent Mica Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print" role="dialog" aria-modal="true" aria-label="App Menu">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[3px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-[284px] max-w-[85vw] fluent-mica-sidebar text-slate-700 h-full flex flex-col border-r border-black/[0.08] shadow-2xl">
            <div className="h-[56px] px-4 flex items-center justify-between shrink-0 border-b border-black/[0.05]">
              <Link to="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-[8px] bg-gradient-to-br from-[#0067C0] via-[#0284C7] to-[#4F46E5] text-white flex items-center justify-center shadow-[0_2px_6px_rgba(0,103,192,0.28)]">
                  <Compass className="w-4 h-4 text-white" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-display font-bold text-[14px] text-slate-950 tracking-tight leading-tight">
                    Famral Navigator
                  </span>
                  <span className="block text-[10.5px] font-medium text-slate-500 leading-tight mt-0.5">
                    JoSAA · JEE · CSAB
                  </span>
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-[6px] text-slate-500 hover:text-slate-950 hover:bg-black/[0.05]"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {renderSidebarNav(false, () => setMobileOpen(false))}

            <div className="border-t border-black/[0.06] p-3 space-y-2.5">
              <div className="empty:hidden">
                <PWAInstallButton />
              </div>

              <div className="pt-1 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                <a
                  href="https://www.famral.com/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="hover:text-slate-900 transition-colors"
                >
                  Privacy
                </a>
                <span>·</span>
                <a
                  href="https://www.famral.com/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="hover:text-slate-900 transition-colors"
                >
                  Terms
                </a>
                <span>·</span>
                <a
                  href="https://www.famral.com/contact"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="hover:text-slate-900 transition-colors"
                >
                  Contact
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right Main App Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Fluent Acrylic 52px Top Bar */}
        <header className="sticky top-0 z-30 h-[52px] fluent-acrylic-bar border-b border-black/[0.06] px-3 sm:px-6 flex items-center justify-between gap-3 no-print">
          {/* Left: Mobile Drawer Toggle + Contextual Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-950 hover:bg-black/[0.05] rounded-[6px] transition-colors"
              aria-label="Open workspace menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <Link to="/" className="lg:hidden flex items-center gap-2 shrink-0">
              <span className="w-7 h-7 rounded-[7px] bg-[#0067C0] text-white flex items-center justify-center shadow-xs">
                <Compass className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              </span>
            </Link>

            <div className="flex items-center gap-1.5 text-[13px] min-w-0">
              <span className="hidden sm:inline text-slate-500 font-medium truncate">
                {routeMeta.section}
              </span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-display font-semibold text-slate-950 tracking-tight truncate">
                {routeMeta.title}
              </span>
            </div>
          </div>

          {/* Right: Mobile Search + Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="lg:hidden w-8.5 h-8.5 flex items-center justify-center rounded-[6px] border border-black/[0.08] border-b-black/[0.16] bg-white/90 text-slate-600 hover:bg-white"
              aria-label="Search colleges and tools"
            >
              <Search className="w-4 h-4" />
            </button>

            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                title={userDisplayName}
                aria-label={`Account menu (${userDisplayName})`}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                className="w-8.5 h-8.5 inline-flex items-center justify-center rounded-full bg-gradient-to-br from-[#0067C0] to-[#0D9488] text-white shadow-[0_2px_6px_rgba(0,103,192,0.28)] hover:brightness-105 active:scale-[0.97] transition-all shrink-0 cursor-pointer"
              >
                <User className="w-4 h-4" aria-hidden="true" />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2 w-56 rounded-[10px] bg-white/98 backdrop-blur-xl border border-black/[0.08] shadow-[0_12px_32px_rgba(15,23,42,0.14)] py-1.5 z-50"
                >
                  <div className="px-3 py-2 border-b border-black/[0.06] flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0067C0] to-[#0D9488] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                      {userInitials}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate leading-tight">
                        {userDisplayName}
                      </p>
                      {user?.email && (
                        <p className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">
                          {user.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-1 space-y-0.5">
                    <Link
                      to="/#profile-settings"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        document
                          .getElementById('profile-settings')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[6px] text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100/80 transition-colors"
                    >
                      <User className="w-3.5 h-3.5 text-[#0067C0] shrink-0" aria-hidden="true" />
                      <span>Profile</span>
                    </Link>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void logout();
                      }}
                      className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[6px] text-xs font-medium text-rose-700 hover:bg-rose-50 transition-colors text-left cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Canvas */}
        <main id="main-content" className="flex-1 flex flex-col pb-16 lg:pb-0">
          {(quotaExhausted.read || quotaExhausted.write) &&
            !quotaBannerDismissed &&
            !location.pathname.startsWith('/admin') && (
              <div
                role="alert"
                className="bg-amber-50/90 border-b border-amber-200/80 px-4 sm:px-6 py-2.5 text-xs text-amber-950 no-print"
              >
                <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Cloud sync paused (Firestore free-tier daily quota reached; resets tomorrow).
                      All verified JoSAA 2022–2026 cutoffs and predictor tools remain available locally.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {isAdmin && (
                      <>
                        <a
                          href={FIRESTORE_UPGRADE_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#0067C0] hover:underline"
                        >
                          Upgrade DB
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={FIRESTORE_PRICING_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-amber-900 hover:underline"
                        >
                          Quota Info
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void retryCloudSync()}
                      className="inline-flex items-center gap-1 font-semibold text-amber-950 hover:underline"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuotaBannerDismissed(true)}
                      aria-label="Dismiss quota notice"
                      className="p-0.5 rounded text-amber-800 hover:bg-amber-200/60"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          <div className="flex-1">{children}</div>

          {/* Quiet App Attribution Strip */}
          <footer className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 pt-5 pb-6 mt-10 border-t border-black/[0.06] text-[11.5px] text-slate-500 flex flex-wrap items-center justify-between gap-3 no-print">
            <span>
              Famral Navigator · Independent planning workspace (not affiliated with JoSAA, CSAB, NTA, or IITs). Historical comparisons only.
            </span>
            <div className="flex items-center gap-3 text-slate-500 font-medium">
              <a
                href="https://www.famral.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-900 transition-colors"
              >
                Privacy
              </a>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <a
                href="https://www.famral.com/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-900 transition-colors"
              >
                Terms
              </a>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <a
                href="https://www.famral.com/contact"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-slate-900 transition-colors"
              >
                Contact
              </a>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Native-Style Fluent Bottom Tab Bar */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-15 bg-[#F7F9FC]/95 backdrop-blur-xl border-t border-black/[0.07] shadow-[0_-4px_16px_rgba(0,0,0,0.04)] grid grid-cols-5 no-print"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
              isActive ? 'text-[#0067C0] font-semibold' : 'text-slate-500'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-0 inset-x-5 h-[2.5px] rounded-b-full bg-[#0067C0]" />}
              <FluentDashboardIcon active={isActive} className="w-[18px] h-[18px]" />
              <span>Dashboard</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/predictor"
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
              isActive ? 'text-teal-600 font-semibold' : 'text-slate-500'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-0 inset-x-5 h-[2.5px] rounded-b-full bg-teal-600" />}
              <FluentPredictorIcon active={isActive} className="w-[18px] h-[18px]" />
              <span>Predictor</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/choice-builder"
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
              isActive ? 'text-indigo-600 font-semibold' : 'text-slate-500'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-0 inset-x-5 h-[2.5px] rounded-b-full bg-indigo-600" />}
              <FluentChoicesIcon active={isActive} className="w-[18px] h-[18px]" />
              <span>Choices</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/cutoffs"
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
              isActive ? 'text-amber-600 font-semibold' : 'text-slate-500'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-0 inset-x-5 h-[2.5px] rounded-b-full bg-amber-600" />}
              <FluentCutoffsIcon active={isActive} className="w-[18px] h-[18px]" />
              <span>Cutoffs</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/compare"
          className={({ isActive }) =>
            `relative flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
              isActive ? 'text-rose-600 font-semibold' : 'text-slate-500'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute top-0 inset-x-5 h-[2.5px] rounded-b-full bg-rose-600" />}
              <FluentCompareIcon active={isActive} className="w-[18px] h-[18px]" />
              <span>Compare</span>
            </>
          )}
        </NavLink>
      </nav>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      <ReportErrorModal />
      <OfflineIndicator />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-5 right-5 z-50 bg-slate-950/95 backdrop-blur-md text-white text-xs font-medium px-4 py-2.5 rounded-[8px] shadow-[0_12px_32px_rgba(15,23,42,0.22)] ring-1 ring-white/10 no-print"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
