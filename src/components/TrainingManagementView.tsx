import React, { useState, useEffect, useMemo } from 'react';
import { 
  GraduationCap, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Share2, 
  Download, 
  Calendar as CalendarIcon, 
  User, 
  MapPin, 
  Building, 
  Tag, 
  ChevronRight, 
  X, 
  Save, 
  Archive, 
  RefreshCw, 
  Bell, 
  Check, 
  AlertTriangle, 
  BookOpen, 
  Grid, 
  ListFilter,
  Award,
  Layers,
  ChevronDown
} from 'lucide-react';
import { 
  format, 
  startOfWeek, 
  endOfWeek, 
  startOfMonth, 
  endOfMonth, 
  isWithinInterval, 
  parseISO, 
  addDays,
  differenceInDays
} from 'date-fns';
import { subscribeToCollection, addDocument, updateDocument, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { TrainingRecord, TrainingTopic, TrainingRecordStatus, TrainingParticipant, Staff } from '../types';
import { INITIAL_TRAINING_TOPICS } from '../constants/trainingTopics';
import { generateTrainingSessionPDF } from '../services/trainingPdfService';
import { logAuditEvent } from '../services/auditService';
import { BRAND } from '../constants/brand';
import { useSaveTransaction, SaveButton, SaveStatusBanner, DeleteConfirmModal } from './common/SaveActionControls';

const TRAINING_TYPES = [
  'Classroom',
  'Hands-on / On-Job',
  'Refresher',
  'Safety Briefing',
  'Toolbox Meeting'
] as const;

export default function TrainingManagementView({ onSelectCleaner }: { onSelectCleaner?: (staff: Staff) => void }) {
  // Master Datasets
  const [sessions, setSessions] = useState<TrainingRecord[]>([]);
  const [topics, setTopics] = useState<TrainingTopic[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);

  // Sub-Navigation Tabs
  const [activeTab, setActiveTab] = useState<'calendar' | 'matrix' | 'records' | 'topics'>('calendar');
  
  // Calendar Filter
  const [calendarFilter, setCalendarFilter] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'UPCOMING' | 'OVERDUE'>('UPCOMING');

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTopic, setFilterTopic] = useState('ALL');

  // Modals
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [editingSession, setEditingSession] = useState<TrainingRecord | null>(null);
  const [showTopicModal, setShowTopicModal] = useState(false);
  const [editingTopic, setEditingTopic] = useState<TrainingTopic | null>(null);
  const [saving, setSaving] = useState(false);

  // Session Form
  const [sessionForm, setSessionForm] = useState<Partial<TrainingRecord>>({
    trainingDate: format(new Date(), 'yyyy-MM-dd'),
    trainingTime: '10:00',
    trainingTopic: 'General Cleaning',
    trainer: BRAND.supervisorName,
    location: 'Training Area / Site',
    trainingType: 'Hands-on / On-Job',
    trainingNotes: '',
    workerAttendance: [],
    status: 'Scheduled',
    remarks: '',
    nextTrainingDate: format(addDays(new Date(), 90), 'yyyy-MM-dd'),
    isArchived: false,
  });

  // Topic Form
  const [topicForm, setTopicForm] = useState<Partial<TrainingTopic>>({
    title: '',
    category: 'Operations',
    durationMinutes: 45,
    description: '',
    isArchived: false,
  });

  useEffect(() => {
    const unsubSessions = subscribeToCollection('trainingSessions', (data) => {
      setSessions(data as TrainingRecord[]);
      setLoading(false);
    });

    const unsubTopics = subscribeToCollection('trainingTopics', (data) => {
      const dbTopics = data as TrainingTopic[];
      if (dbTopics.length === 0) {
        // Fallback to initial topics
        setTopics(INITIAL_TRAINING_TOPICS.map(t => ({
          id: t.id,
          code: t.code,
          title: t.title,
          category: t.category,
          durationMinutes: t.durationMinutes,
          description: t.description,
          isArchived: false,
          createdAt: new Date(),
        })));
      } else {
        setTopics(dbTopics);
      }
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList(data as Staff[]);
    });

    return () => {
      unsubSessions();
      unsubTopics();
      unsubStaff();
    };
  }, []);

  // Generate Sequential ID
  const getNextSessionId = () => {
    const currentYear = format(new Date(), 'yyyy');
    const existing = sessions
      .map(s => s.trainingId)
      .filter(id => id && id.startsWith(`TRN-${currentYear}-`));

    let maxNum = 0;
    existing.forEach(id => {
      const parts = id.split('-');
      if (parts.length === 3) {
        const n = parseInt(parts[2], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    return `TRN-${currentYear}-${String(maxNum + 1).padStart(4, '0')}`;
  };

  // Open Session Modal
  const handleOpenNewSession = () => {
    setEditingSession(null);
    setSessionForm({
      trainingId: getNextSessionId(),
      trainingDate: format(new Date(), 'yyyy-MM-dd'),
      trainingTime: '10:00',
      trainingTopic: topics[0]?.title || 'General Cleaning',
      trainer: BRAND.supervisorName,
      location: 'Site Training Room',
      trainingType: 'Hands-on / On-Job',
      trainingNotes: '',
      workerAttendance: staffList.map(st => ({
        staffId: st.id,
        staffName: st.name,
        employeeId: st.employeeId || '',
        signed: false,
        score: 'Competent',
        remarks: ''
      })),
      status: 'Scheduled',
      remarks: '',
      nextTrainingDate: format(addDays(new Date(), 90), 'yyyy-MM-dd'),
      isArchived: false,
    });
    setShowSessionModal(true);
  };

  const handleOpenEditSession = (session: TrainingRecord) => {
    setEditingSession(session);
    setSessionForm({ ...session });
    setShowSessionModal(true);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingSession) {
        await saveDocumentVerified('trainingSessions', editingSession.id, {
          ...sessionForm,
          updatedAt: new Date()
        }, {
          module: 'Training',
          action: 'UPDATE',
          user: BRAND.supervisorName,
          details: `Updated session: ${sessionForm.status} (${editingSession.trainingTopic})`
        });
      } else {
        const id = sessionForm.trainingId || getNextSessionId();
        await addDocumentVerified('trainingSessions', {
          ...sessionForm,
          trainingId: id,
          isArchived: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        }, {
          module: 'Training',
          action: 'CREATE',
          user: BRAND.supervisorName,
          details: `Created training session with ${sessionForm.workerAttendance?.length || 0} participants`
        });
      }
      setShowSessionModal(false);
    } catch (err) {
      console.error('Failed to save training session:', err);
      alert('Failed to save training session. Please check your connection and retry.');
    } finally {
      setSaving(false);
    }
  };

  // Toggle participant attendance
  const toggleParticipant = (staffId: string) => {
    const list = [...(sessionForm.workerAttendance || [])];
    const idx = list.findIndex(p => p.staffId === staffId);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      const st = staffList.find(s => s.id === staffId);
      if (st) {
        list.push({
          staffId: st.id,
          staffName: st.name,
          employeeId: st.employeeId || '',
          signed: true,
          score: 'Competent'
        });
      }
    }
    setSessionForm({ ...sessionForm, workerAttendance: list });
  };

  // Topics management
  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topicForm.title?.trim()) return;
    setSaving(true);
    try {
      if (editingTopic) {
        await saveDocumentVerified('trainingTopics', editingTopic.id, {
          ...topicForm,
          updatedAt: new Date(),
        }, {
          module: 'Training',
          action: 'UPDATE',
          user: BRAND.supervisorName,
          details: `Updated training topic: ${topicForm.title}`
        });
      } else {
        await addDocumentVerified('trainingTopics', {
          ...topicForm,
          isArchived: false,
          createdAt: new Date(),
        }, {
          module: 'Training',
          action: 'CREATE',
          user: BRAND.supervisorName,
          details: `Added new training topic: ${topicForm.title}`
        });
      }
      setShowTopicModal(false);
    } catch (err) {
      console.error('Failed to save topic:', err);
      alert('Failed to save topic. Please check connection and retry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPDF = (session: TrainingRecord) => {
    const doc = generateTrainingSessionPDF(session);
    doc.save(`Training_${session.trainingId || 'Record'}.pdf`);
  };

  // Reminders calculation
  const reminders = useMemo(() => {
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');
    const upcoming3Days = format(addDays(today, 3), 'yyyy-MM-dd');

    const upcomingSessions = sessions.filter(s => 
      !s.isArchived && 
      s.status === 'Scheduled' && 
      s.trainingDate >= todayStr && 
      s.trainingDate <= upcoming3Days
    );

    const overdueSessions = sessions.filter(s => 
      !s.isArchived && 
      s.status === 'Scheduled' && 
      s.trainingDate < todayStr
    );

    return { upcomingSessions, overdueSessions };
  }, [sessions]);

  // Filtered Sessions for Calendar & Records
  const filteredSessions = useMemo(() => {
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');

    return sessions.filter(s => {
      if (s.isArchived) return false;

      // Topic filter
      if (filterTopic !== 'ALL' && s.trainingTopic !== filterTopic) return false;

      // Calendar timeframe filter
      if (activeTab === 'calendar') {
        if (calendarFilter === 'TODAY' && s.trainingDate !== todayStr) return false;
        if (calendarFilter === 'WEEK') {
          const sDate = parseISO(s.trainingDate);
          if (!isWithinInterval(sDate, { start: startOfWeek(today, { weekStartsOn: 1 }), end: endOfWeek(today, { weekStartsOn: 1 }) })) {
            return false;
          }
        }
        if (calendarFilter === 'MONTH') {
          const sDate = parseISO(s.trainingDate);
          if (!isWithinInterval(sDate, { start: startOfMonth(today), end: endOfMonth(today) })) {
            return false;
          }
        }
        if (calendarFilter === 'UPCOMING' && (s.trainingDate < todayStr || s.status === 'Completed')) return false;
        if (calendarFilter === 'OVERDUE' && (s.trainingDate >= todayStr || s.status === 'Completed')) return false;
      }

      // Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const match = 
          (s.trainingId || '').toLowerCase().includes(q) ||
          (s.trainingTopic || '').toLowerCase().includes(q) ||
          (s.trainer || '').toLowerCase().includes(q) ||
          (s.location || '').toLowerCase().includes(q) ||
          (s.workerAttendance || []).some(w => w.staffName.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    }).sort((a, b) => (b.trainingDate || '').localeCompare(a.trainingDate || ''));
  }, [sessions, activeTab, calendarFilter, filterTopic, searchTerm]);

  // Matrix calculation
  // Rows: Staff, Columns: Topics
  const activeTopics = useMemo(() => topics.filter(t => !t.isArchived), [topics]);
  const activeStaff = useMemo(() => staffList.filter(s => s.isActive !== false), [staffList]);

  const matrixData = useMemo(() => {
    // For each staff member, determine status for each topic
    return activeStaff.map(staff => {
      const topicStatusMap: Record<string, 'completed' | 'scheduled' | 'not_completed'> = {};

      activeTopics.forEach(top => {
        // Check if staff completed this topic in any session
        const completedSession = sessions.find(s => 
          s.trainingTopic === top.title &&
          s.status === 'Completed' &&
          (s.workerAttendance || []).some(w => w.staffId === staff.id || w.staffName?.toLowerCase() === staff.name?.toLowerCase())
        );

        if (completedSession) {
          topicStatusMap[top.title] = 'completed';
        } else {
          const scheduledSession = sessions.find(s => 
            s.trainingTopic === top.title &&
            s.status === 'Scheduled' &&
            (s.workerAttendance || []).some(w => w.staffId === staff.id || w.staffName?.toLowerCase() === staff.name?.toLowerCase())
          );
          if (scheduledSession) {
            topicStatusMap[top.title] = 'scheduled';
          } else {
            topicStatusMap[top.title] = 'not_completed';
          }
        }
      });

      const completedCount = Object.values(topicStatusMap).filter(v => v === 'completed').length;
      const progressPct = Math.round((completedCount / (activeTopics.length || 1)) * 100);

      return {
        staff,
        topicStatusMap,
        completedCount,
        progressPct
      };
    });
  }, [activeStaff, activeTopics, sessions]);

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-indigo-50 text-indigo-700">
              <GraduationCap className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Cleaner Training Management
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Standard operating procedures, machine safety competency, training calendar & skills matrix.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={handleOpenNewSession}
            className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>+ Record Training</span>
          </button>
        </div>
      </div>

      {/* Automated Reminders Banner */}
      {(reminders.upcomingSessions.length > 0 || reminders.overdueSessions.length > 0) && (
        <div className="space-y-2">
          {reminders.upcomingSessions.map(s => (
            <div
              key={s.id}
              className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-2xl flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-xl bg-blue-600 text-white">
                  <Bell className="w-4 h-4" />
                </span>
                <div>
                  <span className="font-extrabold text-blue-900">🔔 UPCOMING TRAINING: </span>
                  <span className="font-bold text-blue-800">{s.trainingTopic}</span>
                  <span className="text-blue-700 ml-1">
                    due on {s.trainingDate} ({s.workerAttendance?.length || 0} Cleaners registered)
                  </span>
                </div>
              </div>
              <button
                onClick={() => handleOpenEditSession(s)}
                className="px-3 py-1 bg-blue-600 text-white rounded-xl font-bold text-[11px] shrink-0"
              >
                View Session
              </button>
            </div>
          ))}

          {reminders.overdueSessions.map(s => (
            <div
              key={s.id}
              className="p-3.5 bg-red-50/80 border border-red-200 rounded-2xl flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-xl bg-red-600 text-white">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div>
                  <span className="font-extrabold text-red-900">⚠️ OVERDUE TRAINING SESSION: </span>
                  <span className="font-bold text-red-800">{s.trainingTopic}</span>
                  <span className="text-red-700 ml-1">scheduled for {s.trainingDate} is pending completion</span>
                </div>
              </div>
              <button
                onClick={() => handleOpenEditSession(s)}
                className="px-3 py-1 bg-red-600 text-white rounded-xl font-bold text-[11px] shrink-0"
              >
                Complete Now
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Main Tabs Navigation */}
      <div className="bg-white p-2.5 rounded-2xl border border-slate-200/80 flex items-center gap-2 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveTab('calendar')}
          className={`px-4 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'calendar' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <CalendarIcon className="w-3.5 h-3.5" />
          <span>Training Calendar</span>
        </button>

        <button
          onClick={() => setActiveTab('matrix')}
          className={`px-4 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'matrix' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Skills Matrix</span>
        </button>

        <button
          onClick={() => setActiveTab('records')}
          className={`px-4 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'records' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Training Sessions Ledger ({sessions.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('topics')}
          className={`px-4 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'topics' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Training Topics Master ({topics.length})</span>
        </button>
      </div>

      {/* TAB 1: CALENDAR VIEW */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          {/* Calendar Timeframe Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 text-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['ALL', 'TODAY', 'WEEK', 'MONTH', 'UPCOMING', 'OVERDUE'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setCalendarFilter(f)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                    calendarFilter === f ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f === 'WEEK' ? 'THIS WEEK' : f === 'MONTH' ? 'THIS MONTH' : f}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search topic or trainer..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
              />
            </div>
          </div>

          {/* Sessions List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredSessions.length === 0 ? (
              <div className="col-span-2 p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200">
                <CalendarIcon className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-bold text-slate-700">No Training Sessions in this timeframe</p>
                <p className="text-xs text-slate-400 mt-1">Schedule a session to keep your cleaning staff certified.</p>
                <button
                  onClick={handleOpenNewSession}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 inline-flex items-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Schedule Training</span>
                </button>
              </div>
            ) : (
              filteredSessions.map(s => (
                <div
                  key={s.id}
                  className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="font-extrabold text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                        {s.trainingId}
                      </span>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase ${
                        s.status === 'Completed' ? 'bg-emerald-50 text-emerald-700' :
                        s.status === 'Postponed' ? 'bg-amber-50 text-amber-700' :
                        'bg-blue-50 text-blue-700'
                      }`}>
                        {s.status}
                      </span>
                    </div>

                    <h3 className="font-extrabold text-slate-900 text-sm mt-2">{s.trainingTopic}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{s.trainingType} • {s.location}</p>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="flex items-center gap-1 font-bold">
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" /> {s.trainingDate} {s.trainingTime}
                      </span>
                      <span>•</span>
                      <span>Trainer: <strong>{s.trainer}</strong></span>
                      <span>•</span>
                      <span>Attendees: <strong>{s.workerAttendance?.length || 0} Cleaners</strong></span>
                    </div>

                    {s.trainingNotes && (
                      <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mt-2.5">
                        {s.trainingNotes}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 mt-3 flex items-center justify-between">
                    <button
                      onClick={() => handleDownloadPDF(s)}
                      className="text-xs font-bold text-slate-600 hover:text-blue-600 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>
                    <button
                      onClick={() => handleOpenEditSession(s)}
                      className="px-3 py-1 bg-slate-100 hover:bg-blue-600 hover:text-white rounded-xl text-xs font-bold text-slate-700 transition-colors"
                    >
                      View / Attendance
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SKILLS MATRIX */}
      {activeTab === 'matrix' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-extrabold text-sm text-slate-900">Cleaner Competency & Training Matrix</h2>
              <p className="text-xs text-slate-500">
                Identify competency gaps across the workforce at a glance.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-bold">
              <span className="flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> ✓ Completed
              </span>
              <span className="flex items-center gap-1 text-blue-700">
                <Clock className="w-3.5 h-3.5" /> ○ Scheduled
              </span>
              <span className="flex items-center gap-1 text-slate-400">
                <X className="w-3.5 h-3.5" /> × Gap
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white font-bold">
                  <th className="p-3 sticky left-0 bg-slate-900 z-10 min-w-[140px]">Cleaner Name</th>
                  <th className="p-3 text-center min-w-[70px]">Comp %</th>
                  {activeTopics.map(t => (
                    <th key={t.id} className="p-2.5 text-center min-w-[100px] border-l border-slate-800" title={t.description}>
                      <span className="block truncate max-w-[90px]">{t.title}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixData.map(row => (
                  <tr key={row.staff.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3 font-bold text-slate-900 sticky left-0 bg-white shadow-xs z-10">
                      <div className="flex items-center justify-between">
                        <span>{row.staff.name}</span>
                        {onSelectCleaner && (
                          <button
                            onClick={() => onSelectCleaner(row.staff)}
                            className="text-[10px] text-blue-600 font-normal hover:underline ml-1"
                          >
                            Profile
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-normal block">
                        {row.staff.standardArea || 'Site Cleaner'}
                      </span>
                    </td>
                    <td className="p-3 text-center font-extrabold text-blue-700 bg-slate-50/50">
                      {row.progressPct}%
                    </td>
                    {activeTopics.map(t => {
                      const st = row.topicStatusMap[t.title];
                      return (
                        <td key={t.id} className="p-2.5 text-center border-l border-slate-100">
                          {st === 'completed' ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs" title="Completed">
                              ✓
                            </span>
                          ) : st === 'scheduled' ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold text-xs" title="Scheduled">
                              ○
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400 text-xs" title="Not Completed">
                              —
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SESSIONS LEDGER */}
      {activeTab === 'records' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-3xl border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search session ID, topic, trainer..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={filterTopic}
                onChange={(e) => setFilterTopic(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              >
                <option value="ALL">All Topics</option>
                {topics.map(t => (
                  <option key={t.id} value={t.title}>{t.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white font-bold">
                    <th className="p-3">Session ID</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Topic</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Trainer</th>
                    <th className="p-3">Attendees</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSessions.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 font-extrabold text-blue-700">{s.trainingId}</td>
                      <td className="p-3 text-slate-700">{s.trainingDate}</td>
                      <td className="p-3 font-bold text-slate-900">{s.trainingTopic}</td>
                      <td className="p-3 text-slate-600">{s.trainingType}</td>
                      <td className="p-3 text-slate-700">{s.trainer}</td>
                      <td className="p-3 font-bold text-slate-800">
                        {s.workerAttendance?.length || 0} Cleaners
                      </td>
                      <td className="p-3">
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded uppercase ${
                          s.status === 'Completed' ? 'bg-emerald-50 text-emerald-700' :
                          s.status === 'Postponed' ? 'bg-amber-50 text-amber-700' :
                          'bg-blue-50 text-blue-700'
                        }`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-1">
                        <button
                          onClick={() => handleDownloadPDF(s)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg"
                          title="PDF Attendance Sheet"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleOpenEditSession(s)}
                          className="px-2 py-1 bg-slate-100 hover:bg-blue-600 hover:text-white rounded-lg font-bold text-slate-700 transition-colors"
                        >
                          Edit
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

      {/* TAB 4: TOPICS MASTER */}
      {activeTab === 'topics' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-3xl border border-slate-200">
            <div>
              <h2 className="font-extrabold text-sm text-slate-900">Training Topics Catalogue</h2>
              <p className="text-xs text-slate-500">
                Standard cleaning operating procedures, machinery, chemical, and workplace safety topics.
              </p>
            </div>
            <button
              onClick={() => {
                setEditingTopic(null);
                setTopicForm({
                  title: '',
                  category: 'Operations',
                  durationMinutes: 45,
                  description: '',
                  isArchived: false,
                });
                setShowTopicModal(true);
              }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add Topic</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {topics.map(t => (
              <div
                key={t.id}
                className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs hover:border-blue-400 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-slate-100 text-slate-700 uppercase">
                      {t.category || 'Operations'}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400">
                      {t.durationMinutes || 45} mins
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 mt-2">{t.title}</h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {t.description || 'Standard training module for cleaners.'}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 mt-3 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-mono">{t.code || 'SOP'}</span>
                  <button
                    onClick={() => {
                      setEditingTopic(t);
                      setTopicForm({ ...t });
                      setShowTopicModal(true);
                    }}
                    className="text-xs font-bold text-blue-600 hover:underline"
                  >
                    Edit Topic
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SESSION MODAL */}
      {showSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">
                  {editingSession ? `Edit Training Session (${sessionForm.trainingId})` : 'Schedule / Record Training Session'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Record participant attendance, trainer verification, and refresher dates.
                </p>
              </div>
              <button
                onClick={() => setShowSessionModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-xl bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSession} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Session ID</label>
                  <input
                    type="text"
                    disabled
                    value={sessionForm.trainingId || ''}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-slate-700 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={sessionForm.trainingDate || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainingDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={sessionForm.trainingTime || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainingTime: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Training Topic</label>
                  <select
                    value={sessionForm.trainingTopic}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainingTopic: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {topics.map(t => (
                      <option key={t.id} value={t.title}>{t.title} ({t.category || 'Operations'})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Training Type</label>
                  <select
                    value={sessionForm.trainingType}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainingType: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {TRAINING_TYPES.map(tp => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Trainer</label>
                  <input
                    type="text"
                    required
                    value={sessionForm.trainer || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainer: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={sessionForm.location || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, location: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={sessionForm.status}
                    onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value as TrainingRecordStatus })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="Scheduled">Scheduled</option>
                    <option value="Completed">Completed</option>
                    <option value="Postponed">Postponed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {/* Cleaners Attendance Selection */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-[11px] font-extrabold text-slate-800">
                    Participant Attendance ({sessionForm.workerAttendance?.length || 0} Cleaners Selected)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (sessionForm.workerAttendance?.length === staffList.length) {
                        setSessionForm({ ...sessionForm, workerAttendance: [] });
                      } else {
                        setSessionForm({
                          ...sessionForm,
                          workerAttendance: staffList.map(st => ({
                            staffId: st.id,
                            staffName: st.name,
                            employeeId: st.employeeId || '',
                            signed: true,
                            score: 'Competent'
                          }))
                        });
                      }
                    }}
                    className="text-[10px] text-blue-600 font-bold hover:underline"
                  >
                    {sessionForm.workerAttendance?.length === staffList.length ? 'Deselect All' : 'Select All Roster'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                  {staffList.map(st => {
                    const isSelected = (sessionForm.workerAttendance || []).some(w => w.staffId === st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => toggleParticipant(st.id)}
                        className={`p-2 rounded-xl text-left border flex items-center justify-between text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 font-bold'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{st.name}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Training Notes & Next Refresher */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Training Notes / Objectives</label>
                  <textarea
                    rows={2}
                    value={sessionForm.trainingNotes || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, trainingNotes: e.target.value })}
                    placeholder="Key concepts, safety protocols covered..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Next Refresher Date</label>
                  <input
                    type="date"
                    value={sessionForm.nextTrainingDate || ''}
                    onChange={(e) => setSessionForm({ ...sessionForm, nextTrainingDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSessionModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 font-bold text-white text-xs flex items-center gap-2 shadow-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Training Session'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TOPIC MODAL */}
      {showTopicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-extrabold text-sm text-slate-900">
                {editingTopic ? 'Edit Training Topic' : 'Add New Training Topic'}
              </h2>
              <button
                onClick={() => setShowTopicModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTopic} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Topic Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Cleanroom ESD Protocols"
                  value={topicForm.title || ''}
                  onChange={(e) => setTopicForm({ ...topicForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={topicForm.category}
                    onChange={(e) => setTopicForm({ ...topicForm, category: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="Operations">Operations</option>
                    <option value="Safety">Safety</option>
                    <option value="Technical">Technical</option>
                    <option value="Soft Skills">Soft Skills</option>
                    <option value="Compliance">Compliance</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Duration (Mins)</label>
                  <input
                    type="number"
                    value={topicForm.durationMinutes || 45}
                    onChange={(e) => setTopicForm({ ...topicForm, durationMinutes: parseInt(e.target.value, 10) || 45 })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={topicForm.description || ''}
                  onChange={(e) => setTopicForm({ ...topicForm, description: e.target.value })}
                  placeholder="Scope and syllabus of topic..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTopicModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 font-bold text-white text-xs"
                >
                  Save Topic
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
