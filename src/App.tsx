import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Bell, X, Smartphone, ExternalLink, Download } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { auth } from './lib/firebase';
import Layout from './components/Layout';
import DashboardView from './components/DashboardView';
import TaskManagerView from './components/TaskManagerView';
import AttendanceView from './components/InternalAttendanceView';
import CustomerAttendanceEditable from './components/CustomerAttendanceEditable';
import ReportsView from './components/ReportsView';
import ServiceCardView from './components/ServiceCardView';
import SettingsView from './components/SettingsView';
import MachineTrackerView from './components/MachineTrackerView';
import AreaCheckingView from './components/AreaCheckingView';
import MachineWeeklyView from './components/MachineWeeklyView';
import MachineRepairLogsView from './components/MachineRepairLogsView';
import AdHocTasksView from './components/AdHocTasksView';
import MachineLogbookView from './components/MachineLogbookView';
import WorkerLogbookView from './components/WorkerLogbookView';
import ToiletInspectionView from './components/ToiletInspectionView';
import AccessCardView from './components/AccessCardView';
import VisualMachineInspectionView from './components/VisualMachineInspectionView';
import WeekendTasksView from './components/WeekendTasksView';
import LeaveApplicationModule from './components/leave/LeaveApplicationModule';
import { ClientIssueReportView } from './components/ClientIssueReportView';
import WorkerNotesView from './components/WorkerNotesView';
import CustomerWeeklyReportView from './components/CustomerWeeklyReportView';
import WorkerTaskPortal from './components/WorkerTaskPortal';
import Login from './components/Login';

// Quality & Management Modules
import CustomerFeedbackView from './components/CustomerFeedbackView';
import SystemImprovementView from './components/SystemImprovementView';
import TrainingManagementView from './components/TrainingManagementView';
import CleanerProfileView from './components/CleanerProfileView';
import EmployeeManagementView from './components/EmployeeManagementView';
import ComplaintManagementView from './components/ComplaintManagementView';
import ReminderCenterView from './components/ReminderCenterView';
import ClientReportCenterView from './components/ClientReportCenterView';
import MonthlyReportView from './components/MonthlyReportView';
import RequestManagementView from './components/RequestManagementView';

// Enterprise 3-Portal Modules
import ClientPortalDashboard from './components/ClientPortalDashboard';
import ManagementDirectoryView from './components/ManagementDirectoryView';
import InternalIssuesView from './components/InternalIssuesView';
import IsoDocumentControlView from './components/IsoDocumentControlView';
import InternalInventoryView from './components/InternalInventoryView';
import MeetingRecordsView from './components/MeetingRecordsView';
import InternalOpsGovernanceView from './components/InternalOpsGovernanceView';
import OperationMasterCalendarView from './components/OperationMasterCalendarView';
import GroomingCheckView from './components/GroomingCheckView';
import DailyCleaningActivityView from './components/DailyCleaningActivityView';
import ToolboxBriefingView from './components/ToolboxBriefingView';
import WeeklyPptTrackerView from './components/WeeklyPptTrackerView';

import {
  getPushSupportStatus,
  requestPushPermissionAndRegisterToken,
  listenForegroundMessages,
  PushSupportStatus
} from './services/NotificationService';
import {
  isRouteAllowedForRole,
  resolveUserRole,
  subscribeToUserAccessProfiles
} from './services/rbacService';
import { subscribeToConfig } from './services/configService';
import { BRAND } from './constants/brand';
import { SystemConfig, UserAccessProfile, UserRole } from './types';
import { UnsavedChangesProvider, useUnsavedChanges } from './context/UnsavedChangesContext';
import { PageTransition } from './components/common/MotionPrimitives';
import { usePWAInstall } from './hooks/usePWAInstall';

type EmployeeProfileTab =
  | 'PROFILE'
  | 'ATTENDANCE'
  | 'ALLOCATION'
  | 'BUFFER'
  | 'OT'
  | 'LEAVE'
  | 'CARD'
  | 'TRAINING'
  | 'TASKS'
  | 'MACHINES'
  | 'REMARKS'
  | 'COMPLAINTS';

