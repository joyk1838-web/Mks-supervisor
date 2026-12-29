import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  FileSpreadsheet,
  FileText,
  Calendar,
  Download,
  TrendingUp,
  RefreshCcw,
  ShieldCheck,
  Users,
  ClipboardCheck,
  Settings2,
  Monitor,
  Layers,
  AlertTriangle,
  GraduationCap,
  ClipboardList,
  CheckCircle2,
  X
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import {
  generateDailyReport,
  generateAttendanceReport,
  generateDailySupervisorReport,
  generateMachineLogReport
} from '../services/pdfService';
import {
  exportStaffRosterPDF,
  exportOperationalRequestsPDF,
  exportEquipmentSafetyPDF,
  exportTrainingAndKaizenPDF,
  exportToiletAuditsPDF,
  exportAdHocSummaryPDF,
  exportComplaintsExecutivePDF
} from '../services/enterpriseReportService';
import { getCollection, toDate } from '../services/db';
import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import { BRAND } from '../constants/brand';
import { subscribeToConfig } from '../services/configService';
import {
  SystemConfig,
  Staff,
  CustomerComplaint,
  OperationalRequest,
  Machine,
  VisualMachineInspectionRecord,
  TrainingRecord,
  SystemImprovement,
  AdHocTask
} from '../types';
import ClientReportBuilder from './ClientReportBuilder';
import CustomerWeeklyReportView from './CustomerWeeklyReportView';
import ClientReportCenterView from './ClientReportCenterView';
import MonthlyReportView from './MonthlyReportView';

const weeklyVolumeData = [
  { name: 'Mon', tasks: 32 },
  { name: 'Tue', tasks: 45 },
  { name: 'Wed', tasks: 48 },
  { name: 'Thu', tasks: 40 },
  { name: 'Fri', tasks: 52 },
  { name: 'Sat', tasks: 22 },
  { name: 'Sun', tasks: 15 },
];

