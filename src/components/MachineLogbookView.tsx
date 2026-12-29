import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Settings, 
  Search, 
  Plus, 
  History, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  FileText, 
  FileSpreadsheet,
  QrCode,
  Edit2,
  Trash2,
  Loader2,
  ArrowUpRight,
  ArrowDownLeft,
  Filter,
  Monitor,
  X,
  Download,
  RefreshCcw,
  User
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { LogbookMachine, MachineLog, LogStatus, SystemConfig, LogbookWorker } from '../types';
import { subscribeToCollection, addDocument, updateDocument, deleteDocument, serverTimestamp, toDate } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { format, isAfter, subHours, isSameDay, isSameWeek, isSameMonth, startOfDay, startOfWeek, startOfMonth } from 'date-fns';
import { generateMachineLogReport } from '../services/pdfService';
import * as XLSX from 'xlsx';

export default function MachineLogbookView() {
  const [machines, setMachines] = useState<LogbookMachine[]>([]);
  const [workers, setWorkers] = useState<LogbookWorker[]>([]);
  const [logs, setLogs] = useState<MachineLog[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'status' | 'history' | 'inventory' | 'analytics'>('status');
  const [inventorySubTab, setInventorySubTab] = useState<'machines' | 'workers'>('machines');
  const [isInitializing, setIsInitializing] = useState(false);
  
  // Modals
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [showWorkerModal, setShowWorkerModal] = useState(false);
  const [showLogDetails, setShowLogDetails] = useState<MachineLog | null>(null);
  const [showQrModal, setShowQrModal] = useState<LogbookMachine | null>(null);
  const [editingMachine, setEditingMachine] = useState<LogbookMachine | null>(null);
  const [editingWorker, setEditingWorker] = useState<LogbookWorker | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showQrSelectModal, setShowQrSelectModal] = useState(false);
  const [showGeneralQrModal, setShowGeneralQrModal] = useState(false);
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredLogs = useMemo(() => {
    if (!searchQuery.trim()) return logs;
    const q = searchQuery.toLowerCase().trim();
    return logs.filter(log => {
      const workerName = (log.workerName || '').toLowerCase();
      const machineName = (log.machineName || '').toLowerCase();
      const checkoutRemarks = (log.checkoutRemarks || '').toLowerCase();
      const returnRemarks = (log.returnRemarks || '').toLowerCase();
      const checkoutDamage = (log.checkoutDamageDescription || '').toLowerCase();
      const returnDamage = (log.returnDamageDescription || '').toLowerCase();
      return workerName.includes(q) || 
             machineName.includes(q) || 
             checkoutRemarks.includes(q) || 
             returnRemarks.includes(q) ||
             checkoutDamage.includes(q) ||
             returnDamage.includes(q);
    });
  }, [logs, searchQuery]);

  useEffect(() => {
    const unsubConfig = subscribeToConfig(setConfig);
    
    // Use a combined listener approach for better loading state handling
    let machinesLoaded = false;
    let logsLoaded = false;

    const unsubMachines = subscribeToCollection('logbookMachines', (data) => {
      const mList = data as LogbookMachine[];
      setMachines(mList);
      machinesLoaded = true;
      if (logsLoaded) setLoading(false);
      
      // Immediate seed check if we have data (or empty array)
      if (mList.length === 0 && !isInitializing) {
        autoSeedMachines();
      }
    });

    const unsubWorkers = subscribeToCollection('logbookWorkers', (data) => {
      const wList = data as LogbookWorker[];
      setWorkers(wList);
      if (wList.length === 0 && !isInitializing) {
        autoSeedWorkers();
      }
    });

    const unsubLogs = subscribeToCollection('machineLogs', (data) => {
      setLogs((data as MachineLog[]).sort((a,b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime()));
      logsLoaded = true;
      if (machinesLoaded) setLoading(false);
    });

    // Fallback loading state
    const timer = setTimeout(() => {
      setLoading(false);
    }, 3000);

    return () => {
      unsubConfig();
      unsubMachines();
      unsubWorkers();
      unsubLogs();
      clearTimeout(timer);
    };
  }, []);

  // Immediate seed for empty collections is handled in the subscriber to prevent blank screen
  const autoSeedMachines = async () => {
    setIsInitializing(true);
    const initial = [
      { name: 'Walk-behind floor Scrubber', nameBn: 'ওয়াক-বিহাইন্ড ফ্লোর স্ক্রাবার' },
      { name: 'High pressure water jet', nameBn: 'হাই প্রেসার ওয়াটার জেট' },
      { name: 'Single disk scrubbing machine', nameBn: 'সিঙ্গেল ডিস্ক স্ক্রাবিং মেশিন' },
      { name: 'ELCB 1', nameBn: 'ইএলসিবি ১' },
      { name: 'ELCB 2', nameBn: 'ইএলসিবি ২' },
      { name: 'Wet & dry vacuum', nameBn: 'ওয়েট অ্যান্ড ড্রাই ভ্যাকুয়াম' },
      { name: 'Dry vacuum', nameBn: 'ড্রাই ভ্যাকুয়াম' },
      { name: 'Extension wire', nameBn: 'এক্সটেনশন ওয়্যার' },
      { name: 'HEPA Filter vacuum', nameBn: 'হেপা ফিল্টার ভ্যাকুয়াম' }
    ];

    try {
      const serials = [
        'SN-SC750-01', 'SN-WPJ500-02', 'SN-SDA400-03', 'SN-ELCB-01', 'SN-ELCB-02', 
        'SN-WNV-50L-01', 'SN-DV-20L-02', 'SN-EXT-30M-01', 'SN-HEPA-V1'
      ];

      for(let i = 0; i < initial.length; i++) {
        await addDocument('logbookMachines', {
          ...initial[i],
          serialNumber: serials[i],
          category: 'Cleaning',
          isActive: true,
          status: 'available',
          createdAt: serverTimestamp()
        });
      }
    } catch (err) {
      console.error('Seed failed', err);
    } finally {
      setIsInitializing(false);
    }
  };

  const autoSeedWorkers = async () => {
    const initial = [
      { name: 'Ariful Islam' },
      { name: 'Monir Hussain' },
      { name: 'Sujon Mia' },
      { name: 'Kamrul Hasan' },
      { name: 'Babul Sheikh' },
      { name: 'Habibur Rahman' }
    ];
    for (const w of initial) {
      await addDocument('logbookWorkers', {
        ...w,
        isActive: true,
        createdAt: serverTimestamp()
      });
    }
  };

  // Stats
  const stats = useMemo(() => {
    const inUse = machines.filter(m => m.status === 'in_use').length;
    const overdue = logs.filter(l => l.status === LogStatus.CHECKED_OUT && isAfter(new Date(), subHours(toDate(l.timeOut), 8))).length;
    const damaged = logs.filter(l => {
      const hasCheckoutIssue = l.checkoutChecklist && Object.values(l.checkoutChecklist).some(v => !v);
      const hasReturnIssue = l.returnChecklist && Object.values(l.returnChecklist).some(v => !v);
      return hasCheckoutIssue || hasReturnIssue;
    }).length;
    
    return { inUse, overdue, damaged, total: machines.length };
  }, [machines, logs]);

  const damageAnalytics = useMemo(() => {
    const workerStats: Record<string, { totalLogs: number, issueLogs: number, specificIssues: Record<string, number> }> = {};
    
    logs.forEach(log => {
      if (!workerStats[log.workerName]) {
        workerStats[log.workerName] = { totalLogs: 0, issueLogs: 0, specificIssues: {} };
      }
      
      workerStats[log.workerName].totalLogs++;
      
      const allChecks = { ...(log.checkoutChecklist || {}), ...(log.returnChecklist || {}) };
      const failedItems = Object.entries(allChecks).filter(([_, v]) => !v);
      
      if (failedItems.length > 0) {
        workerStats[log.workerName].issueLogs++;
        failedItems.forEach(([key]) => {
          const cleanKey = key.replace(/visual_|func_|spec_|return_/g, '').replace(/_/g, ' ');
          workerStats[log.workerName].specificIssues[cleanKey] = (workerStats[log.workerName].specificIssues[cleanKey] || 0) + 1;
        });
      }
    });

    return Object.entries(workerStats)
      .map(([name, data]) => ({
        name,
        ...data,
        issueRate: ((data.issueLogs / data.totalLogs) * 100).toFixed(1)
      }))
      .sort((a, b) => b.issueLogs - a.issueLogs);
  }, [logs]);

  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const data = {
      name: formData.get('name') as string,
      nameBn: formData.get('nameBn') as string,
      serialNumber: formData.get('serialNumber') as string,
      category: formData.get('category') as string,
      isActive: true,
      status: editingMachine ? editingMachine.status : 'available',
      createdAt: editingMachine ? editingMachine.createdAt : serverTimestamp(),
    };

    setIsSaving(true);
    try {
      if (editingMachine) {
        await updateDocument('logbookMachines', editingMachine.id, data);
      } else {
        await addDocument('logbookMachines', data);
      }
      setShowMachineModal(false);
      setEditingMachine(null);
    } catch (err) {
      alert('Save failed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteMachine = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this machine? This will not delete its history.')) return;
    try {
      await deleteDocument('logbookMachines', id);
    } catch (err) {
      alert('Delete failed');
    }
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const data = {
      name: formData.get('name') as string,
      nameBn: formData.get('nameBn') as string,
      isActive: true,
      createdAt: editingWorker ? editingWorker.createdAt : serverTimestamp(),
    };

    setIsSaving(true);
    try {
      if (editingWorker) {
        await updateDocument('logbookWorkers', editingWorker.id, data);
      } else {
        await addDocument('logbookWorkers', data);
      }
      setShowWorkerModal(false);
      setEditingWorker(null);
    } catch (err) {
      alert('Save worker failed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteWorker = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this worker?')) return;
    try {
      await deleteDocument('logbookWorkers', id);
    } catch (err) {
      alert('Delete failed');
    }
  };

  const exportExcel = () => {
    const data = filteredLogs.map(l => ({
      'Date': format(toDate(l.timeOut), 'dd/MM/yyyy'),
      'Machine': l.machineName,
      'Worker': l.workerName,
      'Time Out': format(toDate(l.timeOut), 'HH:mm'),
      'Time In': l.timeIn ? format(toDate(l.timeIn), 'HH:mm') : 'N/A',
      'New Damage Found': (l.checkoutNewDamage || l.returnNewDamage) ? 'YES' : 'NO',
      'Damage Description': l.checkoutDamageDescription || l.returnDamageDescription || '',
      'Status': l.status,
      'Remarks': l.returnRemarks || l.checkoutRemarks || ''
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "MachineLogs");
    XLSX.writeFile(wb, `MachineLogbook_${format(new Date(), 'yyyyMMdd')}.xlsx`);
  };

  const seedInitialMachines = async () => {
    if (!window.confirm('Seed initial machine list?')) return;
    const initial = [
      { name: 'Walk-behind floor Scrubber', nameBn: 'ওয়াক-বিহাইন্ড ফ্লোর স্ক্রাবার' },
      { name: 'High pressure water jet', nameBn: 'হাই প্রেসার ওয়াটার জেট' },
      { name: 'Single disk scrubbing machine', nameBn: 'সিঙ্গেল ডিস্ক স্ক্রাবিং মেশিন' },
      { name: 'ELCB 1', nameBn: 'ইএলসিবি ১' },
      { name: 'ELCB 2', nameBn: 'ইএলসিবি ২' },
      { name: 'Wet & dry vacuum', nameBn: 'ওয়েট অ্যান্ড ড্রাই ভ্যাকুয়াম' },
      { name: 'Dry vacuum', nameBn: 'ড্রাই ভ্যাকুয়াম' },
      { name: 'Extension wire', nameBn: 'এক্সটেনশন ওয়্যার' },
      { name: 'HEPA Filter vacuum', nameBn: 'হেপা ফিল্টার ভ্যাকুয়াম' }
    ];

    for(const m of initial) {
      await addDocument('logbookMachines', {
        ...m,
        serialNumber: 'SN-' + Math.random().toString(36).substr(2, 6).toUpperCase(),
        category: 'Cleaning',
        isActive: true,
        status: 'available',
        createdAt: serverTimestamp()
      });
    }
    alert('Seeded successfully');
  };

  const generateTypedReport = (type: 'daily' | 'weekly' | 'monthly') => {
    const now = new Date();
    let filteredLogs = [];
    let title = "";

    if (type === 'daily') {
      filteredLogs = logs.filter(l => isSameDay(toDate(l.timeOut), now));
      title = `Daily Machine Audit Log - ${format(now, 'dd MMM yyyy')}`;
    } else if (type === 'weekly') {
      filteredLogs = logs.filter(l => isSameWeek(toDate(l.timeOut), now));
      title = `Weekly Machine Audit Log - Week ${format(now, 'ww, yyyy')}`;
    } else {
      filteredLogs = logs.filter(l => isSameMonth(toDate(l.timeOut), now));
      title = `Monthly Machine Audit Log - ${format(now, 'MMMM yyyy')}`;
    }

    if (filteredLogs.length === 0) {
      alert("No logs found for this period.");
      return;
    }

    generateMachineLogReport(filteredLogs, title, config);
  };

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-black text-slate-900 flex items-center gap-3">
            <Monitor className="w-10 h-10 text-blue-600" />
            Machine Logbook System
          </h2>
          <p className="text-slate-500 font-medium">Real-time equipment tracking and usage history.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <a 
              href="/worker-logbook"
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-4 bg-blue-600 text-white rounded-[24px] font-black uppercase text-[11px] tracking-[0.1em] shadow-xl hover:bg-blue-700 active:scale-95 transition-all flex items-center gap-3 border-2 border-blue-600 group"
            >
              <div className="p-2 bg-white/20 rounded-lg group-hover:scale-110 transition-transform">
                <ArrowUpRight className="w-5 h-5 text-white" />
              </div>
              Test Worker Portal
            </a>
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-center">Open in new tab</p>
          </div>
          <div className="flex flex-col gap-1">
            <button 
              type="button"
              onClick={() => setShowGeneralQrModal(true)}
              className="px-6 py-4 bg-slate-900 text-white rounded-[24px] font-black uppercase text-[11px] tracking-[0.1em] shadow-xl hover:bg-slate-800 active:scale-95 transition-all flex items-center gap-3 border-2 border-slate-900 group"
            >
              <div className="p-2 bg-blue-600 rounded-lg group-hover:scale-110 transition-transform">
                <QrCode className="w-5 h-5 text-white" />
              </div>
              Permanent Worker QR Access
            </button>
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-center">Scan to open Portal</p>
          </div>
          <div className="flex flex-col gap-1">
            <button 
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-4 bg-white hover:bg-slate-50 text-slate-700 rounded-[24px] font-black uppercase text-[11px] tracking-[0.1em] shadow-xl active:scale-95 transition-all flex items-center gap-3 border-2 border-slate-200 group cursor-pointer"
            >
              <div className="p-2 bg-slate-100 rounded-lg group-hover:rotate-180 transition-all duration-500">
                <RefreshCcw className="w-5 h-5 text-slate-500" />
              </div>
              Refresh Dashboard
            </button>
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest text-center">Reload database state</p>
          </div>
          <div className="flex flex-col gap-2 items-start mt-1">
            <div className="flex gap-2">
              <button 
                onClick={exportExcel}
                className="px-4 py-2.5 bg-emerald-50 text-emerald-700 rounded-2xl font-bold border border-emerald-100 flex items-center gap-2 hover:bg-emerald-100 transition-colors shadow-sm"
              >
                <FileSpreadsheet className="w-5 h-5" />
                Excel
              </button>
            </div>
            <div className="flex gap-2 bg-slate-100 p-1 rounded-2xl">
              <button 
                onClick={() => generateTypedReport('daily')}
                className="px-3 py-1.5 bg-white text-slate-700 rounded-xl font-bold text-[10px] uppercase tracking-wider shadow-sm hover:bg-blue-50 transition-colors"
              >
                Daily PDF
              </button>
              <button 
                onClick={() => generateTypedReport('weekly')}
                className="px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-xl font-bold text-[10px] uppercase tracking-wider transition-colors"
              >
                Weekly
              </button>
              <button 
                onClick={() => generateTypedReport('monthly')}
                className="px-3 py-1.5 text-slate-500 hover:text-slate-700 rounded-xl font-bold text-[10px] uppercase tracking-wider transition-colors"
              >
                Monthly
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Machines', value: stats.total, color: 'text-blue-600', bg: 'bg-blue-50', icon: Monitor },
          { label: 'Currently Out', value: stats.inUse, color: 'text-amber-600', bg: 'bg-amber-50', icon: ArrowUpRight },
          { label: 'Overdue Returns', value: stats.overdue, color: 'text-rose-600', bg: 'bg-rose-50', icon: Clock },
          { label: 'Damages Reported', value: stats.damaged, color: 'text-rose-700', bg: 'bg-rose-100', icon: AlertTriangle },
        ].map((s, i) => (
          <div key={i} className={`${s.bg} p-6 rounded-[32px] border border-white/50 shadow-sm flex items-center gap-4`}>
            <div className="p-3 bg-white/80 rounded-2xl">
              <s.icon className={`w-6 h-6 ${s.color}`} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest opacity-60 leading-none mb-1">{s.label}</p>
              <p className={`text-2xl font-black ${s.color}`}>{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 p-1.5 rounded-[24px] self-start inline-flex">
        {[
          { id: 'status', label: 'Current Status', icon: CheckCircle2 },
          { id: 'history', label: 'Usage History', icon: History },
          { id: 'analytics', label: 'Damage Analytics', icon: AlertTriangle },
          { id: 'inventory', label: 'Inventory', icon: Settings },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              activeTab === tab.id ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {activeTab === 'status' && (
            <motion.div 
              key="status"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className={machines.length > 0 ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "flex flex-col items-center justify-center py-20 bg-white rounded-[40px] border border-dashed border-slate-200 text-center w-full space-y-4 px-6"}
            >
              {machines.length > 0 ? machines.map(m => {
                const activeLog = logs.find(l => l.machineId === m.id && l.status === LogStatus.CHECKED_OUT);
                return (
                  <div key={m.id} className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-subtle flex flex-col space-y-4">
                    <div className="flex justify-between items-start">
                      <div className="space-y-1">
                        <h4 className="font-black text-slate-900 leading-tight">{m.name}</h4>
                        <p className="text-[10px] font-black text-slate-400 uppercase">{m.serialNumber}</p>
                      </div>
                      <div className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${
                        m.status === 'in_use' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {m.status.replace('_', ' ')}
                      </div>
                    </div>

                    {activeLog ? (
                      <div className="bg-slate-50 p-4 rounded-2xl space-y-2 border border-slate-100">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                          <span className="flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5" /> Taken By</span>
                          <span className="text-slate-900">{activeLog.workerName}</span>
                        </div>
                        <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Time Out</span>
                          <span className="text-slate-900">{format(toDate(activeLog.timeOut), 'HH:mm dd/MM')}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex items-center justify-center p-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                        <p className="text-xs font-bold text-slate-400 italic">Available for use</p>
                      </div>
                    )}

                    <div className="flex gap-2 items-center">
                      <button 
                        className="flex-1 py-2.5 bg-blue-50 text-blue-600 rounded-xl font-bold text-xs hover:bg-blue-100 transition-colors flex items-center justify-center gap-2"
                        onClick={() => setShowQrModal(m)}
                      >
                        <QrCode className="w-4 h-4" />
                        View QR Code
                      </button>
                    </div>
                  </div>
                );
              }) : (
                <>
                  <div className="w-20 h-20 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center mx-auto">
                    <Monitor className="w-10 h-10" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xl font-bold text-slate-800">No Machines Found</h3>
                    <p className="text-slate-500 max-w-xs mx-auto">Please add your equipment in the Inventory Management tab or seed the default list.</p>
                  </div>
                  <button 
                    onClick={() => setActiveTab('inventory')}
                    className="text-blue-600 font-bold hover:underline"
                  >
                    Go to Inventory Management
                  </button>
                </>
              )}
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm">
                <div>
                  <h3 className="text-lg font-black text-slate-800">Usage History</h3>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Complete records of all machine transactions</p>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                  <div className="relative w-full sm:w-[320px]">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search worker, machine, or remarks..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-12 pr-10 py-2.5 w-full bg-slate-50 border border-slate-100 rounded-2xl text-xs font-bold placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-400 focus:bg-white transition-all shadow-sm"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button 
                    onClick={() => generateMachineLogReport(filteredLogs, "Machine Logbook Records", config)}
                    className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-slate-800 transition-all shadow-lg active:scale-95"
                  >
                    <Download className="w-4 h-4" /> Export PDF
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-[40px] border border-slate-100 shadow-subtle overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      <th className="px-6 py-4">Machine</th>
                      <th className="px-6 py-4">Worker</th>
                      <th className="px-6 py-4">Out</th>
                      <th className="px-6 py-4">In</th>
                      <th className="px-6 py-4">Condition</th>
                      <th className="px-6 py-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredLogs.map(log => (
                      <tr key={log.id} className="text-xs font-bold text-slate-600 hover:bg-slate-50/50 transition-colors cursor-pointer" onClick={() => setShowLogDetails(log)}>
                        <td className="px-6 py-4 text-slate-900">{log.machineName}</td>
                        <td className="px-6 py-4">{log.workerName}</td>
                        <td className="px-6 py-4">{format(toDate(log.timeOut), 'HH:mm (dd/MM)')}</td>
                        <td className="px-6 py-4">{log.timeIn ? format(toDate(log.timeIn), 'HH:mm (dd/MM)') : '-'}</td>
                        <td className="px-6 py-4">
                          {log.returnChecklist && !log.returnChecklist.return_noDamage ? (
                            <span className="text-rose-600 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Issue</span>
                          ) : log.timeIn ? (
                            <span className="text-emerald-600">Good</span>
                          ) : '-'}
                        </td>
                        <td className="px-6 py-4">
                          <button className="text-blue-600 hover:bg-blue-50 px-3 py-1 rounded-lg">Details</button>
                        </td>
                      </tr>
                    ))}
                    {filteredLogs.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-6 py-20 text-center text-slate-400 font-bold italic tracking-wide">
                          {logs.length === 0 ? "No records yet." : "No records match your search criteria."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {activeTab === 'analytics' && (
            <motion.div 
              key="analytics"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-sm space-y-4">
                <div>
                  <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-6 h-6 text-rose-500" />
                    Damage & Accountability Analytics
                  </h3>
                  <p className="text-sm font-bold text-slate-400 uppercase tracking-widest mt-1">Ranking of workers with most reported machine issues</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 auto-rows-fr">
                  {damageAnalytics.map((worker, i) => (
                    <div key={i} className="bg-slate-50 p-6 rounded-[32px] border border-slate-200 flex flex-col justify-between group hover:border-rose-200 transition-all">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center font-black text-slate-400 group-hover:bg-rose-600 group-hover:text-white transition-all">
                            #{i + 1}
                          </div>
                          <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-tighter ${
                            parseFloat(worker.issueRate) > 20 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                          }`}>
                            {worker.issueRate}% Failure Rate
                          </span>
                        </div>
                        <h4 className="text-lg font-black text-slate-900 group-hover:text-rose-700 transition-colors">{worker.name}</h4>
                        <div className="mt-4 flex gap-6">
                          <div>
                            <p className="text-[9px] font-black uppercase text-slate-400 tracking-widest leading-none mb-1">Total Logs</p>
                            <p className="text-xl font-black text-slate-800">{worker.totalLogs}</p>
                          </div>
                          <div>
                            <p className="text-[9px] font-black uppercase text-slate-400 tracking-widest leading-none mb-1">Issue Logs</p>
                            <p className="text-xl font-black text-rose-600">{worker.issueLogs}</p>
                          </div>
                        </div>
                      </div>

                      {Object.keys(worker.specificIssues).length > 0 && (
                        <div className="mt-6 pt-4 border-t border-slate-200">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-2 font-bold">Top Failure Items</p>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(worker.specificIssues).slice(0, 3).map(([issue, count]) => (
                                <span key={issue} className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[9px] font-bold text-slate-600">
                                  {issue}: {count}
                                </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {damageAnalytics.length === 0 && (
                    <div className="col-span-full py-20 text-center text-slate-400 italic font-bold">No failure data available yet. Keep up the good work!</div>
                  )}
                </div>
              </div>

              <div className="bg-amber-100 p-8 rounded-[40px] border border-amber-200 flex items-start gap-4">
                <div className="p-3 bg-white rounded-2xl shadow-sm text-amber-600">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-amber-900 font-black">Accountability Advice</h4>
                  <p className="text-amber-700 text-sm font-medium mt-1">
                    Workers showing more than a 20% failure rate should be called for a one-on-one session to discuss machine handling. Tracking these trends helps reduce maintenance costs.
                  </p>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'inventory' && (
            <motion.div 
              key="inventory"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              {/* Sub-tabs */}
              <div className="flex gap-4 border-b border-slate-100 pb-2">
                <button 
                  onClick={() => setInventorySubTab('machines')}
                  className={`text-sm font-black uppercase tracking-widest pb-2 px-2 transition-all ${inventorySubTab === 'machines' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-400'}`}
                >
                  Machines
                </button>
                <button 
                  onClick={() => setInventorySubTab('workers')}
                  className={`text-sm font-black uppercase tracking-widest pb-2 px-2 transition-all ${inventorySubTab === 'workers' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-slate-400'}`}
                >
                  Workers
                </button>
              </div>

              {inventorySubTab === 'machines' ? (
                <>
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                      <h3 className="text-lg font-black text-slate-800">Machine Inventory</h3>
                      <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Manage and track your equipment ({machines.length})</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button 
                        onClick={() => setShowQrSelectModal(true)}
                        className="px-6 py-2 bg-slate-900 text-white rounded-2xl font-bold flex items-center gap-2 hover:bg-slate-800 transition-all shadow-lg active:scale-95"
                      >
                        <QrCode className="w-5 h-5" /> Generate Tags
                      </button>
                      <button 
                        onClick={() => { setEditingMachine(null); setShowMachineModal(true); }}
                        className="px-6 py-2 bg-blue-600 text-white rounded-2xl font-bold flex items-center gap-2 shadow-lg shadow-blue-600/20 active:scale-95 transition-all"
                      >
                        <Plus className="w-5 h-5" /> Add Machine
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {machines.map(m => (
                      <div key={m.id} className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm flex flex-col items-center text-center space-y-4 transition-all hover:border-blue-100 group">
                        <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-500 transition-colors">
                          <Monitor className="w-8 h-8" />
                        </div>
                        <div>
                          <h4 className="font-black text-slate-900 leading-tight">{m.name}</h4>
                          <p className="text-[10px] text-slate-400 font-black uppercase mt-1 tracking-widest">{m.serialNumber}</p>
                        </div>
                        <div className="flex gap-2 w-full pt-2">
                          <button 
                            onClick={() => { setEditingMachine(m); setShowMachineModal(true); }}
                            className="flex-1 py-3 bg-slate-50 text-slate-600 rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-slate-100 transition-colors"
                          >
                            Edit
                          </button>
                          <button 
                            onClick={(e) => handleDeleteMachine(m.id, e)}
                            className="flex-1 py-3 bg-rose-50 text-rose-600 rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-rose-100 transition-colors"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-lg font-black text-slate-800">Worker List</h3>
                      <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">Manage cleaning staff ({workers.length})</p>
                    </div>
                    <button 
                      onClick={() => { setEditingWorker(null); setShowWorkerModal(true); }}
                      className="px-6 py-2 bg-slate-900 text-white rounded-2xl font-bold flex items-center gap-2 active:scale-95 transition-all"
                    >
                      <Plus className="w-5 h-5" /> Add Worker
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {workers.map(w => (
                      <div key={w.id} className="bg-white p-5 rounded-[32px] border border-slate-100 flex items-center justify-between group">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors">
                            <User className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="font-black text-slate-900">{w.name}</p>
                            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest">{w.nameBn || 'Worker'}</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => { setEditingWorker(w); setShowWorkerModal(true); }} className="p-2 text-slate-400 hover:text-blue-600 transition-colors"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteWorker(w.id)} className="p-2 text-slate-400 hover:text-rose-600 transition-colors"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* General Worker Access QR Modal */}
      <AnimatePresence>
        {showGeneralQrModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-sm rounded-[48px] shadow-2xl overflow-hidden p-8 text-center space-y-6"
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-xl font-black text-slate-800">Permanent Worker Access</h3>
                <button 
                  onClick={() => setShowGeneralQrModal(false)}
                  className="p-2 hover:bg-slate-50 rounded-full text-slate-400"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="bg-slate-900 p-8 rounded-[40px] flex items-center justify-center shadow-inner relative overflow-hidden group">
                <div className="absolute inset-0 bg-blue-600/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                <QRCodeSVG 
                  value={`${window.location.origin}/worker-logbook`}
                  size={200}
                  level="H"
                  includeMargin={true}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                />
              </div>

              <div className="space-y-1">
                <h4 className="font-black text-slate-900">Worker Dashboard QR</h4>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-relaxed">
                  Scan this to access the selective machine logbook portal.
                </p>
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col gap-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Direct Portal URL</p>
                <code className="text-[9px] font-mono break-all text-blue-600 bg-white/80 p-2 rounded-lg border border-slate-100">
                  {`${window.location.origin}/worker-logbook`}
                </code>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={() => window.print()}
                  className="py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 active:scale-95 transition-all shadow-xl"
                >
                  <Download className="w-5 h-5" />
                  Print QR
                </button>
                <button 
                  onClick={() => setShowQrSelectModal(true)}
                  className="py-4 bg-blue-50 text-blue-600 rounded-2xl font-black uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 active:scale-95 transition-all border border-blue-100"
                >
                  <Monitor className="w-5 h-5" />
                  Specific Tags
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* QR Selection Modal */}
      <AnimatePresence>
        {showQrSelectModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-2xl rounded-[48px] shadow-2xl overflow-hidden"
            >
              <div className="bg-slate-900 p-8 text-white flex justify-between items-center">
                <div>
                  <h3 className="text-2xl font-black">Generate QR Access</h3>
                  <p className="opacity-60 text-sm font-medium">Select a machine to view its worker access QR code.</p>
                </div>
                <button onClick={() => setShowQrSelectModal(false)} className="p-2 hover:bg-white/10 rounded-full"><X className="w-6 h-6" /></button>
              </div>
              <div className="p-8 max-h-[60vh] overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3">
                {machines.map(m => (
                  <button 
                    key={m.id}
                    onClick={() => {
                      setShowQrModal(m);
                      setShowQrSelectModal(false);
                    }}
                    className="flex items-center gap-4 p-4 rounded-2xl border border-slate-100 hover:border-blue-200 hover:bg-blue-50/30 transition-all text-left group"
                  >
                    <div className="p-3 bg-slate-50 rounded-xl group-hover:bg-blue-100 group-hover:text-blue-600 transition-colors">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-black text-slate-800 text-sm leading-tight">{m.name}</p>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{m.serialNumber}</p>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* QR Code Modal */}
      <AnimatePresence>
        {showQrModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-sm rounded-[48px] shadow-2xl overflow-hidden p-8 text-center space-y-6"
            >
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-xl font-black text-slate-800">Machine QR Access</h3>
                <button 
                  onClick={() => setShowQrModal(null)}
                  className="p-2 hover:bg-slate-50 rounded-full text-slate-400"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="bg-slate-50 p-8 rounded-[40px] flex items-center justify-center border border-slate-100">
                <QRCodeSVG 
                  value={`${window.location.origin}/worker-logbook?machineId=${showQrModal.id}`}
                  size={200}
                  level="H"
                  includeMargin={true}
                />
              </div>

              <div className="space-y-1">
                <h4 className="font-black text-slate-900">{showQrModal.name}</h4>
                <p className="text-xs font-bold text-slate-400">{showQrModal.serialNumber}</p>
              </div>

              <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 flex flex-col gap-2">
                <p className="text-[10px] font-black text-blue-700 uppercase tracking-widest text-center">Standard Access URL</p>
                <code className="text-[9px] font-mono break-all text-blue-600 bg-white/50 p-2 rounded-lg">
                  {`${window.location.origin}/worker-logbook?machineId=${showQrModal.id}`}
                </code>
              </div>

              <button 
                onClick={() => window.print()}
                className="w-full py-4 bg-slate-900 text-white rounded-3xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 active:scale-95 transition-all shadow-xl"
              >
                <Download className="w-5 h-5" />
                Print QR Tag
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Log Details Modal */}
      <AnimatePresence>
        {showLogDetails && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-2xl rounded-[48px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              <div className="bg-slate-900 p-8 text-white flex justify-between items-center">
                <div>
                  <h3 className="text-2xl font-black">Usage Details</h3>
                  <p className="opacity-60 text-sm font-medium">{showLogDetails.machineName} - {format(toDate(showLogDetails.timeOut), 'PPP')}</p>
                </div>
                <button onClick={() => setShowLogDetails(null)} className="p-2 hover:bg-white/10 rounded-full"><X className="w-6 h-6" /></button>
              </div>
              
              <div className="p-8 overflow-y-auto space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1 border-l-2 border-blue-500 ml-1">Checkout Info</h4>
                    <div className="bg-slate-50 p-4 rounded-2xl space-y-2">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-slate-500">Worker</span>
                        <span className="text-slate-900">{showLogDetails.workerName}</span>
                      </div>
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-slate-500">Time Out</span>
                        <span className="text-slate-900">{format(toDate(showLogDetails.timeOut), 'HH:mm')}</span>
                      </div>
                      <div className="pt-2">
                        <p className="text-[9px] font-black uppercase text-slate-400 mb-2">Checkout Checklist</p>
                        <div className="space-y-1">
                          {showLogDetails.checkoutChecklist && Object.entries(showLogDetails.checkoutChecklist).map(([key, value]) => (
                            <div key={key} className="flex items-center gap-2 text-[11px] font-bold">
                              {value ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />}
                              <span className={value ? "text-slate-900" : "text-rose-600"}>{key.replace(/checkout_|visual_|func_|spec_/g, '').replace(/_/g, ' ')}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      {(showLogDetails.checkoutNewDamage || showLogDetails.checkoutDamageDescription) && (
                        <div className="pt-3 p-3 bg-rose-50 rounded-xl border border-rose-100 mt-2">
                          <p className="text-[9px] font-black uppercase text-rose-500 mb-1">New Damage Reported (Checkout)</p>
                          <p className="text-[11px] font-black text-rose-900">{showLogDetails.checkoutDamageDescription || 'Damage reported without description.'}</p>
                        </div>
                      )}
                      {showLogDetails.checkoutRemarks && (
                        <div className="pt-2">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-1">Remarks</p>
                          <p className="text-[11px] font-medium text-slate-600 italic">"{showLogDetails.checkoutRemarks}"</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1 border-l-2 border-amber-500 ml-1">Return Info</h4>
                    {showLogDetails.timeIn ? (
                      <div className="bg-slate-50 p-4 rounded-2xl space-y-2">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-slate-500">Time In</span>
                          <span className="text-slate-900">{format(toDate(showLogDetails.timeIn), 'HH:mm')}</span>
                        </div>
                        <div className="pt-2">
                          <p className="text-[9px] font-black uppercase text-slate-400 mb-2">Return Checklist</p>
                          <div className="space-y-1">
                            {showLogDetails.returnChecklist && Object.entries(showLogDetails.returnChecklist).map(([key, value]) => (
                              <div key={key} className="flex items-center gap-2 text-[11px] font-bold">
                                {value ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />}
                                <span className={value ? "text-slate-900" : "text-rose-600"}>{key.replace(/return_/g, '').replace(/_/g, ' ')}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        {(showLogDetails.returnNewDamage || showLogDetails.returnDamageDescription) && (
                          <div className="pt-3 p-3 bg-rose-50 rounded-xl border border-rose-100 mt-2">
                            <p className="text-[9px] font-black uppercase text-rose-500 mb-1">New Damage Found (Return)</p>
                            <p className="text-[11px] font-black text-rose-900">{showLogDetails.returnDamageDescription || 'Damage reported without description.'}</p>
                          </div>
                        )}
                        {showLogDetails.returnRemarks && (
                          <div className="pt-2">
                            <p className="text-[9px] font-black uppercase text-slate-400 mb-1">Remarks</p>
                            <p className="text-[11px] font-medium text-slate-600 italic">"{showLogDetails.returnRemarks}"</p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="bg-amber-50 p-8 rounded-2xl border-2 border-dashed border-amber-200 flex flex-col items-center justify-center text-center">
                        <Clock className="w-8 h-8 text-amber-500 mb-2 animate-pulse" />
                        <p className="text-xs font-black text-amber-700 uppercase tracking-widest">Awaiting Return</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[9px] font-black uppercase text-slate-400">Checkout Signature</p>
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center min-h-[100px]">
                      {showLogDetails.checkoutSignature?.startsWith('data:image') ? (
                        <img src={showLogDetails.checkoutSignature} alt="Checkout Signature" className="max-h-[80px] object-contain" />
                      ) : (
                        <p className="font-signature text-2xl text-slate-900">{showLogDetails.checkoutSignature}</p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[9px] font-black uppercase text-slate-400">Return Signature</p>
                    <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-center min-h-[100px]">
                      {showLogDetails.returnSignature?.startsWith('data:image') ? (
                        <img src={showLogDetails.returnSignature} alt="Return Signature" className="max-h-[80px] object-contain" />
                      ) : (
                        <p className="font-signature text-2xl text-slate-900">{showLogDetails.returnSignature || '-'}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Worker Modal */}
      <AnimatePresence>
        {showWorkerModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-sm rounded-[48px] shadow-2xl overflow-hidden"
            >
              <div className="bg-slate-900 p-8 text-white">
                <h3 className="text-2xl font-black">{editingWorker ? 'Edit Worker' : 'Add New Worker'}</h3>
                <p className="opacity-80 font-medium text-sm">Register staff for machine usage logging.</p>
              </div>

              <form onSubmit={handleSaveWorker} className="p-8 space-y-5">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Worker Name</label>
                  <input name="name" required className="input-field bg-slate-50 border-none" placeholder="e.g. Abdullah" defaultValue={editingWorker?.name} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">কর্মীর নাম (Bangla)</label>
                  <input name="nameBn" className="input-field bg-slate-50 border-none" placeholder="অপশনাল" defaultValue={editingWorker?.nameBn} />
                </div>

                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={() => setShowWorkerModal(false)} className="flex-1 font-black uppercase py-4 text-slate-400 tracking-widest text-xs">Cancel</button>
                  <button type="submit" disabled={isSaving} className="flex-1 bg-slate-900 text-white rounded-3xl font-black uppercase tracking-widest py-4 text-xs shadow-lg active:scale-95 transition-all">
                    {isSaving ? 'Saving...' : editingWorker ? 'Update' : 'Add Worker'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Machine Modal */}
      <AnimatePresence>
        {showMachineModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-lg rounded-[48px] shadow-2xl overflow-hidden"
            >
              <div className="bg-blue-600 p-8 text-white">
                <h3 className="text-2xl font-black">{editingMachine ? 'Edit Machine' : 'Add New Machine'}</h3>
                <p className="opacity-80 font-medium text-sm">Register equipment for the daily logbook system.</p>
              </div>

              <form onSubmit={handleSaveMachine} className="p-8 space-y-5">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Machine Name (English)</label>
                  <input name="name" required className="input-field bg-slate-50 border-none" defaultValue={editingMachine?.name} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">মোশিন এর নাম (Bangla)</label>
                  <input name="nameBn" required className="input-field bg-slate-50 border-none" defaultValue={editingMachine?.nameBn} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Serial Number</label>
                    <input name="serialNumber" required className="input-field bg-slate-50 border-none" defaultValue={editingMachine?.serialNumber} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">Category</label>
                    <input name="category" required className="input-field bg-slate-50 border-none" placeholder="e.g. Cleaning" defaultValue={editingMachine?.category || 'Cleaning'} />
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={() => setShowMachineModal(false)} className="flex-1 font-black uppercase py-4 text-slate-400 tracking-widest text-xs">Cancel</button>
                  <button type="submit" disabled={isSaving} className="flex-1 bg-blue-600 text-white rounded-3xl font-black uppercase tracking-widest py-4 text-xs shadow-lg shadow-blue-600/20 active:scale-95 transition-all">
                    {isSaving ? 'Saving...' : editingMachine ? 'Update' : 'Add Machine'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
