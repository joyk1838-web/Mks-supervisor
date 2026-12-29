import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileBarChart,
  FileSignature,
  Layers,
  MapPin,
  MessageSquare,
  ShieldAlert,
  Users,
  Wrench
} from 'lucide-react';
import { subscribeToCollection } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { buildFacilityAreaCatalog, getCheckBusinessDate } from '../services/areaInspectionService';
import { isAdHocDone } from '../services/adHocService';
import {
  AdHocTask,
  Attendance,
  CleaningActivityRecord,
  ClientReportRecord,
  CustomerComplaint,
  CustomerFeedback,
  Machine,
  MachineCondition,
  MeetingRecord,
  OperationalRequest,
  SupervisorCheck,
  SupervisorCheckStatus,
  SystemConfig
} from '../types';
import { AreaItem } from '../types/taskMaster';
import { COMPANY_SITE_INFO } from '../constants/management';
import { formatDateKL, getSystemToday } from '../utils/timezone';

export default function ClientPortalDashboard({
  onNavigate
}: {
  onNavigate: (tab: string, extraData?: any) => void;
}) {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [supervisorChecks, setSupervisorChecks] = useState<SupervisorCheck[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);
  const [cleaningActivities, setCleaningActivities] = useState<CleaningActivityRecord[]>([]);
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [opRequests, setOpRequests] = useState<OperationalRequest[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [feedbacks, setFeedbacks] = useState<CustomerFeedback[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [clientReports, setClientReports] = useState<ClientReportRecord[]>([]);
  const [clientMeetings, setClientMeetings] = useState<MeetingRecord[]>([]);

  const todayStr = getSystemToday();

  useEffect(() => {
    const unsubs = [
      subscribeToConfig(setConfig),
      subscribeToCollection('attendance', (d) => {
        const rec = (d as Attendance[]).find(
          (a) => (a.businessDate || a.attendanceDate || a.date) === todayStr || a.id === todayStr
        );
        if (rec) setAttendance(rec);
      }),
      subscribeToCollection('supervisorChecks', (d) => setSupervisorChecks(d as SupervisorCheck[])),
      subscribeToCollection('operationalAreas', (d) => setOperationalAreas(d as AreaItem[])),
      subscribeToCollection('cleaningActivities', (d) => setCleaningActivities(d as CleaningActivityRecord[])),
      subscribeToCollection('adHocTasks', (d) => setAdHocTasks(d as AdHocTask[])),
      subscribeToCollection('operationalRequests', (d) => setOpRequests(d as OperationalRequest[])),
      subscribeToCollection('customerComplaints', (d) => setComplaints(d as CustomerComplaint[])),
      subscribeToCollection('customerFeedback', (d) => setFeedbacks(d as CustomerFeedback[])),
      subscribeToCollection('machines', (d) => setMachines(d as Machine[])),
      subscribeToCollection('clientReports', (d) => setClientReports(d as ClientReportRecord[])),
      subscribeToCollection('meetingRecords', (d) =>
        setClientMeetings((d as MeetingRecord[]).filter((m) => !m.isArchived && m.meetingScope === 'CLIENT'))
      )
    ];
    return () => unsubs.forEach((u) => u());
  }, [todayStr]);

  const metrics = useMemo(() => {
    const areas = buildFacilityAreaCatalog(operationalAreas, config);
    const todayChecks = supervisorChecks.filter((c) => getCheckBusinessDate(c) === todayStr);
    const checkedMap = new Map<string, SupervisorCheck>();
    todayChecks.forEach((c) => {
      const k = (c.location || '').trim().toLowerCase();
      if (k && !checkedMap.has(k)) checkedMap.set(k, c);
    });
    const checkedCount = areas.filter((a) => checkedMap.has(a.name.toLowerCase())).length;
    const passCount = Array.from(checkedMap.values()).filter(
      (c) => c.status === SupervisorCheckStatus.CLEAN || c.status === SupervisorCheckStatus.ISSUE_FIXED
    ).length;

    const todayActivities = cleaningActivities.filter((a) => !a.isArchived && a.businessDate === todayStr);
    const completedActivities = todayActivities.filter((a) => a.status === 'COMPLETED').length;

    const onsitePax = (attendance?.present || 0) + (attendance?.supportIn || 0) + (attendance?.emergency || 0);
    const targetManpower = config?.targetPax || COMPANY_SITE_INFO.teamTarget.totalManpower;

    const openAdHoc = adHocTasks.filter((a) => !a.isArchived && !isAdHocDone(a.status)).length;
    const openReq = opRequests.filter((r) => !['COMPLETED', 'CANCELLED'].includes(r.status)).length;
    const openComplaints = complaints.filter((c) => !c.isArchived && !['RESOLVED', 'CLOSED'].includes(c.status)).length;
    const openFeedback = feedbacks.filter((f) => !f.isArchived && ['NEW', 'OPEN', 'IN PROGRESS'].includes(f.status)).length;

    const activeMachines = machines.filter((m) => m.isActive !== false);
    const goodMachines = activeMachines.filter((m) => m.lastCondition === MachineCondition.GOOD).length;

    return {
      totalAreas: areas.length,
      checkedCount,
      passCount,
      todayActivities: todayActivities.length,
      completedActivities,
      onsitePax,
      targetManpower,
      openAdHocAndReq: openAdHoc + openReq,
      openComplaintsAndFb: openComplaints + openFeedback,
      goodMachines,
      totalMachines: activeMachines.length,
      reportsCount: clientReports.length,
      meetingsCount: clientMeetings.length
    };
  }, [
    operationalAreas,
    config,
    supervisorChecks,
    todayStr,
    cleaningActivities,
    attendance,
    adHocTasks,
    opRequests,
    complaints,
    feedbacks,
    machines,
    clientReports.length,
    clientMeetings.length
  ]);

  const clientModules = [
    { label: 'Client Area Inspection', desc: `${metrics.checkedCount}/${metrics.totalAreas} Checked Today`, route: '/supervisor-check', icon: MapPin },
    { label: 'Daily Cleaning Activity', desc: `${metrics.completedActivities} Photos & Logs Today`, route: '/daily-cleaning-activity', icon: ClipboardCheck },
    { label: 'Daily Attendance Report', desc: `${metrics.onsitePax}/${metrics.targetManpower} Onsite Manpower`, route: '/customer-attendance', icon: Users },
    { label: 'Customer Feedback', desc: 'Service Feedback Portal', route: '/feedback', icon: MessageSquare },
    { label: 'Complaints & CAPA', desc: `${metrics.openComplaintsAndFb} Active Items`, route: '/complaints', icon: ShieldAlert },
    { label: 'Client Requests / AD-HOC', desc: `${metrics.openAdHocAndReq} Active Requests`, route: '/ad-hoq', icon: ClipboardList },
    { label: 'Monthly Work Plan', desc: 'Scheduled SOW Calendar', route: '/monthly-work-plan', icon: CalendarDays },
    { label: 'Periodic Cleaning Tasks', desc: 'Daily / Weekly / Monthly SOW', route: '/tasks', icon: CheckCircle2 },
    { label: 'Toilet Inspection', desc: 'Restroom Quality Logs', route: '/toilet-inspection', icon: CheckCircle2 },
    { label: 'Client Issue Reports', desc: 'Facility Issue Summary', route: '/client-issue-report', icon: FileBarChart },
    { label: 'Weekly Customer Report', desc: 'Consolidated Weekly Report', route: '/customer-weekly-report', icon: Layers },
    { label: 'Client Documents & Reports', desc: `${metrics.reportsCount} Unified Reports`, route: '/client-report-center', icon: Layers },
    { label: 'Machine Inspection Reports', desc: `${metrics.goodMachines}/${metrics.totalMachines} Operational`, route: '/visual-machine-inspection', icon: Wrench },
    { label: 'Service Cards', desc: 'Signed Work Completion Cards', route: '/service-card', icon: FileSignature },
    { label: 'Client Meeting Records', desc: `${metrics.meetingsCount} Logged Meetings`, route: '/client-meetings', icon: Users },
    { label: 'Operation Master Calendar', desc: 'Live Cleaning & Audit Schedule', route: '/master-calendar', icon: Calendar }
  ];

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-slate-900 rounded-3xl p-6 md:p-8 text-white border border-slate-800 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
            <Building2 className="w-4 h-4" />
            <span>PORTAL 1 · CLIENT MANAGEMENT PORTAL</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight mt-1">
            {config?.siteName || COMPANY_SITE_INFO.clientSite}
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Service Provider: <strong className="text-white">{COMPANY_SITE_INFO.companyName}</strong> · Site Lead: <strong className="text-white">{COMPANY_SITE_INFO.siteSupervisor}</strong> · {formatDateKL(todayStr, 'display')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('/client-report-center')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold whitespace-nowrap"
          >
            Open Client Report Center
          </button>
          <button
            onClick={() => onNavigate('/ad-hoq')}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold border border-slate-700 whitespace-nowrap"
          >
            Submit AD-HOC Request
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <button onClick={() => onNavigate('/supervisor-check')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Area Inspection</p>
          <p className="text-xl font-black text-slate-900 font-mono tabular-nums mt-1">{metrics.checkedCount}/{metrics.totalAreas}</p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">{metrics.passCount} Passed</p>
        </button>

        <button onClick={() => onNavigate('/daily-cleaning-activity')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Daily Activities</p>
          <p className="text-xl font-black text-slate-900 font-mono tabular-nums mt-1">{metrics.completedActivities}/{metrics.todayActivities}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Verified Logs</p>
        </button>

        <button onClick={() => onNavigate('/customer-attendance')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Onsite Manpower</p>
          <p className="text-xl font-black text-slate-900 font-mono tabular-nums mt-1">{metrics.onsitePax}/{metrics.targetManpower}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Daily Attendance</p>
        </button>

        <button onClick={() => onNavigate('/ad-hoq')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Active Requests</p>
          <p className="text-xl font-black text-amber-700 font-mono tabular-nums mt-1">{metrics.openAdHocAndReq}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">AD-HOC & Facility</p>
        </button>

        <button onClick={() => onNavigate('/complaints')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Feedback & Issues</p>
          <p className="text-xl font-black text-rose-700 font-mono tabular-nums mt-1">{metrics.openComplaintsAndFb}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Open Tickets</p>
        </button>

        <button onClick={() => onNavigate('/client-report-center')} className="bg-white p-4 rounded-2xl border border-slate-200 text-left hover:border-blue-500 transition-colors">
          <p className="text-[11px] font-bold text-slate-500">Published Reports</p>
          <p className="text-xl font-black text-blue-700 font-mono tabular-nums mt-1">{metrics.reportsCount}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Weekly & Monthly</p>
        </button>
      </div>

      <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-black text-slate-900">Client Service Modules & Transparency Hub</h2>
          <p className="text-xs text-slate-500">
            Access inspection reports, attendance summaries, work plans, service cards, and client meeting minutes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {clientModules.map((mod) => (
            <button
              key={mod.route}
              onClick={() => onNavigate(mod.route)}
              className="p-4 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/30 transition-all text-left group bg-white flex items-start gap-3"
            >
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 group-hover:bg-blue-600 group-hover:text-white transition-colors shrink-0">
                <mod.icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{mod.label}</p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">{mod.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
