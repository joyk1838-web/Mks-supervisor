import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Menu,
  X,
  ChevronLeft,
  Search,
  RefreshCw,
  Smartphone,
  Laptop,
  Clock,
  Bell,
  Calendar,
  ShieldCheck
} from 'lucide-react';
import {
  PRIMARY_NAV_ITEMS,
  MORE_MENU_ITEMS,
  PORTAL_DEFINITIONS,
  PORTAL_NAV_GROUPS,
  inferPortalForRoute
} from '../constants/navigation';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import GlobalSearchModal from './GlobalSearchModal';
import { getSystemTime } from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import { triggerGlobalSyncRefresh, subscribeToCollection } from '../services/db';
import { computeLiveOperationalAlerts } from '../services/NotificationService';
import { isRouteAllowedForRole, ROLE_DEFINITIONS } from '../services/rbacService';
import {
  CustomerComplaint,
  AdHocTask,
  OperationalRequest,
  ReminderRecord,
  PortalKey,
  UserRole,
  InternalIssue,
  IsoDocumentRecord,
  InventoryItemRecord,
  StockRequisitionRecord,
  ToolboxBriefingRecord,
  WeeklyPptRecord,
  GroomingCheckRecord,
  CleaningActivityRecord,
  DocumentRenewalRecord
} from '../types';

interface LayoutProps {
  children: React.ReactNode;
  activeTab: string;
  setActiveTab: (tab: string, extraData?: any) => void;
  title: string;
  onBack?: () => void;
  effectiveRole?: UserRole;
  allowedPortals?: PortalKey[];
  canSwitchPreviewRole?: boolean;
  previewRole?: UserRole | null;
  onChangePreviewRole?: (role: UserRole | null) => void;
}

