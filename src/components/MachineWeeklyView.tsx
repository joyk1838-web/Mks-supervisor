import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Settings, 
  CheckCircle2, 
  AlertTriangle, 
  RotateCcw, 
  XCircle,
  Clock,
  Calendar,
  Download,
  Share2,
  Plus,
  RefreshCcw,
  FileText,
  ChevronRight,
  ShieldCheck,
  Search,
  Zap,
  Activity,
  ClipboardCheck,
  Eye
} from 'lucide-react';
import { format, startOfWeek, endOfWeek, parseISO } from 'date-fns';
import { addDocument, serverTimestamp, subscribeToCollection, toDate } from '../services/db';
import { auth } from '../lib/firebase';
import { MachineWeeklyInspection, VisualInspectionStatus, VisualCheckpoints } from '../types';
import { generateVisualInspectionReport } from '../services/pdfService';
import MachineInspectionPdfPreviewModal from './MachineInspectionPdfPreviewModal';
import { BRAND } from '../constants/brand';
import { getChecklistForMachine } from '../constants/machines';
import { subscribeToConfig } from '../services/configService';
import { SystemConfig } from '../types';

const INITIAL_VISUAL_CHECKS = (machineName: string): VisualCheckpoints => {
  const items = getChecklistForMachine(machineName);
  const checks: VisualCheckpoints = {};
  items.forEach(item => {
    checks[item] = VisualInspectionStatus.GOOD;
  });
  return checks;
};