function AppContent({ user }: { user: User }) {
  const [activeTab, setActiveTab] = useState('/');
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string | undefined>(undefined);
  const [initialProfileTab, setInitialProfileTab] = useState<EmployeeProfileTab | undefined>(undefined);
  const [complaintStaffFilter, setComplaintStaffFilter] = useState<string | undefined>(undefined);
  const [serviceCardInitialData, setServiceCardInitialData] = useState<any>(null);
  const [taskInitialViewMode, setTaskInitialViewMode] = useState<any>(undefined);
  const [config, setConfig] = useState<SystemConfig | null>(null);

  // RBAC state
  const [accessProfiles, setAccessProfiles] = useState<UserAccessProfile[]>([]);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  // Push & Notification UI state
  const [pushSupport, setPushSupport] = useState<PushSupportStatus | null>(null);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);
  const [pushFeedbackError, setPushFeedbackError] = useState<string | null>(null);
  const [foregroundToast, setForegroundToast] = useState<{
    title: string;
    body: string;
    route: string;
  } | null>(null);

  const { attemptNavigation } = useUnsavedChanges();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  useEffect(() => {
    const unsubCfg = subscribeToConfig(setConfig);
    const unsubRoles = subscribeToUserAccessProfiles(setAccessProfiles);
    return () => {
      unsubCfg();
      unsubRoles();
    };
  }, []);

  const roleContext = useMemo(
    () => resolveUserRole(user, accessProfiles, previewRole),
    [user, accessProfiles, previewRole]
  );

  // Enforce RBAC route guard whenever effective role or activeTab changes
  useEffect(() => {
    if (!isRouteAllowedForRole(activeTab, roleContext.effectiveRole)) {
      setActiveTab(roleContext.definition.defaultRoute);
    }
  }, [activeTab, roleContext.effectiveRole, roleContext.definition.defaultRoute]);

  // Support deep link from background push notification click (/?route=/complaints)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const routeParam = params.get('route');
    if (routeParam && routeParam.startsWith('/')) {
      setActiveTab(routeParam);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Seed initial history entry & wire browser/phone Back button (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state?.tab) {
      window.history.replaceState({ tab: activeTab }, '', window.location.pathname + window.location.search);
    }

    const handlePopState = (event: PopStateEvent) => {
      const targetTab = event.state?.tab;
      if (typeof targetTab === 'string' && targetTab.startsWith('/')) {
        if (isRouteAllowedForRole(targetTab, roleContext.effectiveRole)) {
          setNavHistory((prev) => (prev.length > 0 ? prev.slice(0, -1) : []));
          setActiveTab(targetTab);
          window.scrollTo({ top: 0, behavior: 'auto' });
        } else {
          setActiveTab(roleContext.definition.defaultRoute);
        }
      } else {
        setNavHistory((prev) => {
          if (prev.length > 0) {
            const previousTab = prev[prev.length - 1];
            setActiveTab(
              isRouteAllowedForRole(previousTab, roleContext.effectiveRole)
                ? previousTab
                : roleContext.definition.defaultRoute
            );
            window.scrollTo({ top: 0, behavior: 'auto' });
            return prev.slice(0, -1);
          }
          setActiveTab(roleContext.definition.defaultRoute);
          return [];
        });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [roleContext.effectiveRole, roleContext.definition.defaultRoute]);

  const handleNavigateSafe = (targetTab: string, extraData?: any, options?: { replace?: boolean }) => {
    if (!isRouteAllowedForRole(targetTab, roleContext.effectiveRole)) {
      setActiveTab(roleContext.definition.defaultRoute);
      return;
    }

    attemptNavigation(targetTab, (confirmedTab) => {
      if (extraData?.staffId) setSelectedStaffId(extraData.staffId);
      if (extraData?.initialProfileTab) {
        setInitialProfileTab(extraData.initialProfileTab as EmployeeProfileTab);
      } else if (confirmedTab === '/employees' || confirmedTab === '/cleaner-profile') {
        if (!extraData?.staffId) setInitialProfileTab('PROFILE');
      }

      if (extraData?.staffFilter !== undefined) {
        setComplaintStaffFilter(extraData.staffFilter);
      } else if (confirmedTab === '/complaints' && !extraData?.staffFilter) {
        setComplaintStaffFilter(undefined);
      }

      if (extraData?.viewMode) setTaskInitialViewMode(extraData.viewMode);
      else if (confirmedTab === '/monthly-work-plan') setTaskInitialViewMode('monthly_work_plan');
      else if (confirmedTab === '/tasks' && !extraData?.viewMode) setTaskInitialViewMode(undefined);

      if (confirmedTab !== activeTab) {
        if (!options?.replace) {
          setNavHistory((prev) => [...prev.slice(-24), activeTab]);
          if (typeof window !== 'undefined') {
            window.history.pushState({ tab: confirmedTab }, '', window.location.pathname);
          }
        } else if (typeof window !== 'undefined') {
          window.history.replaceState({ tab: confirmedTab }, '', window.location.pathname);
        }
        setActiveTab(confirmedTab);
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });
  };

  const handleBack = () => {
    const fallbackRoute = roleContext.definition.defaultRoute;
    const prevTab = navHistory.length > 0 ? navHistory[navHistory.length - 1] : null;
    const targetTab =
      prevTab && prevTab !== activeTab && isRouteAllowedForRole(prevTab, roleContext.effectiveRole)
        ? prevTab
        : fallbackRoute;

    attemptNavigation(targetTab, (confirmedTab) => {
      if (navHistory.length > 0) {
        setNavHistory((prev) => prev.slice(0, -1));
      }
      if (typeof window !== 'undefined') {
        window.history.replaceState({ tab: confirmedTab }, '', window.location.pathname);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      setActiveTab(confirmedTab);
    });
  };

  // FCM setup: refresh granted tokens silently, listen foreground push & SW notification click routes
  useEffect(() => {
    let mounted = true;
    let unsubForeground = () => {};

    const initPush = async () => {
      const support = await getPushSupportStatus();
      if (!mounted) return;
      setPushSupport(support);

      if (support.permission === 'granted') {
        await requestPushPermissionAndRegisterToken(user, { promptIfDefault: false });
      }

      unsubForeground = await listenForegroundMessages((payload) => {
        if (!mounted) return;
        const title = payload.notification?.title || payload.data?.title || 'MKS Cleaning Alert';
        const body = payload.notification?.body || payload.data?.body || 'New operational reminder.';
        const route = payload.data?.route || '/reminders';
        setForegroundToast({ title, body, route });
      });
    };

    initPush();

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'MKS_NAVIGATE' && event.data?.route) {
        handleNavigateSafe(String(event.data.route));
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      mounted = false;
      unsubForeground();
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [user]);

  const handleEnablePushClick = async () => {
    setEnablingPush(true);
    setPushFeedbackError(null);
    const res = await requestPushPermissionAndRegisterToken(user, { promptIfDefault: true });
    const updatedSupport = await getPushSupportStatus();
    setPushSupport(updatedSupport);
    setEnablingPush(false);
    if (!res.ok && res.error) {
      setPushFeedbackError(res.error);
    } else if (res.ok) {
      setPushBannerDismissed(true);
    }
  };

  const getTitle = () => {
    switch (activeTab) {
      case '/': return 'Executive Operations Dashboard';
      case '/client-dashboard': return 'Client Management Portal';
      case '/client-meetings': return 'Client Meeting Records';
      case '/internal-meetings': return 'Internal Meeting Records';
      case '/internal-issues': return 'Internal Operation Issues & OE Follow-up';
      case '/iso-documents': return 'ISO Document Control';
      case '/internal-inventory': return 'Internal Inventory, SR & Monthly Report';
      case '/internal-governance': return 'Internal Audits, Renewals & Notices';
      case '/management-directory': return 'Management Contacts Directory';
      case '/master-calendar': return 'Operation Master Calendar';
      case '/grooming-check': return 'Daily Grooming Check';
      case '/daily-cleaning-activity': return 'Daily Cleaning Activity';
      case '/toolbox-briefing': return 'Weekly Toolbox Briefing';
      case '/weekly-ppt': return 'Weekly Meeting PPT Tracker';
      case '/customer-attendance':
      case '/customer-attendance-view': return 'Daily Client Attendance Report';
      case '/monthly-work-plan': return 'Monthly Work Plan';

      case '/tasks': return 'Task Manager';
      case '/worker-tasks': return 'Worker Task Portal';
      case '/reports': return 'Executive Reports Hub';
      case '/service-card': return 'Service Cards';
      case '/settings': return 'Settings, RBAC & System Audit';
      case '/machines': return 'Machinery';
      case '/attendance': return 'Staff Attendance';
      case '/area-inspection':
      case '/supervisor-check': return 'Daily Area Inspection';
      case '/ad-hoq': return 'Advanced Ad-Hoc Task Manager';
      case '/machine-logbook': return 'Machine Logbook';
      case '/visual-machine-inspection': return 'Visual Machine Inspection';
      case '/access-cards': return 'Access Card Name List';
      case '/worker-logbook': return '';
      case '/machine-weekly': return 'Weekly Machine Inspection';
      case '/machine-repair': return 'Machine Repair Logs';
      case '/toilet-inspection': return 'Toilet Inspection Report';
      case '/weekend-tasks': return 'Weekend Tasks Manager';
      case '/leave-application': return 'Leave Application';
      case '/worker-notes': return 'Worker Notes & Incident Logs';
      case '/customer-weekly-report': return 'Customer Weekly Service Report';
      case '/client-issue-report':
      case '/maintenance': return 'Client Issue Report';

      // Upgraded & Management Modules
      case '/employees':
      case '/cleaner-profile': return 'Employee Master & Cleaner Dossier';
      case '/complaints': return 'Customer Complaint & CAPA Tracking';
      case '/reminders': return 'Reminder Center & Push Alerts';
      case '/client-report-center': return 'Client Report Center';
      case '/request-management': return 'Request Management';
      case '/feedback': return 'Customer Feedback & Complaints';
      case '/system-improvement': return 'System Improvement (Kaizen)';
      case '/training': return 'Cleaner Training Management';
      case '/monthly-report': return 'Monthly Management Service Report';

      default: return BRAND.name;
    }
  };

  const renderView = () => {
    switch (activeTab) {
      case '/': return <DashboardView onNavigate={handleNavigateSafe} effectiveRole={roleContext.effectiveRole} />;
      case '/client-dashboard': return <ClientPortalDashboard onNavigate={handleNavigateSafe} />;
      case '/client-meetings': return <MeetingRecordsView scope="CLIENT" />;
      case '/internal-meetings': return <MeetingRecordsView scope="INTERNAL" />;
      case '/internal-issues': return <InternalIssuesView />;
      case '/iso-documents': return <IsoDocumentControlView />;
      case '/internal-inventory': return <InternalInventoryView />;
      case '/internal-governance': return <InternalOpsGovernanceView />;
      case '/management-directory': return <ManagementDirectoryView />;
      case '/master-calendar':
        return (
          <OperationMasterCalendarView
            onNavigate={(r) => handleNavigateSafe(r)}
            effectiveRole={roleContext.effectiveRole}
          />
        );
      case '/grooming-check': return <GroomingCheckView />;
      case '/daily-cleaning-activity':
        return <DailyCleaningActivityView clientReadOnly={roleContext.effectiveRole === 'CLIENT'} />;
      case '/toolbox-briefing': return <ToolboxBriefingView />;
      case '/weekly-ppt': return <WeeklyPptTrackerView />;
      case '/customer-attendance':
      case '/customer-attendance-view':
        return <CustomerAttendanceEditable config={config} />;
      case '/monthly-work-plan':
        return (
          <TaskManagerView
            initialViewMode="monthly_work_plan"
            onNavigateToServiceCard={(taskData) => {
              setServiceCardInitialData(taskData);
              handleNavigateSafe('/service-card');
            }}
          />
        );

      case '/tasks': return (
        <TaskManagerView
          initialViewMode={taskInitialViewMode}
          onNavigateToServiceCard={(taskData) => {
            setServiceCardInitialData(taskData);
            handleNavigateSafe('/service-card');
          }}
        />
      );
      case '/worker-tasks': return <WorkerTaskPortal onSwitchToSupervisor={() => handleNavigateSafe('/tasks')} />;
      case '/reports': return <ReportsView />;
      case '/service-card': return <ServiceCardView initialData={serviceCardInitialData} />;
      case '/settings':
        return (
          <SettingsView
            previewRole={previewRole}
            onChangePreviewRole={setPreviewRole}
          />
        );
      case '/machines': return <MachineTrackerView />;
      case '/attendance': return <AttendanceView />;
      case '/area-inspection':
      case '/supervisor-check': return <AreaCheckingView />;
      case '/ad-hoq': return <AdHocTasksView />;
      case '/machine-logbook': return <MachineLogbookView />;
      case '/visual-machine-inspection': return <VisualMachineInspectionView />;
      case '/access-cards': return <AccessCardView />;
      case '/worker-logbook': return <WorkerLogbookView onBack={handleBack} />;
      case '/machine-weekly': return <MachineWeeklyView />;
      case '/machine-repair': return <MachineRepairLogsView />;
      case '/toilet-inspection': return <ToiletInspectionView />;
      case '/weekend-tasks': return <WeekendTasksView />;
      case '/leave-application': return <LeaveApplicationModule />;
      case '/worker-notes': return <WorkerNotesView />;
      case '/customer-weekly-report': return <CustomerWeeklyReportView />;
      case '/client-issue-report':
      case '/maintenance': return (
        <ClientIssueReportView
          onNavigateToModule={(mod) => {
            if (mod === 'machine-tracker') handleNavigateSafe('/machines');
            else if (mod === 'toilet') handleNavigateSafe('/toilet-inspection');
          }}
        />
      );

      // Management & Quality Modules
      case '/employees': return (
        <EmployeeManagementView
          initialStaffId={selectedStaffId}
          initialProfileTab={initialProfileTab}
          onNavigateToAttendance={() => handleNavigateSafe('/attendance')}
          onNavigateToAccessCards={() => handleNavigateSafe('/access-cards')}
          onNavigateToComplaints={(empName) => handleNavigateSafe('/complaints', { staffFilter: empName })}
        />
      );
      case '/cleaner-profile': return (
        <CleanerProfileView
          initialStaffId={selectedStaffId}
          initialProfileTab={initialProfileTab}
          onNavigateToAttendance={() => handleNavigateSafe('/attendance')}
          onNavigateToAccessCards={() => handleNavigateSafe('/access-cards')}
          onNavigateToComplaints={(empName) => handleNavigateSafe('/complaints', { staffFilter: empName })}
        />
      );
      case '/complaints': return <ComplaintManagementView initialStaffFilter={complaintStaffFilter} />;
      case '/reminders':
        return (
          <ReminderCenterView
            user={user}
            onNavigate={handleNavigateSafe}
            effectiveRole={roleContext.effectiveRole}
          />
        );
      case '/client-report-center': return <ClientReportCenterView />;
      case '/request-management': return <RequestManagementView />;
      case '/feedback': return <CustomerFeedbackView />;
      case '/system-improvement': return <SystemImprovementView />;
      case '/training': return (
        <TrainingManagementView
          onSelectCleaner={(staff) => {
            handleNavigateSafe('/employees', { staffId: staff.id, initialProfileTab: 'TRAINING' });
          }}
        />
      );
      case '/monthly-report': return <MonthlyReportView />;

      default: return <DashboardView onNavigate={handleNavigateSafe} effectiveRole={roleContext.effectiveRole} />;
    }
  };

  const isHomeChild = ['/machine-weekly', '/machine-repair'].includes(activeTab);

  const showPushBanner =
    roleContext.effectiveRole !== 'CLIENT' &&
    !pushBannerDismissed &&
    pushSupport &&
    (pushSupport.permission === 'default' || pushSupport.needsIosHomeScreenInstall);

  const homeDefault = roleContext.definition.defaultRoute;

  return (
    <Layout
      activeTab={isHomeChild ? '/' : activeTab}
      setActiveTab={handleNavigateSafe}
      title={getTitle()}
      onBack={activeTab !== homeDefault || navHistory.length > 0 ? handleBack : undefined}
      effectiveRole={roleContext.effectiveRole}
      allowedPortals={roleContext.definition.allowedPortals}
      canSwitchPreviewRole={roleContext.canSwitchPreviewRole}
      previewRole={previewRole}
      onChangePreviewRole={setPreviewRole}
    >
      {/* Dismissible Push Permission / iOS PWA Banner */}
      {showPushBanner && (
        <div className="mb-4 p-3.5 rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            {pushSupport.needsIosHomeScreenInstall ? (
              <Smartphone className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            ) : (
              <Bell className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div>
              {pushSupport.needsIosHomeScreenInstall ? (
                <p>
                  <strong className="text-cyan-300">iOS Home Screen Required for Push:</strong> In Safari tap <strong>Share → Add to Home Screen</strong> and reopen from your Home Screen to register Apple Web Push alerts.
                </p>
              ) : (
                <p>
                  <strong>Enable Real-Time Operational Push Alerts:</strong> Receive overdue task, ad-hoc, and customer complaint reminders on this device.
                </p>
              )}
              {pushFeedbackError && (
                <p className="text-rose-300 font-semibold mt-1">{pushFeedbackError}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInstallable && !isInstalled && (
              <button
                onClick={() => install()}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install App</span>
              </button>
            )}
            {!pushSupport.needsIosHomeScreenInstall && (
              <button
                onClick={handleEnablePushClick}
                disabled={enablingPush}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-xs disabled:opacity-50"
              >
                {enablingPush ? 'Enabling...' : 'Enable Push Alerts'}
              </button>
            )}
            <button
              onClick={() => handleNavigateSafe('/reminders')}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs"
            >
              Reminder Center
            </button>
            <button
              onClick={() => setPushBannerDismissed(true)}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Dismiss push banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Actionable Foreground FCM Notification Toast */}
      {foregroundToast && (
        <div className="fixed bottom-24 md:bottom-6 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-slate-900 text-white p-4 rounded-2xl border border-blue-500/60 shadow-2xl flex items-start gap-3">
          <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-extrabold truncate">{foregroundToast.title}</p>
            <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">{foregroundToast.body}</p>
            <div className="flex items-center gap-2 mt-2">
              <button
                onClick={() => {
                  const target = foregroundToast.route || '/reminders';
                  setForegroundToast(null);
                  handleNavigateSafe(target);
                }}
                className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-1"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                onClick={() => setForegroundToast(null)}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px] font-bold"
              >
                Dismiss
              </button>
            </div>
          </div>
          <button onClick={() => setForegroundToast(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        <PageTransition key={activeTab}>{renderView()}</PageTransition>
      </AnimatePresence>
    </Layout>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-brand-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Handle Standalone Worker Task Portal
  const searchParams = new URLSearchParams(window.location.search);
  const isWorkerPortal =
    window.location.pathname === '/worker-tasks' ||
    window.location.pathname === '/my-tasks' ||
    searchParams.has('worker');

  if (isWorkerPortal) {
    return (
      <WorkerTaskPortal
        onSwitchToSupervisor={() => {
          window.history.replaceState({}, document.title, window.location.pathname);
          window.location.href = '/tasks';
        }}
      />
    );
  }

  // Handle Worker Logbook (Machine QR portal)
  if (window.location.pathname === '/worker-logbook') {
    return <WorkerLogbookView />;
  }

  if (!user) {
    return <Login />;
  }

  return (
    <UnsavedChangesProvider>
      <AppContent user={user} />
    </UnsavedChangesProvider>
  );
}