export default function ReportsView() {
  const [activeTab, setActiveTab] = useState<'client-center' | 'weekly' | 'executive' | 'monthly' | 'standard' | 'custom'>('client-center');
  const [exporting, setExporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-01'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const unsub = subscribeToConfig(setConfig);
    return () => unsub();
  }, []);

  const handleExportSupervisor = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const checks = (await getCollection('supervisorChecks')) as any[];
      const filtered = checks.filter(c => {
        const d = c.businessDate || format(toDate(c.createdAt), 'yyyy-MM-dd');
        return d >= startDate && d <= endDate;
      });
      if (filtered.length === 0) {
        setNotice({ type: 'error', text: 'No supervisor checks found for this date range.' });
        return;
      }
      generateDailySupervisorReport(filtered, config);
      setNotice({ type: 'success', text: 'Supervisor Check PDF downloaded.' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to export supervisor report.' });
    } finally {
      setExporting(false);
    }
  };

  const handleExportMachineLog = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const logs = (await getCollection('machineLogs')) as any[];
      const filtered = logs.filter(l => {
        const d = format(toDate(l.timeOut), 'yyyy-MM-dd');
        return d >= startDate && d <= endDate;
      });
      if (filtered.length === 0) {
        setNotice({ type: 'error', text: 'No machine usage records found for this date range.' });
        return;
      }
      generateMachineLogReport(filtered, `Machine Usage (${startDate} to ${endDate})`, config);
      setNotice({ type: 'success', text: 'Machine Logbook PDF downloaded.' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to export machine log.' });
    } finally {
      setExporting(false);
    }
  };

  const handleExportAttendance = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const attendance = (await getCollection('attendance')) as any[];
      const dayData = attendance.find(a => a.date === endDate);
      if (!dayData) {
        setNotice({ type: 'error', text: 'No attendance record found for the selected End Date.' });
        return;
      }
      generateAttendanceReport(dayData, config);
      setNotice({ type: 'success', text: 'Daily Attendance PDF downloaded.' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to export attendance report.' });
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    setNotice(null);
    try {
      const logs = (await getCollection('taskLogs')) as any[];
      const filtered = logs?.filter(l => {
        const d = format(toDate(l.completedAt), 'yyyy-MM-dd');
        return d >= startDate && d <= endDate;
      }) || [];
      if (filtered.length === 0) {
        setNotice({ type: 'error', text: 'No task logs found for this date range.' });
        return;
      }
      const formattedData = filtered.map((l: any) => ({
        Date: format(toDate(l.completedAt), 'dd/MM/yyyy HH:mm'),
        'Task Name': l.taskName,
        Area: l.area,
        Frequency: l.frequency,
        Supervisor: l.supervisorName,
        Status: 'COMPLETED'
      }));
      const worksheet = XLSX.utils.json_to_sheet(formattedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Task Logs');
      XLSX.writeFile(workbook, `${config?.companyName || BRAND.name}_Logs_${startDate}_to_${endDate}.xlsx`);
      setNotice({ type: 'success', text: 'Task Logs Excel file exported.' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to generate Excel export.' });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExecutiveExport = async (kind: 'staff' | 'complaints' | 'requests' | 'equipment' | 'training' | 'toilets' | 'adhoc') => {
    setExporting(true);
    setNotice(null);
    try {
      if (kind === 'staff') {
        const staff = (await getCollection('staff')) as Staff[];
        exportStaffRosterPDF(staff);
      } else if (kind === 'complaints') {
        const complaints = (await getCollection('customerComplaints')) as CustomerComplaint[];
        exportComplaintsExecutivePDF(complaints, startDate, endDate);
      } else if (kind === 'requests') {
        const requests = (await getCollection('operationalRequests')) as OperationalRequest[];
        exportOperationalRequestsPDF(requests, startDate, endDate);
      } else if (kind === 'equipment') {
        const [machines, inspections] = await Promise.all([
          getCollection('machines'),
          getCollection('visualMachineInspections')
        ]);
        exportEquipmentSafetyPDF(machines as Machine[], inspections as VisualMachineInspectionRecord[]);
      } else if (kind === 'training') {
        const [trainings, improvements] = await Promise.all([
          getCollection('trainingSessions'),
          getCollection('systemImprovements')
        ]);
        exportTrainingAndKaizenPDF(trainings as TrainingRecord[], improvements as SystemImprovement[]);
      } else if (kind === 'toilets') {
        const audits = await getCollection('toiletInspections');
        exportToiletAuditsPDF(audits, startDate, endDate);
      } else if (kind === 'adhoc') {
        const tasks = (await getCollection('adHocTasks')) as AdHocTask[];
        exportAdHocSummaryPDF(tasks, startDate, endDate);
      }
      setNotice({ type: 'success', text: 'Executive PDF report generated and downloaded.' });
    } catch {
      setNotice({ type: 'error', text: 'Failed to generate executive PDF.' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="flex flex-col gap-4">
        <section>
          <h2 className="text-3xl font-bold text-brand-900 tracking-tight">
            {config?.companyName || BRAND.name} Executive Reports Hub
          </h2>
          <p className="text-slate-500 font-medium tracking-wide">
            Consolidated client operational reports, weekly SOW deliverables, monthly executive briefs, and audit packs.
          </p>
        </section>

        <div className="flex flex-wrap bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs self-start gap-1">
          <button
            onClick={() => setActiveTab('client-center')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'client-center' ? 'bg-[#0B4068] text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <Layers className="w-4 h-4" /> Client Report Center
          </button>
          <button
            onClick={() => setActiveTab('weekly')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'weekly' ? 'bg-[#0B4068] text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <FileText className="w-4 h-4" /> Customer Weekly Report
          </button>
          <button
            onClick={() => setActiveTab('monthly')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'monthly' ? 'bg-[#0B4068] text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <Calendar className="w-4 h-4" /> Monthly Executive
          </button>
          <button
            onClick={() => setActiveTab('executive')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'executive' ? 'bg-slate-900 text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4" /> Executive PDF Hub
          </button>
          <button
            onClick={() => setActiveTab('standard')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'standard' ? 'bg-brand-900 text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" /> Standard Logs
          </button>
          <button
            onClick={() => setActiveTab('custom')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 ${
              activeTab === 'custom' ? 'bg-brand-900 text-white shadow-md' : 'text-slate-600 hover:text-brand-900'
            }`}
          >
            <Settings2 className="w-4 h-4" /> Template Builder
          </button>
        </div>
      </header>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {activeTab === 'client-center' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <ClientReportCenterView />
        </motion.div>
      )}

      {activeTab === 'weekly' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <CustomerWeeklyReportView />
        </motion.div>
      )}

      {activeTab === 'monthly' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <MonthlyReportView />
        </motion.div>
      )}

      {activeTab === 'executive' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-end gap-3">
            <div className="flex-1 w-full">
              <label className="text-[10px] font-bold uppercase text-slate-400">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              />
            </div>
            <div className="flex-1 w-full">
              <label className="text-[10px] font-bold uppercase text-slate-400">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { id: 'staff', title: 'Employee Master Roster PDF', desc: 'Complete personnel directory, statuses & areas', icon: Users, color: 'text-blue-600 bg-blue-50' },
              { id: 'complaints', title: 'Complaints & CAPA PDF', desc: 'Customer complaints, root cause & resolution audit', icon: AlertTriangle, color: 'text-rose-600 bg-rose-50' },
              { id: 'adhoc', title: 'Ad-Hoc Tasks Summary PDF', desc: 'Special work requests, support hours & verification', icon: ClipboardCheck, color: 'text-amber-600 bg-amber-50' },
              { id: 'requests', title: 'Operational Requests PDF', desc: 'Consumables, facilities & maintenance follow-up log', icon: ClipboardList, color: 'text-cyan-600 bg-cyan-50' },
              { id: 'equipment', title: 'Machinery & Safety PDF', desc: 'Fleet inventory & visual safety inspection states', icon: Monitor, color: 'text-emerald-600 bg-emerald-50' },
              { id: 'training', title: 'Training & Kaizen PDF', desc: 'Cleaner training sessions & continuous improvements', icon: GraduationCap, color: 'text-indigo-600 bg-indigo-50' },
              { id: 'toilets', title: 'Restroom Hygiene Audits PDF', desc: '24-restroom inspection checklist pass/attention audit', icon: CheckCircle2, color: 'text-teal-600 bg-teal-50' }
            ].map((card) => (
              <button
                key={card.id}
                onClick={() => handleExecutiveExport(card.id as any)}
                disabled={exporting}
                className="p-6 bg-white rounded-3xl border border-slate-200 hover:border-blue-500 shadow-xs text-left flex flex-col justify-between gap-4 transition-all group disabled:opacity-50"
              >
                <div className="flex items-start gap-3">
                  <div className={`p-3 rounded-2xl ${card.color} shrink-0`}>
                    <card.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{card.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{card.desc}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B4068] group-hover:underline">
                  <Download className="w-3.5 h-3.5" /> Generate & Download PDF
                </span>
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {activeTab === 'standard' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
          <div className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100">
            <div className="flex flex-col md:flex-row items-end gap-4">
              <div className="flex-1 w-full space-y-1">
                <label className="text-[10px] font-bold uppercase text-slate-400 tracking-widest pl-4">Start Date</label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="date"
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex-1 w-full space-y-1">
                <label className="text-[10px] font-bold uppercase text-slate-400 tracking-widest pl-4">End Date</label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="date"
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            <button
              onClick={async () => {
                setExporting(true);
                setNotice(null);
                try {
                  const [attendance, logs] = await Promise.all([
                    getCollection('attendance'),
                    getCollection('taskLogs')
                  ]);
                  const dayAttendance = (attendance as any[]).find(a => a.date === endDate);
                  if (!dayAttendance) {
                    setNotice({ type: 'error', text: 'No attendance data found for the selected End Date.' });
                    return;
                  }
                  const dayTasks = (logs as any[])
                    .filter(l => format(toDate(l.completedAt), 'yyyy-MM-dd') === endDate)
                    .map(l => ({
                      name: l.taskName,
                      area: l.area,
                      time: format(toDate(l.completedAt), 'HH:mm')
                    }));
                  generateDailyReport({ date: endDate, attendance: dayAttendance, tasks: dayTasks }, config);
                  setNotice({ type: 'success', text: 'Operations Report PDF downloaded.' });
                } catch {
                  setNotice({ type: 'error', text: 'Failed to generate operations report.' });
                } finally {
                  setExporting(false);
                }
              }}
              disabled={exporting}
              className="p-8 bg-brand-900 rounded-[32px] border border-brand-800 shadow-xl flex flex-col items-center text-center gap-5 group hover:bg-slate-800 transition-all disabled:opacity-50 relative overflow-hidden"
            >
              <div className="w-16 h-16 bg-white/10 text-white rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform">
                <ClipboardCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-white text-lg">Operations Report</h3>
                <p className="text-xs text-brand-200 mt-1 font-medium">Combined Attendance & Tasks</p>
              </div>
              <div className="mt-2 flex items-center gap-2 text-white font-bold text-xs bg-white/10 px-5 py-2.5 rounded-xl group-hover:bg-white group-hover:text-brand-900 transition-colors border border-white/20">
                {exporting ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                PDF Overview
              </div>
            </button>

            <button
              onClick={handleExportSupervisor}
              disabled={exporting}
              className="p-8 bg-white rounded-[32px] border border-slate-100 shadow-subtle flex flex-col items-center text-center gap-5 group hover:border-brand-900/20 hover:shadow-xl transition-all disabled:opacity-50"
            >
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Supervisor Check</h3>
                <p className="text-xs text-slate-400 mt-1 font-medium">Daily area inspections & findings</p>
              </div>
              <div className="mt-2 flex items-center gap-2 text-brand-900 font-bold text-xs bg-slate-50 px-5 py-2.5 rounded-xl">
                {exporting ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                PDF Export
              </div>
            </button>

            <button
              onClick={handleExportAttendance}
              disabled={exporting}
              className="p-8 bg-white rounded-[32px] border border-slate-100 shadow-subtle flex flex-col items-center text-center gap-5 group hover:border-brand-900/20 hover:shadow-xl transition-all disabled:opacity-50"
            >
              <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center">
                <Users className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Attendance Log</h3>
                <p className="text-xs text-slate-400 mt-1 font-medium">Worker assignments & status</p>
              </div>
              <div className="mt-2 flex items-center gap-2 text-brand-900 font-bold text-xs bg-slate-50 px-5 py-2.5 rounded-xl">
                {exporting ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                PDF Export
              </div>
            </button>

            <button
              onClick={handleExportMachineLog}
              disabled={exporting}
              className="p-8 bg-white rounded-[32px] border border-slate-100 shadow-subtle flex flex-col items-center text-center gap-5 group hover:border-brand-900/20 hover:shadow-xl transition-all disabled:opacity-50"
            >
              <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
                <Monitor className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Machine Logbook</h3>
                <p className="text-xs text-slate-400 mt-1 font-medium">Daily equipment usage tracking</p>
              </div>
              <div className="mt-2 flex items-center gap-2 text-brand-900 font-bold text-xs bg-slate-50 px-5 py-2.5 rounded-xl">
                {exporting ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                PDF Export
              </div>
            </button>

            <button
              onClick={handleExportExcel}
              disabled={exportingExcel}
              className="p-8 bg-white rounded-[32px] border border-slate-100 shadow-subtle flex flex-col items-center text-center gap-5 group hover:border-brand-900/20 hover:shadow-xl transition-all disabled:opacity-50"
            >
              <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center">
                <FileSpreadsheet className="w-8 h-8" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Task Logs</h3>
                <p className="text-xs text-slate-400 mt-1 font-medium">Master data for auditing</p>
              </div>
              <div className="mt-2 flex items-center gap-2 text-brand-900 font-bold text-xs bg-slate-50 px-5 py-2.5 rounded-xl">
                {exportingExcel ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                XLSX Export
              </div>
            </button>
          </div>

          <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100">
            <div className="flex items-center justify-between mb-10">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-2 text-slate-800">
                  <TrendingUp className="w-6 h-6 text-brand-900" />
                  Service Performance Insight
                </h3>
                <p className="text-sm text-slate-400 font-medium">Tasks completed per day (Last 7 Days)</p>
              </div>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyVolumeData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94A3B8', fontSize: 13, fontWeight: 600 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#94A3B8', fontSize: 13, fontWeight: 600 }} />
                  <Tooltip cursor={{ fill: '#F8FAFC' }} contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' }} />
                  <Bar dataKey="tasks" radius={[10, 10, 0, 0]} barSize={40}>
                    {weeklyVolumeData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={index === 4 ? '#10B981' : '#0F172A'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </motion.div>
      )}

      {activeTab === 'custom' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <ClientReportBuilder config={config} />
        </motion.div>
      )}
    </div>
  );
}
