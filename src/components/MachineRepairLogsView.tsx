import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Wrench, 
  Clock, 
  DollarSign, 
  Tag, 
  ExternalLink,
  Search,
  CheckCircle2,
  RefreshCcw,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Calendar
} from 'lucide-react';
import { subscribeToCollection, updateDocument, serverTimestamp } from '../services/db';
import { MaintenanceRecord, MachineInspectionStatus } from '../types';
import { format } from 'date-fns';

export default function MachineRepairLogsView() {
  const [logs, setLogs] = useState<MaintenanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState<MaintenanceRecord | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  
  const [repairForm, setRepairForm] = useState({
    repairDate: format(new Date(), 'yyyy-MM-dd'),
    repairDetails: '',
    cost: 0,
    vendor: '',
    nextMaintenanceDate: '',
    status: 'completed' as 'pending' | 'in_progress' | 'completed'
  });

  useEffect(() => {
    const unsub = subscribeToCollection('machineMaintenanceLogs', (data) => {
      const sorted = (data as MaintenanceRecord[]).sort((a, b) => 
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );
      setLogs(sorted);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const handleUpdateLog = async () => {
    if (!selectedLog || !selectedLog.id) return;
    setIsUpdating(true);
    try {
      await updateDocument('machineMaintenanceLogs', selectedLog.id, {
        ...repairForm,
        updatedAt: serverTimestamp()
      });
      setSelectedLog(null);
    } catch (err) {
      console.error(err);
      alert('Failed to update maintenance record.');
    } finally {
      setIsUpdating(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed': return <span className="px-3 py-1 bg-emerald-50 text-emerald-600 rounded-full text-[10px] font-black uppercase tracking-widest">Fixed</span>;
      case 'in_progress': return <span className="px-3 py-1 bg-amber-50 text-amber-600 rounded-full text-[10px] font-black uppercase tracking-widest">In Repair</span>;
      default: return <span className="px-3 py-1 bg-rose-50 text-rose-600 rounded-full text-[10px] font-black uppercase tracking-widest">Pending</span>;
    }
  };

  return (
    <div className="space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-black text-brand-900 tracking-tight">Machine Repair Tracking</h2>
          <p className="text-slate-500 font-medium tracking-wide">Manage technical issues identified during inspections.</p>
        </div>
        
        <div className="flex items-center gap-4 bg-white p-2 rounded-2xl shadow-subtle border border-slate-100">
           <div className="flex flex-col items-center px-4 border-r border-slate-100">
             <span className="text-[10px] font-black text-slate-400 uppercase">Pending</span>
             <span className="text-xl font-black text-rose-600">{logs.filter(l => l.status === 'pending').length}</span>
           </div>
           <div className="flex flex-col items-center px-4">
             <span className="text-[10px] font-black text-slate-400 uppercase">Fixed</span>
             <span className="text-xl font-black text-emerald-600">{logs.filter(l => l.status === 'completed').length}</span>
           </div>
        </div>
      </header>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Logs List */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-[40px] shadow-subtle border border-slate-100 overflow-hidden">
            <div className="p-6 border-b border-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-slate-800">Operational Issue Logs</h3>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Search machine..."
                  className="bg-slate-50 border-none rounded-xl pl-11 pr-4 py-2 text-sm font-medium focus:ring-2 focus:ring-brand-900/10"
                />
              </div>
            </div>
            
            <div className="divide-y divide-slate-50">
              {loading ? (
                <div className="p-20 flex flex-col items-center gap-4">
                  <RefreshCcw className="w-8 h-8 text-brand-900 animate-spin" />
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Accessing Logs...</p>
                </div>
              ) : logs.map((log) => (
                <div 
                  key={log.id} 
                  className={`p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 transition-all hover:bg-slate-50 cursor-pointer ${selectedLog?.id === log.id ? 'bg-brand-50/50' : ''}`}
                  onClick={() => {
                    setSelectedLog(log);
                    setRepairForm({
                      repairDate: log.repairDate || format(new Date(), 'yyyy-MM-dd'),
                      repairDetails: log.repairDetails || '',
                      cost: log.cost || 0,
                      vendor: log.vendor || '',
                      nextMaintenanceDate: log.nextMaintenanceDate || '',
                      status: log.status || 'completed'
                    });
                  }}
                >
                  <div className="flex gap-5">
                    <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                      log.status === 'completed' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                    }`}>
                      <Wrench className="w-7 h-7" />
                    </div>
                    <div>
                      <div className="flex items-center gap-3">
                        <h4 className="font-black text-slate-800 tracking-tight">{log.machineName}</h4>
                        {getStatusBadge(log.status)}
                      </div>
                      <p className="text-sm text-slate-500 mt-1 line-clamp-1">{log.issueDetails}</p>
                      <div className="flex items-center gap-4 mt-3">
                        <div className="flex items-center gap-1.5">
                          <Tag className="w-3 h-3 text-slate-300" />
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Audit ID: {log.inspectionId.substring(0, 8)}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-slate-300" />
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Reported: {log.createdAt ? format(log.createdAt.toDate(), 'dd MMM yyyy') : '-'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-4 md:flex-col md:items-end justify-between">
                    <div className="text-right">
                       <p className="text-[10px] font-black text-slate-300 uppercase">Cost incurred</p>
                       <p className="text-sm font-black text-brand-900">RM {log.cost || '0.00'}</p>
                    </div>
                    <ArrowRight className="w-5 h-5 text-slate-200" />
                  </div>
                </div>
              ))}
              
              {!loading && logs.length === 0 && (
                <div className="p-20 text-center space-y-4">
                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto text-slate-200">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h4 className="text-lg font-black text-slate-300 uppercase tracking-widest">No Repairs Logged</h4>
                  <p className="text-slate-400 text-sm">Machines passing all checks will not appear here.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Panel */}
        <div className="lg:col-span-4 space-y-6">
          <AnimatePresence mode="wait">
            {selectedLog ? (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                className="bg-brand-900 rounded-[40px] p-8 text-white shadow-2xl space-y-8 sticky top-8"
              >
                <div className="flex items-center justify-between">
                   <h3 className="text-xl font-black tracking-tight">Technical Action</h3>
                   <button onClick={() => setSelectedLog(null)} className="p-2 hover:bg-white/10 rounded-xl transition-colors">
                     <RefreshCcw className="w-4 h-4 text-white/50" />
                   </button>
                </div>

                <div className="space-y-6">
                  <div className="p-6 bg-white/5 rounded-3xl border border-white/10">
                     <span className="text-[10px] font-black text-brand-400 uppercase tracking-widest">Identified Issue</span>
                     <p className="text-sm mt-2 leading-relaxed italic text-white/80 font-medium">"{selectedLog.issueDetails}"</p>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-brand-400 uppercase ml-1">Repair Date</label>
                        <input 
                          type="date"
                          className="w-full bg-white/10 border-none rounded-2xl p-4 text-sm font-bold text-white focus:ring-2 focus:ring-brand-400"
                          value={repairForm.repairDate}
                          onChange={(e) => setRepairForm({...repairForm, repairDate: e.target.value})}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-brand-400 uppercase ml-1">Repair Cost</label>
                        <div className="relative">
                          <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-400" />
                          <input 
                            type="number"
                            className="w-full bg-white/10 border-none rounded-2xl p-4 pl-10 text-sm font-bold text-white focus:ring-2 focus:ring-brand-400"
                            value={repairForm.cost}
                            onChange={(e) => setRepairForm({...repairForm, cost: Number(e.target.value)})}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-brand-400 uppercase ml-1">Vendor / Service Provider</label>
                      <input 
                        type="text"
                        placeholder="Internal Team / External Vendor"
                        className="w-full bg-white/10 border-none rounded-2xl p-4 text-sm font-bold text-white placeholder:text-white/20 focus:ring-2 focus:ring-brand-400"
                        value={repairForm.vendor}
                        onChange={(e) => setRepairForm({...repairForm, vendor: e.target.value})}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-brand-400 uppercase ml-1">Repair Details</label>
                      <textarea 
                        placeholder="What parts were replaced? What was the fix?"
                        className="w-full bg-white/10 border-none rounded-2xl p-4 text-sm font-bold text-white placeholder:text-white/20 focus:ring-2 focus:ring-brand-400 min-h-[100px] resize-none"
                        value={repairForm.repairDetails}
                        onChange={(e) => setRepairForm({...repairForm, repairDetails: e.target.value})}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-brand-400 uppercase ml-1">Next Maintenance Date</label>
                      <input 
                        type="date"
                        className="w-full bg-white/10 border-none rounded-2xl p-4 text-sm font-bold text-white focus:ring-2 focus:ring-brand-400"
                        value={repairForm.nextMaintenanceDate}
                        onChange={(e) => setRepairForm({...repairForm, nextMaintenanceDate: e.target.value})}
                      />
                    </div>

                    <div className="flex gap-4 pt-4">
                       <button 
                         onClick={() => setRepairForm({...repairForm, status: 'pending'})}
                         className={`flex-1 py-4 rounded-2xl text-[10px] font-black uppercase transition-all ${repairForm.status === 'pending' ? 'bg-rose-500 text-white' : 'bg-white/10 text-white/50'}`}
                       >Pending</button>
                       <button 
                         onClick={() => setRepairForm({...repairForm, status: 'completed'})}
                         className={`flex-1 py-4 rounded-2xl text-[10px] font-black uppercase transition-all ${repairForm.status === 'completed' ? 'bg-emerald-500 text-white' : 'bg-white/10 text-white/50'}`}
                       >Completed</button>
                    </div>
                  </div>

                  <button 
                    onClick={handleUpdateLog}
                    disabled={isUpdating}
                    className="w-full py-5 bg-white text-brand-900 rounded-3xl font-black flex items-center justify-center gap-3 hover:bg-brand-400 hover:text-white transition-all shadow-xl active:scale-95 disabled:opacity-50"
                  >
                    {isUpdating ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
                    {isUpdating ? 'SAVING DATA...' : 'FINALIZE REPAIR LOG'}
                  </button>
                </div>
              </motion.div>
            ) : (
              <div className="bg-slate-100 rounded-[40px] p-12 text-center space-y-6 border border-slate-200 border-dashed sticky top-8">
                <div className="w-20 h-20 bg-white rounded-3xl flex items-center justify-center mx-auto text-slate-300 shadow-sm">
                  <ArrowRight className="w-10 h-10 -rotate-45" />
                </div>
                <h4 className="text-xl font-black text-slate-400 uppercase tracking-tight">Select Log to Edit</h4>
                <p className="text-slate-400 text-sm leading-relaxed">
                  Update repair details, costs, and set next maintenance dates for failed equipment.
                </p>
                
                <div className="p-6 bg-rose-50 rounded-3xl border border-rose-100/50 flex gap-4 text-left">
                  <ShieldAlert className="w-6 h-6 text-rose-600 shrink-0" />
                  <div>
                    <h5 className="text-[10px] font-black text-rose-800 uppercase tracking-widest">Compliance Rule</h5>
                    <p className="text-[11px] text-rose-700 mt-1 font-medium italic">Safety rules mandate that all repairs must be logged with specific detail and cost before returning to active duty.</p>
                  </div>
                </div>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