export default function MachineWeeklyView() {
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<MachineWeeklyInspection[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isHistoryView, setIsHistoryView] = useState(false);
  const [activeMachineIndex, setActiveMachineIndex] = useState(0);
  const [availableMachines, setAvailableMachines] = useState<any[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);

  // 1-Page A4 PDF Preview Modal
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewInspection, setPreviewInspection] = useState<any>(null);
  
  const [newInspection, setNewInspection] = useState<Omit<MachineWeeklyInspection, 'supervisorId' | 'supervisorName' | 'createdAt'>>({
    inspectionDate: format(new Date(), 'yyyy-MM-dd'),
    weekEnding: format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-\'W\'ww'),
    maintenanceRecommendations: '',
    machines: []
  });

  useEffect(() => {
    const unsubMachines = subscribeToCollection('machines', (data) => {
      const active = (data as any[]).filter(m => m.isActive !== false);
      setAvailableMachines(active);
      
      // Initialize new inspection machines if we have active machines
      if (active.length > 0) {
        setNewInspection(prev => ({
          ...prev,
          machines: active.map(m => ({
            machineId: m.id,
            machineName: m.name,
            type: m.type,
            overallStatus: VisualInspectionStatus.GOOD,
            remarks: '',
            visualChecks: INITIAL_VISUAL_CHECKS(m.name)
          }))
        }));
      }
    });

    const unsubInspections = subscribeToCollection('machineInspections', (data) => {
      const sorted = (data as MachineWeeklyInspection[]).sort((a, b) => 
        toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime()
      );
      setHistory(sorted);
      setLoading(false);
    });

    const unsubConfig = subscribeToConfig(setConfig);

    return () => {
      unsubMachines();
      unsubInspections();
      unsubConfig();
    };
  }, []);

  const handleVisualCheckStatus = (machineIdx: number, item: string, status: VisualInspectionStatus) => {
    const updated = [...newInspection.machines];
    updated[machineIdx].visualChecks[item] = status;
    
    // Auto-update overall machine status
    const values = Object.values(updated[machineIdx].visualChecks);
    if (values.includes(VisualInspectionStatus.UNSAFE)) {
      updated[machineIdx].overallStatus = VisualInspectionStatus.UNSAFE;
    } else if (values.includes(VisualInspectionStatus.NEED_ATTENTION)) {
      updated[machineIdx].overallStatus = VisualInspectionStatus.NEED_ATTENTION;
    } else {
      updated[machineIdx].overallStatus = VisualInspectionStatus.GOOD;
    }
    
    setNewInspection({...newInspection, machines: updated});
  };

  const handleMachineRemark = (index: number, remark: string) => {
    const updated = [...newInspection.machines];
    updated[index].remarks = remark;
    setNewInspection({...newInspection, machines: updated});
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const inspectionData = {
        ...newInspection,
        supervisorId: auth.currentUser?.uid || 'Unknown',
        supervisorName: auth.currentUser?.displayName || BRAND.supervisorName,
        createdAt: serverTimestamp()
      };

      const docId = await addDocument('machineInspections', inspectionData);
      
      // Auto Maintenance Tracking for Bad Conditions
      for (const machine of newInspection.machines) {
        if (machine.overallStatus !== VisualInspectionStatus.GOOD) {
          await addDocument('machineMaintenanceLogs', {
            machineName: machine.machineName,
            inspectionId: docId,
            issueDetails: machine.remarks || `Issues found during visual inspection. Status: ${machine.overallStatus}`,
            status: 'pending',
            repairDate: null,
            repairDetails: '',
            cost: 0,
            vendor: '',
            nextMaintenanceDate: null
          });
        }
      }
      
      alert('Visual inspection report logged successfully!');
      setIsHistoryView(true);
    } catch (err) {
      console.error(err);
      alert('Failed to save inspection.');
    } finally {
      setIsSaving(false);
    }
  };

  const getStatusColor = (status: VisualInspectionStatus) => {
    switch (status) {
      case VisualInspectionStatus.GOOD: return 'text-emerald-500';
      case VisualInspectionStatus.NEED_ATTENTION: return 'text-amber-500';
      case VisualInspectionStatus.UNSAFE: return 'text-rose-500';
      default: return 'text-slate-400';
    }
  };

  const getStatusBg = (status: VisualInspectionStatus) => {
    switch (status) {
      case VisualInspectionStatus.GOOD: return 'bg-emerald-500';
      case VisualInspectionStatus.NEED_ATTENTION: return 'bg-amber-500';
      case VisualInspectionStatus.UNSAFE: return 'bg-rose-500';
      default: return 'bg-slate-300';
    }
  };

  return (
    <div className="space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <section>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-50 text-amber-600 rounded-full text-[10px] font-bold uppercase tracking-widest mb-3">
            <Settings className="w-3 h-3" /> {BRAND.name} Technical
          </div>
          <h2 className="text-3xl font-bold text-brand-900">Machine Inspection & Verification Report</h2>
          <p className="text-slate-500 font-medium">Professional safety audits for client verification.</p>
        </section>
        
        <div className="flex bg-white p-1 rounded-2xl shadow-subtle border border-slate-100">
          <button 
            onClick={() => setIsHistoryView(false)}
            className={`px-6 py-2.5 rounded-xl font-bold text-xs transition-all ${!isHistoryView ? 'bg-brand-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
          >
            New Audit
          </button>
          <button 
            onClick={() => setIsHistoryView(true)}
            className={`px-6 py-2.5 rounded-xl font-bold text-xs transition-all ${isHistoryView ? 'bg-brand-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
          >
            Past Logs
          </button>
        </div>
      </header>

      {!isHistoryView ? (
        newInspection.machines.length > 0 ? (
          <div className="grid lg:grid-cols-4 gap-8">
          {/* Machine Sidebar Selector */}
          <div className="lg:col-span-1 space-y-4">
            <div className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100">
              <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 px-2">Verification List</h3>
              <div className="space-y-1">
                {newInspection.machines.map((m, idx) => (
                  <button
                    key={m.machineId}
                    onClick={() => setActiveMachineIndex(idx)}
                    className={`w-full flex items-center justify-between p-4 rounded-2xl transition-all ${
                      activeMachineIndex === idx 
                        ? 'bg-brand-900 text-white shadow-lg scale-105' 
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                      <div className="flex items-center gap-3">
                        <Eye className={`w-4 h-4 ${activeMachineIndex === idx ? 'text-brand-400' : 'text-slate-400'}`} />
                        <span className="text-xs font-bold truncate">{m.machineName}</span>
                      </div>
                      {m.overallStatus !== VisualInspectionStatus.GOOD && (
                        <AlertTriangle className={`w-3.5 h-3.5 ${activeMachineIndex === idx ? 'text-white' : 'text-amber-500'}`} />
                      )}
                  </button>
                ))}
              </div>
            </div>
            
            <div className="bg-brand-900 p-8 rounded-[32px] text-white shadow-xl relative overflow-hidden">
               <div className="relative z-10">
                 <h4 className="font-bold text-lg leading-tight">Professional Verification</h4>
                 <p className="text-brand-400 text-[10px] uppercase font-black tracking-widest mt-2">MKS SITE RULES</p>
                 <p className="text-xs text-white/70 mt-4 leading-relaxed font-medium">
                   Report issues immediately for safety. All failed ELCB tests require instant power isolation for client safety.
                 </p>
               </div>
               <div className="absolute -right-4 -bottom-4 opacity-10">
                 <ShieldCheck className="w-32 h-32" />
               </div>
            </div>
          </div>

          <div className="lg:col-span-3 space-y-6">
            <div className="bg-white rounded-[40px] shadow-subtle border border-slate-100 overflow-hidden">
              {/* Header for Active Machine */}
              <div className="bg-slate-900 p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-6">
                  <div className="w-16 h-16 bg-white/10 rounded-[24px] flex items-center justify-center backdrop-blur-sm">
                    <Eye className="w-8 h-8 text-brand-400" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-black">{newInspection.machines[activeMachineIndex].machineName}</h3>
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mt-1">
                      Visual Observation Report • {newInspection.weekEnding}
                    </p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 px-6 py-3 bg-white/5 rounded-2xl border border-white/10">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Status:</span>
                  <span className={`text-xs font-black uppercase ${getStatusColor(newInspection.machines[activeMachineIndex].overallStatus)}`}>
                    {newInspection.machines[activeMachineIndex].overallStatus.replace('_', ' ')}
                  </span>
                </div>
              </div>

              {/* Detailed Checklist Grid */}
              <div className="p-8">
                <div className="grid md:grid-cols-2 gap-4">
                  {Object.keys(newInspection.machines[activeMachineIndex].visualChecks).map((item) => (
                    <div 
                      key={item} 
                      className="group p-4 bg-slate-50 rounded-2xl border border-transparent hover:border-brand-900/10 transition-all flex flex-col gap-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-slate-500 uppercase tracking-tight">{item}</span>
                        <div className={`w-2 h-2 rounded-full ${getStatusBg(newInspection.machines[activeMachineIndex].visualChecks[item])}`} />
                      </div>
                      
                      <div className="flex gap-1">
                        {[
                          { val: VisualInspectionStatus.GOOD, label: 'Good', color: 'emerald' },
                          { val: VisualInspectionStatus.NEED_ATTENTION, label: 'Attention', color: 'amber' },
                          { val: VisualInspectionStatus.UNSAFE, label: 'Unsafe', color: 'rose' }
                        ].map((s) => (
                          <button
                            key={s.val}
                            onClick={() => handleVisualCheckStatus(activeMachineIndex, item, s.val)}
                            className={`flex-1 py-2 rounded-xl text-[8px] font-black uppercase tracking-tighter transition-all border ${
                              newInspection.machines[activeMachineIndex].visualChecks[item] === s.val 
                                ? `bg-${s.color}-500 text-white border-${s.color}-500 shadow-sm` 
                                : `bg-white text-slate-400 border-slate-100 hover:bg-slate-50`
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-8 space-y-4">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">Findings & Remarks</label>
                  <textarea 
                    placeholder="Describe issues found, part numbers needed, or specific noise/vibration issues..."
                    className="w-full bg-slate-50 border-none rounded-3xl p-6 text-sm font-medium text-slate-600 focus:ring-2 focus:ring-brand-900/10 min-h-[120px] resize-none"
                    value={newInspection.machines[activeMachineIndex].remarks}
                    onChange={(e) => handleMachineRemark(activeMachineIndex, e.target.value)}
                  />
                </div>
              </div>

              {/* Action Bar */}
              <div className="p-8 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-6">
                 <div className="flex items-center gap-4">
                   <div className="flex flex-col">
                     <span className="text-[10px] font-black text-slate-400 uppercase">Inspection Date</span>
                     <input 
                       type="date"
                       className="bg-transparent border-none p-0 h-auto font-bold text-slate-700 text-sm focus:ring-0"
                       value={newInspection.inspectionDate}
                       onChange={(e) => setNewInspection({...newInspection, inspectionDate: e.target.value})}
                     />
                   </div>
                   <div className="w-px h-8 bg-slate-200" />
                   <div className="flex flex-col">
                     <span className="text-[10px] font-black text-slate-400 uppercase">Week Range</span>
                     <input 
                       type="text"
                       className="bg-transparent border-none p-0 h-auto font-bold text-slate-700 text-sm focus:ring-0"
                       value={newInspection.weekEnding}
                       onChange={(e) => setNewInspection({...newInspection, weekEnding: e.target.value})}
                     />
                   </div>
                 </div>

                <button 
                  onClick={handleSave}
                  disabled={isSaving}
                  className="w-full sm:w-auto px-12 py-4 bg-brand-900 text-white rounded-2xl font-black flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl active:scale-95 disabled:opacity-50"
                >
                  {isSaving ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                  {isSaving ? 'Logging Data...' : 'Submit Verification Report'}
                </button>
              </div>
            </div>
            
            <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100">
               <div className="flex items-center gap-4 mb-6">
                 <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center">
                   <AlertTriangle className="w-5 h-5 text-amber-600" />
                 </div>
                 <h4 className="font-bold text-slate-800">Final Maintenance Recommendations</h4>
               </div>
               <textarea 
                  placeholder="Summarize the overall maintenance strategy for this week..."
                  className="w-full bg-slate-50 border-none rounded-3xl p-6 text-sm font-medium text-slate-600 focus:ring-2 focus:ring-brand-900/10 min-h-[100px] resize-none"
                  value={newInspection.maintenanceRecommendations}
                  onChange={(e) => setNewInspection({...newInspection, maintenanceRecommendations: e.target.value})}
                />
            </div>
          </div>
        </div>
        ) : (
          <div className="bg-white p-20 rounded-[60px] border border-slate-100 shadow-subtle text-center">
            <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-8 text-slate-200">
              <Zap className="w-12 h-12" />
            </div>
            <h3 className="text-2xl font-black text-slate-800">No Active Machines</h3>
            <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px] mt-2">Enable machines in the Tracker to start an audit</p>
          </div>
        )
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-4">
            <div>
              <h3 className="text-2xl font-black text-slate-800">Verification Repository</h3>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">Exportable Professional Reports</p>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Search reports..."
                className="bg-white border-none rounded-2xl pl-12 pr-6 py-4 shadow-subtle text-sm font-bold focus:ring-2 focus:ring-brand-900/10 w-full md:w-80"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {loading ? (
              <div className="col-span-full py-32 flex flex-col items-center gap-4">
                <RefreshCcw className="w-10 h-10 text-brand-900 animate-spin" />
                <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Processing Database...</p>
              </div>
            ) : (
              <AnimatePresence mode="popLayout">
                {history.map((inspection) => (
                  <motion.div 
                    layout
                    key={inspection.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-white rounded-[40px] p-8 border border-slate-100 shadow-subtle hover:shadow-2xl transition-all group flex flex-col relative overflow-hidden"
                  >
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      <Settings className="w-24 h-24 rotate-12" />
                    </div>

                    <div className="flex items-center justify-between mb-8 relative z-10">
                      <div className="px-5 py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black tracking-widest uppercase shadow-lg">
                        WEEK: {inspection.weekEnding}
                      </div>
                      <button 
                        onClick={() => {
                          setPreviewInspection(inspection);
                          setShowPreviewModal(true);
                        }}
                        className="p-3 bg-brand-50 text-brand-900 rounded-2xl hover:bg-brand-900 hover:text-white transition-all shadow-md active:scale-90"
                        title="Preview & Download 1-Page A4 Report"
                      >
                        <Download className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="space-y-6 flex-1 relative z-10">
                      <div>
                        <h4 className="text-lg font-black text-slate-800 flex items-center gap-2">
                          VISUAL REPORT
                        </h4>
                        <div className="flex items-center gap-2 mt-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest">
                            {format(parseISO(inspection.inspectionDate), 'dd MMMM yyyy')}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="p-4 bg-emerald-50 rounded-[24px] flex flex-col items-center border border-emerald-100/50">
                          <span className="text-xl font-black text-emerald-600">{inspection.machines.filter(m => m.overallStatus === VisualInspectionStatus.GOOD).length}</span>
                          <span className="text-[7px] font-black text-emerald-500 uppercase tracking-widest">GOOD</span>
                        </div>
                        <div className="p-4 bg-amber-50 rounded-[24px] flex flex-col items-center border border-amber-100/50">
                          <span className="text-xl font-black text-amber-600">{inspection.machines.filter(m => m.overallStatus === VisualInspectionStatus.NEED_ATTENTION).length}</span>
                          <span className="text-[7px] font-black text-amber-500 uppercase tracking-widest">ATTENTION</span>
                        </div>
                        <div className="p-4 bg-rose-50 rounded-[24px] flex flex-col items-center border border-rose-100/50">
                          <span className="text-xl font-black text-rose-600">{inspection.machines.filter(m => m.overallStatus === VisualInspectionStatus.UNSAFE).length}</span>
                          <span className="text-[7px] font-black text-rose-500 uppercase tracking-widest">UNSAFE</span>
                        </div>
                      </div>
                      
                      <div className="flex items-center justify-between pt-4 border-t border-slate-50">
                         <div className="flex items-center gap-3">
                           <div className="w-8 h-8 bg-slate-50 rounded-full flex items-center justify-center text-slate-400 text-xs font-bold">
                             {inspection.supervisorName[0].toUpperCase()}
                           </div>
                           <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{inspection.supervisorName}</span>
                         </div>
                      </div>
                    </div>

                    <button 
                      onClick={() => {
                        setPreviewInspection(inspection);
                        setShowPreviewModal(true);
                      }}
                      className="mt-8 w-full py-4 bg-slate-50 text-slate-600 rounded-[24px] text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 group-hover:bg-brand-900 group-hover:text-white transition-all shadow-sm"
                    >
                      <Download className="w-4 h-4" /> Preview & Download 1-Page A4 PDF
                    </button>
                  </motion.div>
                ))}

                {history.length === 0 && (
                  <div className="col-span-full py-48 text-center bg-white rounded-[60px] border border-slate-100 shadow-subtle mt-10">
                    <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-8 text-slate-200">
                      <Settings className="w-12 h-12" />
                    </div>
                    <h3 className="text-2xl font-black text-slate-800">Archive Empty</h3>
                    <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px] mt-2">Initialize your first weekly technical audit</p>
                  </div>
                )}
              </AnimatePresence>
            )}
          </div>
        </div>
      )}

      {/* 1-PAGE A4 PREVIEW MODAL */}
      <MachineInspectionPdfPreviewModal
        isOpen={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        inspectionData={previewInspection}
        config={config}
      />
    </div>
  );
}
