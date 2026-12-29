import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  X,
  MessageSquare,
  Lightbulb,
  GraduationCap,
  AlertTriangle,
  Monitor,
  Users,
  CheckSquare,
  ArrowRight,
  ClipboardList,
  ShieldAlert,
  Bell,
  ClipboardCheck,
  CreditCard,
  CalendarDays,
  MapPin
} from 'lucide-react';
import { subscribeToCollection } from '../services/db';
import { buildFacilityAreaCatalog, getCheckBusinessDate } from '../services/areaInspectionService';
import { getSystemToday } from '../utils/timezone';
import {
  CustomerFeedback,
  CustomerComplaint,
  AdHocTask,
  ReminderRecord,
  SystemImprovement,
  TrainingRecord,
  ClientIssueReport,
  Machine,
  Staff,
  Task,
  OperationalRequest,
  SupervisorCheck
} from '../types';
import { AreaItem } from '../types/taskMaster';

type SearchCategory =
  | 'ALL'
  | 'AREA_INSPECTION'
  | 'COMPLAINTS'
  | 'AD_HOC'
  | 'REMINDERS'
  | 'REQUESTS'
  | 'FEEDBACK'
  | 'ISSUES'
  | 'TRAINING'
  | 'IMPROVEMENT'
  | 'MACHINES'
  | 'STAFF'
  | 'TASKS';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string, extraData?: any) => void;
}

