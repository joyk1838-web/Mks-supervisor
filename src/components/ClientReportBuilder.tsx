import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  FileText, 
  Eye, 
  Download, 
  Save, 
  Layout, 
  Shield, 
  Database,
  ChevronRight,
  Plus,
  Trash2,
  Calendar,
  Building2,
  Users,
  ClipboardList,
  AlertCircle
} from 'lucide-react';
import { format } from 'date-fns';
import { getCollection, addDocument, updateDocument, deleteDocument, serverTimestamp, toDate, subscribeToCollection } from '../services/db';
import { SystemConfig } from '../types';
import { generateClientReport } from '../services/pdfService';
import { BRAND } from '../constants/brand';

interface ReportBuilderProps {
  config: SystemConfig | null;
}

interface ReportState {
  title: string;
  date: string;
  siteName: string;
  manpowerCount: string;
  remarks: string;
  sections: {
    manpowerSummary: boolean;
    areaCoverage: boolean;
    workStatus: boolean;
    remarks: boolean;
  };
  hideSensitive: {
    attendanceDetails: boolean;
    complaints: boolean;
  };
}

export default function ClientReportBuilder({ config }: ReportBuilderProps) {
  const [report, setReport] = useState<ReportState>({
    title: 'Daily Operational Report',
    date: format(new Date(), 'yyyy-MM-dd'),
    siteName: config?.siteName || BRAND.name,
    manpowerCount: '',
    remarks: '',
    sections: {
      manpowerSummary: true,
      areaCoverage: true,
      workStatus: true,
      remarks: true
    },
    hideSensitive: {
      attendanceDetails: true,
      complaints: true
    }
  });

  const [templates, setTemplates] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  useEffect(() => {
    const unsub = subscribeToCollection('reportTemplates', (data) => {
      setTemplates(data);
    });
    return () => unsub();
  }, []);

  const handleSaveTemplate = async () => {
    if (!templateName) return;
    setSavingTemplate(true);
    try {
      await addDocument('reportTemplates', {
        name: templateName,
        title: report.title,
        siteName: report.siteName,
        sections: report.sections,
        hideSensitive: report.hideSensitive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setShowTemplateModal(false);
      setTemplateName('');
    } catch (err) {
      console.error(err);
      alert('Failed to save template');
    } finally {
      setSavingTemplate(false);
    }
  };

  const loadTemplate = (template: any) => {
    setReport({
      ...report,
      title: template.title,
      siteName: template.siteName,
      sections: template.sections,
      hideSensitive: template.hideSensitive
    });
  };

  const handleExport = async () => {
    try {
      const [attendance, logs, checks] = await Promise.all([
        getCollection('attendance'),
        getCollection('taskLogs'),
        getCollection('supervisorChecks')
      ]);

      const dayAttendance = attendance.find((a: any) => a.date === report.date);
      const dayTasks = logs.filter((l: any) => format(toDate(l.completedAt), 'yyyy-MM-dd') === report.date);
      const dayChecks = checks.filter((c: any) => (c.businessDate || format(toDate(c.createdAt), 'yyyy-MM-dd')) === report.date);

      generateClientReport({
        ...report,
        attendance: dayAttendance,
        tasks: dayTasks,
        checks: dayChecks
      }, config);
    } catch (err) {
      console.error(err);
      alert('Failed to generate report');
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-8">
      {/* Configuration Panel */}
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white rounded-[32px] shadow-subtle border border-slate-100 p-8">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h3 className="text-xl font-bold text-slate-800">Report Customization</h3>
              <p className="text-sm text-slate-500">Configure your report fields and visibility.</p>
            </div>
            <button 
              onClick={() => setShowTemplateModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-slate-50 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-100 transition-all"
            >
              <Save className="w-4 h-4" />
              Save As Template
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Report Title</label>
                <div className="relative">
                  <FileText className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                  <input 
                    type="text"
                    value={report.title}
                    onChange={(e) => setReport({...report, title: e.target.value})}
                    placeholder="Enter report title..."
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Reporting Date</label>
                <div className="relative">
                  <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                  <input 
                    type="date"
                    value={report.date}
                    onChange={(e) => setReport({...report, date: e.target.value})}
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Site Name</label>
                <div className="relative">
                  <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                  <input 
                    type="text"
                    value={report.siteName}
                    onChange={(e) => setReport({...report, siteName: e.target.value})}
                    placeholder="Enter site name..."
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Manpower Override (Optional)</label>
                <div className="relative">
                  <Users className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-300" />
                  <input 
                    type="text"
                    value={report.manpowerCount}
                    onChange={(e) => setReport({...report, manpowerCount: e.target.value})}
                    placeholder="e.g. 15 Pax (Target Met)"
                    className="w-full h-12 pl-12 pr-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  />
                </div>
              </div>
            </div>

            <div className="md:col-span-2 space-y-1.5">
              <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Custom Remarks / Executive Summary</label>
              <textarea 
                value={report.remarks}
                onChange={(e) => setReport({...report, remarks: e.target.value})}
                placeholder="Enter executive summary for the client..."
                className="w-full min-h-[120px] p-4 bg-slate-50 border-none rounded-[24px] focus:ring-2 focus:ring-brand-900/10 font-medium text-slate-700 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Section Control */}
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white rounded-[32px] shadow-subtle border border-slate-100 p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><Layout className="w-5 h-5" /></div>
              <h3 className="font-bold text-slate-800">Section Visibility</h3>
            </div>
            
            <div className="space-y-3">
              {[
                { key: 'manpowerSummary', label: 'Manpower Summary', icon: Users },
                { key: 'areaCoverage', label: 'Area Coverage', icon: Building2 },
                { key: 'workStatus', label: 'Work Status Log', icon: ClipboardList },
                { key: 'remarks', label: 'Executive Remarks', icon: FileText }
              ].map((section) => (
                <button 
                  key={section.key}
                  onClick={() => setReport({
                    ...report, 
                    sections: {...report.sections, [section.key]: !report.sections[section.key as keyof typeof report.sections]}
                  })}
                  className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all ${
                    report.sections[section.key as keyof typeof report.sections] 
                    ? 'bg-brand-50 border-brand-900/20 text-brand-900' 
                    : 'bg-slate-50 border-transparent text-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <section.icon className="w-4 h-4" />
                    <span className="font-bold text-sm">{section.label}</span>
                  </div>
                  <div className={`w-10 h-5 rounded-full relative transition-all ${
                    report.sections[section.key as keyof typeof report.sections] ? 'bg-brand-900' : 'bg-slate-200'
                  }`}>
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${
                      report.sections[section.key as keyof typeof report.sections] ? 'right-1' : 'left-1'
                    }`} />
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-[32px] shadow-subtle border border-slate-100 p-8">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2 bg-rose-50 text-rose-500 rounded-xl"><Shield className="w-5 h-5" /></div>
              <h3 className="font-bold text-slate-800">Privacy & Sensitivity</h3>
            </div>
            
            <div className="space-y-3">
              {[
                { key: 'attendanceDetails', label: 'Hide Attendance Names', icon: Users, desc: 'Only show counts' },
                { key: 'complaints', label: 'Hide Complaints/Issues', icon: AlertCircle, desc: 'Clean status report' }
              ].map((item) => (
                <button 
                  key={item.key}
                  onClick={() => setReport({
                    ...report, 
                    hideSensitive: {...report.hideSensitive, [item.key]: !report.hideSensitive[item.key as keyof typeof report.hideSensitive]}
                  })}
                  className={`w-full flex flex-col p-4 rounded-2xl border transition-all text-left gap-1 ${
                    report.hideSensitive[item.key as keyof typeof report.hideSensitive] 
                    ? 'bg-rose-50 border-rose-900/20 text-rose-900' 
                    : 'bg-slate-50 border-transparent text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <item.icon className="w-4 h-4" />
                      <span className="font-bold text-sm">{item.label}</span>
                    </div>
                    <div className={`w-10 h-5 rounded-full relative transition-all ${
                      report.hideSensitive[item.key as keyof typeof report.hideSensitive] ? 'bg-rose-500' : 'bg-slate-200'
                    }`}>
                      <div className={`absolute top-1 w-3 h-3 rounded-full bg-white transition-all ${
                        report.hideSensitive[item.key as keyof typeof report.hideSensitive] ? 'right-1' : 'left-1'
                      }`} />
                    </div>
                  </div>
                  <p className="text-[10px] opacity-70 ml-7">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Templates & Actions */}
      <div className="space-y-6">
        <div className="bg-white rounded-[32px] shadow-subtle border border-slate-100 p-8 h-fit">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl"><Database className="w-5 h-5" /></div>
            <h3 className="font-bold text-slate-800">Saved Templates</h3>
          </div>
          
          <div className="space-y-3">
            {templates.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">No Templates Saved</p>
              </div>
            ) : (
              templates.map((tpl) => (
                <div key={tpl.id} className="flex items-center gap-2 group">
                  <button 
                    onClick={() => loadTemplate(tpl)}
                    className="flex-1 flex items-center justify-between p-4 bg-slate-50 rounded-2xl hover:bg-slate-100 transition-all text-left"
                  >
                    <div>
                      <p className="font-bold text-slate-700 text-sm">{tpl.name}</p>
                      <p className="text-[10px] text-slate-400 uppercase tracking-widest">{tpl.title}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-brand-900 group-hover:translate-x-1 transition-all" />
                  </button>
                  <button 
                    onClick={() => deleteDocument('reportTemplates', tpl.id)}
                    className="p-3 text-slate-300 hover:text-rose-500 transition-all opacity-0 group-hover:opacity-100"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-4">
          <button 
            onClick={handleExport}
            className="w-full p-6 bg-brand-900 text-white rounded-[32px] font-bold flex flex-col items-center gap-2 shadow-xl hover:bg-slate-800 transition-all active:scale-95"
          >
            <Download className="w-8 h-8" />
            <span className="text-lg">Export Report PDF</span>
            <span className="text-[10px] opacity-60 font-medium uppercase tracking-widest">Polished Client Format</span>
          </button>
        </div>
      </div>

      {/* Template Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowTemplateModal(false)} />
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="relative bg-white rounded-[40px] shadow-2xl p-10 max-w-md w-full"
          >
            <h3 className="text-2xl font-bold text-slate-800 mb-2">Save Template</h3>
            <p className="text-slate-500 mb-8 font-medium">Save these configuration settings for reuse.</p>
            
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase text-slate-400 tracking-widest pl-2">Template Name</label>
                <input 
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. Weekly Management Review"
                  className="w-full h-14 px-6 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-brand-900/10 font-bold text-slate-700"
                  autoFocus
                />
              </div>

              <div className="flex gap-4 pt-4">
                <button 
                  onClick={() => setShowTemplateModal(false)}
                  className="flex-1 py-4 text-slate-500 font-bold hover:bg-slate-50 rounded-2xl px-6"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSaveTemplate}
                  disabled={!templateName || savingTemplate}
                  className="flex-1 py-4 bg-brand-900 text-white font-bold rounded-2xl px-6 hover:bg-slate-800 transition-all disabled:opacity-50"
                >
                  {savingTemplate ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