export default function Layout({
  children,
  activeTab,
  setActiveTab,
  title,
  onBack,
  effectiveRole = 'SITE_SUPERVISOR',
  allowedPortals = ['CLIENT', 'INTERNAL', 'SUPERVISOR'],
  canSwitchPreviewRole = false,
  previewRole = null,
  onChangePreviewRole
}: LayoutProps) {
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => getSystemTime());
  const [isSyncing, setIsSyncing] = useState(false);
  const [activePortal, setActivePortal] = useState<PortalKey>(() =>
    allowedPortals.includes('SUPERVISOR') ? 'SUPERVISOR' : allowedPortals[0] || 'CLIENT'
  );

  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [requests, setRequests] = useState<OperationalRequest[]>([]);
  const [internalIssues, setInternalIssues] = useState<InternalIssue[]>([]);
  const [isoDocuments, setIsoDocuments] = useState<IsoDocumentRecord[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemRecord[]>([]);
  const [stockRequisitions, setStockRequisitions] = useState<StockRequisitionRecord[]>([]);
  const [toolboxBriefings, setToolboxBriefings] = useState<ToolboxBriefingRecord[]>([]);
  const [weeklyPptRecords, setWeeklyPptRecords] = useState<WeeklyPptRecord[]>([]);
  const [groomingChecks, setGroomingChecks] = useState<GroomingCheckRecord[]>([]);
  const [cleaningActivities, setCleaningActivities] = useState<CleaningActivityRecord[]>([]);
  const [documentRenewals, setDocumentRenewals] = useState<DocumentRenewalRecord[]>([]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(getSystemTime());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const allowedPortalsKey = allowedPortals.join(',');

  useEffect(() => {
    setActivePortal((prev) => {
      const target = allowedPortals.includes(prev) ? prev : allowedPortals[0] || 'CLIENT';
      const inferred = inferPortalForRoute(activeTab, target);
      return allowedPortals.includes(inferred) ? inferred : target;
    });
  }, [activeTab, allowedPortalsKey]);

  useEffect(() => {
    const unsubs = [
      subscribeToCollection('reminders', (d) => setReminders(d as ReminderRecord[])),
      subscribeToCollection('customerComplaints', (d) => setComplaints(d as CustomerComplaint[])),
      subscribeToCollection('adHocTasks', (d) => setAdHocTasks(d as AdHocTask[])),
      subscribeToCollection('operationalRequests', (d) => setRequests(d as OperationalRequest[])),
      subscribeToCollection('internalIssues', (d) => setInternalIssues(d as InternalIssue[])),
      subscribeToCollection('isoDocuments', (d) => setIsoDocuments(d as IsoDocumentRecord[])),
      subscribeToCollection('inventoryItems', (d) => setInventoryItems(d as InventoryItemRecord[])),
      subscribeToCollection('stockRequisitions', (d) => setStockRequisitions(d as StockRequisitionRecord[])),
      subscribeToCollection('toolboxBriefings', (d) => setToolboxBriefings(d as ToolboxBriefingRecord[])),
      subscribeToCollection('weeklyPptRecords', (d) => setWeeklyPptRecords(d as WeeklyPptRecord[])),
      subscribeToCollection('groomingChecks', (d) => setGroomingChecks(d as GroomingCheckRecord[])),
      subscribeToCollection('cleaningActivities', (d) => setCleaningActivities(d as CleaningActivityRecord[])),
      subscribeToCollection('documentRenewals', (d) => setDocumentRenewals(d as DocumentRenewalRecord[]))
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const unreadAlertCount = useMemo(() => {
    const activeReminders = reminders.filter((r) => r.isActive && !r.isCompleted).length;
    const liveAlerts = computeLiveOperationalAlerts({
      effectiveRole,
      complaints,
      adHocTasks,
      requests,
      internalIssues,
      isoDocuments,
      inventoryItems,
      stockRequisitions,
      toolboxBriefings,
      weeklyPptRecords,
      groomingChecks,
      cleaningActivities,
      documentRenewals
    }).length;
    return activeReminders + liveAlerts;
  }, [
    effectiveRole,
    reminders,
    complaints,
    adHocTasks,
    requests,
    internalIssues,
    isoDocuments,
    inventoryItems,
    stockRequisitions,
    toolboxBriefings,
    weeklyPptRecords,
    groomingChecks,
    cleaningActivities,
    documentRenewals
  ]);

  const handleSyncClick = () => {
    setIsSyncing(true);
    triggerGlobalSyncRefresh();
    setTimeout(() => setIsSyncing(false), 800);
  };

  if (activeTab === '/worker-logbook') {
    return <div className="min-h-screen bg-slate-50">{children}</div>;
  }

  const handlePortalSwitch = (portalId: PortalKey) => {
    if (!allowedPortals.includes(portalId)) return;
    setActivePortal(portalId);
    const def = PORTAL_DEFINITIONS.find((p) => p.id === portalId);
    if (def) {
      setActiveTab(def.defaultRoute);
    }
  };

  const handleNavClick = (path: string) => {
    if (path === '#more') {
      setIsMoreMenuOpen(true);
    } else {
      setActiveTab(path);
      setIsMoreMenuOpen(false);
    }
  };

  const allowedMoreItems = useMemo(
    () => MORE_MENU_ITEMS.filter((item) => isRouteAllowedForRole(item.path, effectiveRole)),
    [effectiveRole]
  );

  const allowedPrimaryMobileItems = useMemo(
    () =>
      PRIMARY_NAV_ITEMS.filter(
        (item) => item.path === '#more' || isRouteAllowedForRole(item.path, effectiveRole)
      ),
    [effectiveRole]
  );

  const portalGroups = useMemo(() => {
    const groups = PORTAL_NAV_GROUPS[activePortal] || [];
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => isRouteAllowedForRole(item.path, effectiveRole))
      }))
      .filter((g) => g.items.length > 0);
  }, [activePortal, effectiveRole]);

  const canonicalActiveTab = useMemo(() => {
    switch (activeTab) {
      case '/area-inspection': return '/supervisor-check';
      case '/maintenance': return '/client-issue-report';
      case '/customer-attendance-view': return '/customer-attendance';
      case '/monthly-work-plan': return '/tasks';
      case '/cleaner-profile': return '/employees';
      default: return activeTab;
    }
  }, [activeTab]);

  const isMoreActive = allowedMoreItems.some((item) => item.path === activeTab || item.path === canonicalActiveTab);
  const homeDefaultRoute = ROLE_DEFINITIONS[effectiveRole]?.defaultRoute || '/';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Dark Blue Header */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-4 h-16 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          {onBack ? (
            <button
              id="back-button"
              type="button"
              onClick={onBack}
              aria-label="Go back"
              title="Go back"
              className="p-2 hover:bg-slate-800 active:scale-95 rounded-full transition-all text-slate-100 shrink-0"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          ) : (
            <button
              id="brand-home-link"
              type="button"
              onClick={() => setActiveTab(homeDefaultRoute)}
              aria-label="Go to home"
              className="w-10 h-10 p-0.5 bg-white rounded-xl flex items-center justify-center overflow-hidden border border-slate-700 shadow-sm transition-transform hover:scale-105 shrink-0"
            >
              <img
                src={BRAND.logo}
                alt={BRAND.name}
                onError={(e) => {
                  const fallback = getNettoyageLogo();
                  if (fallback && e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
                }}
                className="w-full h-full object-contain"
                referrerPolicy="no-referrer"
              />
            </button>
          )}
          <div className="min-w-0">
            <h1
              id="page-title"
              onClick={() => !onBack && setActiveTab(homeDefaultRoute)}
              className={`font-bold text-sm sm:text-base md:text-lg text-white truncate ${!onBack ? 'cursor-pointer' : ''}`}
            >
              {title}
            </h1>
            <p className="hidden sm:block text-[10px] font-semibold text-blue-300 truncate">
              {PORTAL_DEFINITIONS.find((p) => p.id === activePortal)?.label} · {ROLE_DEFINITIONS[effectiveRole]?.label}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Live Central KL Time & Device Indicator */}
          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 bg-slate-800/80 rounded-xl border border-slate-700/60 text-xs">
            <Clock className="w-3.5 h-3.5 text-blue-400" />
            <span className="font-mono text-slate-200 font-semibold tabular-nums">{currentTime}</span>
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">MYT</span>
          </div>

          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-slate-800/80 rounded-xl border border-slate-700/60 text-xs text-slate-300">
            {getDeviceType() === 'Mobile' ? (
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Laptop className="w-3.5 h-3.5 text-cyan-400" />
            )}
            <span className="text-[11px] font-semibold">{getDeviceType()}</span>
          </div>

          {/* Operation Master Calendar Quick Button (hidden on tiny phones since Calendar is in bottom nav) */}
          {isRouteAllowedForRole('/master-calendar', effectiveRole) && (
            <button
              type="button"
              onClick={() => setActiveTab('/master-calendar')}
              aria-label="Operation Master Calendar"
              className={`hidden sm:flex p-2 rounded-xl border transition-colors shrink-0 ${
                activeTab === '/master-calendar'
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700/60 text-slate-200'
              }`}
              title="Operation Master Calendar"
            >
              <Calendar className="w-4 h-4" />
            </button>
          )}

          {/* Notification Bell Button -> Reminder Center */}
          {effectiveRole !== 'CLIENT' && (
            <button
              type="button"
              onClick={() => setActiveTab('/reminders')}
              aria-label="Reminder Center & Live Operational Alerts"
              className={`relative p-2 rounded-xl border transition-colors shrink-0 ${
                activeTab === '/reminders'
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700/60 text-slate-200'
              }`}
              title="Reminder Center & Live Operational Alerts"
            >
              <Bell className="w-4 h-4" />
              {unreadAlertCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center tabular-nums shadow-sm">
                  {unreadAlertCount > 99 ? '99+' : unreadAlertCount}
                </span>
              )}
            </button>
          )}

          {/* Sync Trigger Button */}
          <button
            type="button"
            onClick={handleSyncClick}
            aria-label="Refresh database data"
            className="p-2 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 rounded-xl text-slate-300 hover:text-white transition-colors shrink-0"
            title="Refresh database data from central source"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-400 ${isSyncing ? 'animate-spin' : ''}`} />
          </button>

          {/* Global Search Bar / Button */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Open global search"
            className="flex items-center gap-2 px-2.5 sm:px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-300 text-xs transition-colors shrink-0"
            title="Search tickets, machines, staff, tasks (Global Search)"
          >
            <Search className="w-4 h-4 text-blue-400" />
            <span className="hidden sm:inline font-medium">Search...</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
            aria-label={isMoreMenuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden p-2 hover:bg-slate-800 rounded-xl text-slate-200 shrink-0"
            title="Menu"
          >
            {isMoreMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Three-Portal Switcher Bar + Optional Preview Mode Banner */}
      {(allowedPortals.length > 1 || previewRole) && (
        <div className="sticky top-16 z-20 md:pl-64 bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['CLIENT', 'INTERNAL', 'SUPERVISOR'] as PortalKey[])
              .filter((pid) => allowedPortals.includes(pid))
              .map((pid) => {
                const pDef = PORTAL_DEFINITIONS.find((d) => d.id === pid)!;
                const active = activePortal === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => handlePortalSwitch(pid)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {pDef.shortLabel} · {pDef.label}
                  </button>
                );
              })}
          </div>

          {canSwitchPreviewRole && onChangePreviewRole && (
            <div className="flex items-center gap-2 text-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <select
                aria-label="Preview Role Switcher"
                value={previewRole || ''}
                onChange={(e) => onChangePreviewRole((e.target.value || null) as UserRole | null)}
                className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-800"
              >
                <option value="">Role: Actual ({ROLE_DEFINITIONS[effectiveRole]?.shortLabel})</option>
                {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                  <option key={r} value={r}>
                    Preview: {ROLE_DEFINITIONS[r].label}
                  </option>
                ))}
              </select>
              {previewRole && (
                <button
                  type="button"
                  onClick={() => onChangePreviewRole(null)}
                  className="px-2 py-1 bg-amber-100 text-amber-900 rounded-lg text-[11px] font-bold whitespace-nowrap"
                >
                  Exit Preview
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 pb-24 md:pb-6 md:pl-64">
        <div className="max-w-6xl mx-auto p-4 md:p-8">{children}</div>
      </main>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex fixed left-0 top-16 bottom-0 w-64 bg-slate-900 text-slate-300 border-r border-slate-800 flex-col p-4 overflow-y-auto z-30">
        <div className="mb-4 px-2 py-2.5 rounded-2xl bg-slate-800/80 border border-slate-700/70">
          <p className="text-[10px] font-black uppercase tracking-wider text-blue-300">Active Portal</p>
          <p className="text-xs font-black text-white mt-0.5">
            {PORTAL_DEFINITIONS.find((p) => p.id === activePortal)?.label}
          </p>
        </div>

        {portalGroups.map((grp) => (
          <div key={grp.group} className="mb-5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-2">
              {grp.group}
            </div>
            <nav className="space-y-1">
              {grp.items.map((item) => {
                const isItemActive = activeTab === item.path || canonicalActiveTab === item.path;
                return (
                  <button
                    key={`${grp.group}-${item.label}-${item.path}`}
                    type="button"
                    onClick={() => setActiveTab(item.path)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-bold text-xs transition-all text-left ${
                      isItemActive
                        ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        ))}
      </aside>

      {/* Bottom Navigation (Mobile First) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-slate-900 text-slate-300 border-t border-slate-800 h-[72px] flex items-center justify-around px-1 z-40 shadow-2xl">
        {allowedPrimaryMobileItems.map((item) => {
          const isActive =
            item.path === '#more'
              ? isMoreActive || isMoreMenuOpen
              : activeTab === item.path || canonicalActiveTab === item.path;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNavClick(item.path)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 h-full px-0.5 transition-all ${
                isActive ? 'text-blue-400 font-bold' : 'text-slate-400 font-medium'
              }`}
            >
              <item.icon className={`w-5 h-5 shrink-0 ${isActive ? 'scale-110 text-blue-400' : ''}`} />
              <span className="text-[9px] sm:text-[10px] tracking-tight truncate max-w-full">{item.label}</span>
              {isActive && (
                <motion.div
                  layoutId="activeTabBottom"
                  className="w-1.5 h-1.5 bg-blue-400 rounded-full"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* More Drawer Sheet */}
      <AnimatePresence>
        {isMoreMenuOpen && (
          <div
            onClick={() => setIsMoreMenuOpen(false)}
            className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/70 backdrop-blur-sm md:hidden"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="bg-white rounded-t-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="p-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                  <h2 className="text-base font-bold text-slate-800">All Permitted Modules & Tools</h2>
                </div>
                <button
                  onClick={() => setIsMoreMenuOpen(false)}
                  className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-4 pb-12">
                <div className="grid grid-cols-2 gap-2.5">
                  {allowedMoreItems.map((item) => {
                    const isCurrent = activeTab === item.path;
                    return (
                      <button
                        key={item.path}
                        onClick={() => {
                          setActiveTab(item.path);
                          setIsMoreMenuOpen(false);
                        }}
                        className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                          isCurrent
                            ? 'bg-blue-50 border-blue-200 text-blue-700 font-bold'
                            : 'bg-slate-50 border-slate-100 text-slate-700 font-semibold hover:bg-slate-100'
                        }`}
                      >
                        <div className={`p-2.5 rounded-xl shrink-0 ${isCurrent ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 shadow-xs'}`}>
                          <item.icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs leading-snug">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Global Cross-Module Search Modal */}
      <GlobalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigate={(tab, extraData) => {
          if (isRouteAllowedForRole(tab, effectiveRole)) {
            setActiveTab(tab, extraData);
          }
          setIsSearchOpen(false);
        }}
      />
    </div>
  );
}