export default function GlobalSearchModal({ isOpen, onClose, onNavigate }: GlobalSearchModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<SearchCategory>('ALL');

  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [feedbacks, setFeedbacks] = useState<CustomerFeedback[]>([]);
  const [improvements, setImprovements] = useState<SystemImprovement[]>([]);
  const [trainings, setTrainings] = useState<TrainingRecord[]>([]);
  const [issues, setIssues] = useState<ClientIssueReport[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [opRequests, setOpRequests] = useState<OperationalRequest[]>([]);
  const [supervisorChecks, setSupervisorChecks] = useState<SupervisorCheck[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);

  useEffect(() => {
    if (!isOpen) return;

    const unsubs = [
      subscribeToCollection('customerComplaints', data => setComplaints(data as CustomerComplaint[])),
      subscribeToCollection('adHocTasks', data => setAdHocTasks(data as AdHocTask[])),
      subscribeToCollection('reminders', data => setReminders(data as ReminderRecord[])),
      subscribeToCollection('customerFeedback', data => setFeedbacks(data as CustomerFeedback[])),
      subscribeToCollection('systemImprovements', data => setImprovements(data as SystemImprovement[])),
      subscribeToCollection('trainingSessions', data => setTrainings(data as TrainingRecord[])),
      subscribeToCollection('clientIssueReports', data => setIssues(data as ClientIssueReport[])),
      subscribeToCollection('machines', data => setMachines(data as Machine[])),
      subscribeToCollection('staff', data => setStaffList(data as Staff[])),
      subscribeToCollection('tasks', data => setTasks(data as Task[])),
      subscribeToCollection('operationalRequests', data => setOpRequests(data as OperationalRequest[])),
      subscribeToCollection('supervisorChecks', data => setSupervisorChecks(data as SupervisorCheck[])),
      subscribeToCollection('operationalAreas', data => setOperationalAreas(data as AreaItem[]))
    ];

    return () => unsubs.forEach(u => u());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const query = searchTerm.trim().toLowerCase();

  // Employee 360 Quick Dossier Matches
  const matchedEmployeeDossiers = useMemo(() => {
    if (!query || (selectedFilter !== 'ALL' && selectedFilter !== 'STAFF')) return [];
    return staffList
      .filter(
        s =>
          (s.name || '').toLowerCase().includes(query) ||
          (s.employeeId || '').toLowerCase().includes(query) ||
          (s.standardArea || '').toLowerCase().includes(query) ||
          (s.accessCardNumber || '').toLowerCase().includes(query)
      )
      .slice(0, 3);
  }, [query, selectedFilter, staffList]);

  const results = useMemo(() => {
    if (!query) return [];

    const items: Array<{
      id: string;
      category: Exclude<SearchCategory, 'ALL'>;
      title: string;
      subtitle: string;
      status?: string;
      targetTab: string;
      extraData?: any;
    }> = [];

    if (selectedFilter === 'ALL' || selectedFilter === 'AREA_INSPECTION') {
      const today = getSystemToday();
      const todayCheckMap = new Map<string, SupervisorCheck>();
      supervisorChecks.forEach(c => {
        if (getCheckBusinessDate(c) === today && c.location) {
          todayCheckMap.set(c.location.trim().toLowerCase(), c);
        }
      });

      if (
        'area inspection walk daily check'.includes(query) ||
        query.includes('area inspection') ||
        query.includes('walk')
      ) {
        items.push({
          id: 'area-inspection-module',
          category: 'AREA_INSPECTION',
          title: 'Daily Walk-Around Area Inspection Checklist',
          subtitle: `Inspect all facility zones today (${today})`,
          status: `${todayCheckMap.size} CHECKED TODAY`,
          targetTab: '/supervisor-check'
        });
      }

      buildFacilityAreaCatalog(operationalAreas).forEach(area => {
        if (
          area.name.toLowerCase().includes(query) ||
          area.zone.toLowerCase().includes(query)
        ) {
          const todayLog = todayCheckMap.get(area.name.trim().toLowerCase());
          items.push({
            id: `area-${area.key}`,
            category: 'AREA_INSPECTION',
            title: area.name,
            subtitle: `Zone: ${area.zone} • Daily Area Inspection`,
            status: todayLog ? String(todayLog.status).toUpperCase() : 'UNCHECKED TODAY',
            targetTab: '/supervisor-check'
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'COMPLAINTS') {
      complaints.forEach(c => {
        if (c.isArchived) return;
        const match =
          (c.complaintId || '').toLowerCase().includes(query) ||
          (c.title || '').toLowerCase().includes(query) ||
          (c.description || '').toLowerCase().includes(query) ||
          (c.areaLocation || '').toLowerCase().includes(query) ||
          (c.customerDepartment || '').toLowerCase().includes(query) ||
          (c.relatedEmployeeName || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: c.id,
            category: 'COMPLAINTS',
            title: `${c.complaintId}: ${c.title}`,
            subtitle: `${c.areaLocation} • Dept: ${c.customerDepartment} • Cleaner: ${c.relatedEmployeeName || 'General'}`,
            status: c.status,
            targetTab: '/complaints',
            extraData: { staffFilter: c.relatedEmployeeName || c.complaintId }
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'AD_HOC') {
      adHocTasks.forEach(a => {
        if (a.isArchived) return;
        const match =
          (a.adHocId || '').toLowerCase().includes(query) ||
          (a.taskTitle || '').toLowerCase().includes(query) ||
          (a.description || '').toLowerCase().includes(query) ||
          (a.area || '').toLowerCase().includes(query) ||
          (a.requestorName || '').toLowerCase().includes(query) ||
          (a.assignedCleaners || []).some(cl => cl.name.toLowerCase().includes(query));
        if (match) {
          items.push({
            id: a.id,
            category: 'AD_HOC',
            title: `${a.adHocId || 'AD-HOC'}: ${a.taskTitle || a.description.slice(0, 55)}`,
            subtitle: `Area: ${a.area} • Requestor: ${a.requestorName} (${a.requestorDepartment})`,
            status: String(a.status).toUpperCase(),
            targetTab: '/ad-hoq',
            extraData: a
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'REMINDERS') {
      reminders.forEach(rem => {
        const match =
          (rem.reminderId || '').toLowerCase().includes(query) ||
          (rem.title || '').toLowerCase().includes(query) ||
          (rem.message || '').toLowerCase().includes(query) ||
          (rem.category || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: rem.id,
            category: 'REMINDERS',
            title: `${rem.reminderId}: ${rem.title}`,
            subtitle: `Due: ${rem.dueDate} ${rem.dueTime} MYT • ${rem.category}`,
            status: rem.isCompleted ? 'COMPLETED' : rem.isActive ? 'ACTIVE' : 'PAUSED',
            targetTab: '/reminders',
            extraData: rem
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'REQUESTS') {
      opRequests.forEach(r => {
        const match =
          (r.requestId || '').toLowerCase().includes(query) ||
          (r.title || '').toLowerCase().includes(query) ||
          (r.location || '').toLowerCase().includes(query) ||
          (r.itemOrWork || '').toLowerCase().includes(query) ||
          (r.requestorName || '').toLowerCase().includes(query) ||
          (r.assignedDepartment || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: r.id,
            category: 'REQUESTS',
            title: r.title,
            subtitle: `${r.requestId} • ${r.location} • Dept: ${r.assignedDepartment}`,
            status: r.status,
            targetTab: '/request-management',
            extraData: r
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'FEEDBACK') {
      feedbacks.forEach(f => {
        const match =
          (f.feedbackId || '').toLowerCase().includes(query) ||
          (f.description || '').toLowerCase().includes(query) ||
          (f.customerDept || '').toLowerCase().includes(query) ||
          (f.areaLocation || '').toLowerCase().includes(query) ||
          (f.assignedCleanerName || '').toLowerCase().includes(query) ||
          (f.feedbackType || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: f.id,
            category: 'FEEDBACK',
            title: `${f.feedbackType}: ${f.description?.slice(0, 60)}`,
            subtitle: `${f.feedbackId} • ${f.customerDept || 'General'} • Area: ${f.areaLocation || 'N/A'}`,
            status: f.status,
            targetTab: '/feedback',
            extraData: f
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'ISSUES') {
      issues.forEach(iss => {
        const match =
          (iss.reportId || '').toLowerCase().includes(query) ||
          (iss.issueTitle || '').toLowerCase().includes(query) ||
          (iss.issueDescription || '').toLowerCase().includes(query) ||
          (iss.area || '').toLowerCase().includes(query) ||
          (iss.category || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: iss.id,
            category: 'ISSUES',
            title: iss.issueTitle || 'Service Issue',
            subtitle: `${iss.reportId || 'ISSUE'} • ${iss.area || 'Site'} • Priority: ${iss.priority}`,
            status: iss.status,
            targetTab: '/client-issue-report',
            extraData: iss
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'TRAINING') {
      trainings.forEach(t => {
        const match =
          (t.trainingId || '').toLowerCase().includes(query) ||
          (t.trainingTopic || '').toLowerCase().includes(query) ||
          (t.trainer || '').toLowerCase().includes(query) ||
          (t.location || '').toLowerCase().includes(query) ||
          (t.workerAttendance || []).some(w => w.staffName?.toLowerCase().includes(query));
        if (match) {
          items.push({
            id: t.id,
            category: 'TRAINING',
            title: t.trainingTopic,
            subtitle: `${t.trainingId || 'TRN'} • ${t.trainingDate} • Trainer: ${t.trainer}`,
            status: t.status,
            targetTab: '/training',
            extraData: t
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'IMPROVEMENT') {
      improvements.forEach(imp => {
        const match =
          (imp.improvementId || '').toLowerCase().includes(query) ||
          (imp.currentProblem || '').toLowerCase().includes(query) ||
          (imp.suggestedImprovement || '').toLowerCase().includes(query) ||
          (imp.area || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: imp.id,
            category: 'IMPROVEMENT',
            title: `Improvement: ${imp.suggestedImprovement?.slice(0, 60)}`,
            subtitle: `${imp.improvementId} • Area: ${imp.area || 'Site'}`,
            status: imp.status,
            targetTab: '/system-improvement',
            extraData: imp
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'MACHINES') {
      machines.forEach(m => {
        const match =
          (m.name || '').toLowerCase().includes(query) ||
          (m.serialNumber || '').toLowerCase().includes(query) ||
          (m.type || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: m.id,
            category: 'MACHINES',
            title: m.name,
            subtitle: `S/N: ${m.serialNumber || 'N/A'} • Type: ${m.type}`,
            status: m.lastCondition,
            targetTab: '/machines',
            extraData: m
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'STAFF') {
      staffList.forEach(st => {
        const match =
          (st.name || '').toLowerCase().includes(query) ||
          (st.employeeId || '').toLowerCase().includes(query) ||
          (st.standardArea || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: st.id,
            category: 'STAFF',
            title: st.name,
            subtitle: `ID: ${st.employeeId || 'N/A'} • Area: ${st.standardArea || 'General'}`,
            status: st.status || (st.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
            targetTab: '/employees',
            extraData: { staffId: st.id, initialProfileTab: 'PROFILE' }
          });
        }
      });
    }

    if (selectedFilter === 'ALL' || selectedFilter === 'TASKS') {
      tasks.forEach(tsk => {
        const match =
          (tsk.name || '').toLowerCase().includes(query) ||
          (tsk.area || '').toLowerCase().includes(query) ||
          (tsk.category || '').toLowerCase().includes(query);
        if (match) {
          items.push({
            id: tsk.id,
            category: 'TASKS',
            title: tsk.name,
            subtitle: `Area: ${tsk.area} • Freq: ${tsk.frequency}`,
            status: tsk.status,
            targetTab: '/tasks',
            extraData: tsk
          });
        }
      });
    }

    return items.slice(0, 35);
  }, [
    query,
    selectedFilter,
    complaints,
    adHocTasks,
    reminders,
    feedbacks,
    issues,
    trainings,
    improvements,
    machines,
    staffList,
    tasks,
    opRequests,
    supervisorChecks,
    operationalAreas
  ]);

  if (!isOpen) return null;

  const filterList: SearchCategory[] = [
    'ALL',
    'AREA_INSPECTION',
    'COMPLAINTS',
    'AD_HOC',
    'REMINDERS',
    'REQUESTS',
    'FEEDBACK',
    'ISSUES',
    'TRAINING',
    'IMPROVEMENT',
    'MACHINES',
    'STAFF',
    'TASKS'
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh] mt-4 sm:mt-10"
      >
        {/* Search Header */}
        <div className="p-4 border-b border-slate-100 flex items-center gap-3 bg-slate-900 text-white">
          <Search className="w-5 h-5 text-blue-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Employee, Complaint (CMP-...), Ad-Hoc (ADH-...), Reminder, Request, Machine..."
            className="w-full bg-transparent text-sm sm:text-base text-white placeholder-slate-400 focus:outline-none"
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm('')} className="p-1 text-slate-400 hover:text-white rounded-lg">
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors text-xs font-bold shrink-0 ml-1"
          >
            ESC
          </button>
        </div>

        {/* Filter Pills */}
        <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto text-xs">
          {filterList.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedFilter(cat)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all ${
                selectedFilter === cat
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="overflow-y-auto p-3 space-y-2.5 flex-1">
          {/* Employee 360° Quick Dossier Cards */}
          {matchedEmployeeDossiers.map(emp => (
            <div
              key={`dossier-${emp.id}`}
              className="p-3.5 rounded-2xl border border-blue-200 bg-blue-50/50 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#0B4068] text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {emp.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      {emp.name} <span className="text-blue-700 font-bold">({emp.employeeId || 'EMP'})</span>
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {emp.position || 'Cleaner'} • Area: {emp.standardArea || 'General'} • Status: {emp.status || 'ACTIVE'}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-black uppercase text-blue-700 bg-white px-2 py-0.5 rounded-md border border-blue-200 shrink-0">
                  360° Dossier
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {[
                  { label: 'Profile', tab: 'PROFILE', icon: Users },
                  { label: 'Complaints', tab: 'COMPLAINTS', icon: ShieldAlert },
                  { label: 'Attendance', tab: 'ATTENDANCE', icon: CalendarDays },
                  { label: 'Access Card', tab: 'CARD', icon: CreditCard },
                  { label: 'Training', tab: 'TRAINING', icon: GraduationCap },
                  { label: 'Tasks', tab: 'TASKS', icon: CheckSquare }
                ].map(jump => (
                  <button
                    key={jump.tab}
                    onClick={() => {
                      onNavigate('/employees', { staffId: emp.id, initialProfileTab: jump.tab });
                      onClose();
                    }}
                    className="px-2 py-1.5 bg-white hover:bg-[#0B4068] hover:text-white border border-slate-200 rounded-xl text-[10px] font-bold text-slate-700 flex items-center justify-center gap-1 transition-colors"
                  >
                    <jump.icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{jump.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}

          {searchTerm.trim().length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <Search className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p className="text-xs font-bold text-slate-600">Enterprise Global Operations Search</p>
              <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                Search cleaner names for a 360° quick dossier, or type <strong className="text-blue-600">CMP-2026</strong>, <strong className="text-blue-600">ADH-2026</strong>, <strong className="text-blue-600">REM-2026</strong>, or any area.
              </p>
            </div>
          ) : results.length === 0 && matchedEmployeeDossiers.length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <p className="text-xs font-bold text-slate-600">No records found matching "{searchTerm}"</p>
              <p className="text-[11px] text-slate-400 mt-1">Try searching by ID code, keyword, area, or cleaner name.</p>
            </div>
          ) : (
            results.map((res) => (
              <button
                key={`${res.category}-${res.id}`}
                onClick={() => {
                  onNavigate(res.targetTab, res.extraData);
                  onClose();
                }}
                className="w-full text-left p-3.5 rounded-2xl border border-slate-200/80 hover:border-blue-500 hover:bg-blue-50/40 transition-all flex items-center justify-between group bg-white"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="p-2 rounded-xl bg-slate-100 group-hover:bg-blue-600 group-hover:text-white transition-colors shrink-0 mt-0.5 text-slate-700">
                    {res.category === 'AREA_INSPECTION' && <MapPin className="w-4 h-4" />}
                    {res.category === 'COMPLAINTS' && <ShieldAlert className="w-4 h-4" />}
                    {res.category === 'AD_HOC' && <ClipboardCheck className="w-4 h-4" />}
                    {res.category === 'REMINDERS' && <Bell className="w-4 h-4" />}
                    {res.category === 'REQUESTS' && <ClipboardList className="w-4 h-4" />}
                    {res.category === 'FEEDBACK' && <MessageSquare className="w-4 h-4" />}
                    {res.category === 'ISSUES' && <AlertTriangle className="w-4 h-4" />}
                    {res.category === 'TRAINING' && <GraduationCap className="w-4 h-4" />}
                    {res.category === 'IMPROVEMENT' && <Lightbulb className="w-4 h-4" />}
                    {res.category === 'MACHINES' && <Monitor className="w-4 h-4" />}
                    {res.category === 'STAFF' && <Users className="w-4 h-4" />}
                    {res.category === 'TASKS' && <CheckSquare className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {res.category}
                      </span>
                      {res.status && (
                        <span className="text-[10px] font-bold text-blue-600">
                          [{res.status}]
                        </span>
                      )}
                    </div>
                    <p className="font-bold text-xs text-slate-900 mt-1 truncate">{res.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">{res.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-slate-400 group-hover:text-blue-600 shrink-0 ml-3">
                  <span className="text-[10px] font-bold hidden sm:inline">Open</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </button>
            ))
          )}
        </div>

        <div className="p-3 bg-slate-50 border-t border-slate-200 text-right">
          <p className="text-[10px] text-slate-400 font-medium">
            Pressing an item navigates immediately to its record module.
          </p>
        </div>
      </div>
    </div>
  );
}
