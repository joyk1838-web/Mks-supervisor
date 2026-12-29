import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Settings, 
  History, 
  CheckCircle2,
  RefreshCcw,
  Zap,
  ArrowLeft,
  ChevronRight,
  AlertTriangle,
  Activity,
  Wrench,
  Calendar,
  User,
  Clock,
  ListFilter
} from 'lucide-react';
import { subscribeToCollection, addDocument, updateDocument, serverTimestamp, toDate, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified, triggerGlobalSyncRefresh } from '../services/db';
import { 
  Machine, 
  MachineCondition, 
  MachineCheck, 
  MachineMaintenance, 
  MaintenanceType, 
  TaskFrequency, 
  TaskStatus 
} from '../types';
import { auth } from '../lib/firebase';
import { format, addDays, addMonths, addWeeks, isAfter } from 'date-fns';

const getConditionColor = (condition: MachineCondition) => {
  switch (condition) {
    case MachineCondition.GOOD:
      return 'bg-emerald-500';
    case MachineCondition.NEED_ATTENTION:
      return 'bg-amber-500';
    case MachineCondition.UNSAFE:
      return 'bg-rose-500';
    default:
      return 'bg-slate-300';
  }
};

export default function MachineTrackerView() {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [maintenance, setMaintenance] = useState<MachineMaintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState<Machine | null>(null);
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [newMachine, setNewMachine] = useState({ name: '', type: '', serialNumber: '', isActive: true });
  
  // View State
  const [historyMachine, setHistoryMachine] = useState<Machine | null>(null);
  const [machineChecks, setMachineChecks] = useState<MachineCheck[]>([]);
  
  // Maintenance State
  const [maintenanceData, setMaintenanceData] = useState({
    type: MaintenanceType.PREVENTIVE,
    frequency: TaskFrequency.MONTHLY,
    nextDueDate: format(new Date(), 'yyyy-MM-dd'),
    assignedTechnician: '',
    notes: '',
    cost: 0
  });
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  
  // Machine Check State (Recording)
  const [selectedMachine, setSelectedMachine] = useState<Machine | null>(null);
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkData, setCheckData] = useState({
    condition: MachineCondition.GOOD,
    issues: '',
    repairNeeded: false
  });

  useEffect(() => {
    const unsubMachines = subscribeToCollection('machines', (data) => {
      setMachines(data as Machine[]);
      setLoading(false);
    });
    
    const unsubMaintenance = subscribeToCollection('machineMaintenance', (data) => {
      setMaintenance(data as MachineMaintenance[]);
    });

    return () => {
      unsubMachines();
      unsubMaintenance();
    };
  }, []);

  useEffect(() => {
    if (historyMachine) {
      const unsub = subscribeToCollection('machineChecks', (data) => {
        const filtered = (data as MachineCheck[])
          .filter(c => c.machineId === historyMachine.id)
          .sort((a, b) => toDate(b.checkedAt).getTime() - toDate(a.checkedAt).getTime());
        setMachineChecks(filtered);
      });
      return () => unsub();
    }
  }, [historyMachine]);

  const stats = useMemo(() => {
    if (!machineChecks.length) return null;

    const conditionValues: Record<MachineCondition, number> = {
      [MachineCondition.GOOD]: 2,
      [MachineCondition.NEED_ATTENTION]: 1,
      [MachineCondition.UNSAFE]: 0,
    };

    const totalCondition = machineChecks.reduce((sum, c) => sum + (conditionValues[c.condition] || 0), 0);
    const avgConditionScore = totalCondition / machineChecks.length;

    let avgLabel = 'Good';
    if (avgConditionScore < 0.5) avgLabel = 'Unsafe';
    else if (avgConditionScore < 1.5) avgLabel = 'Need Attention';

    const repairsCount = machineChecks.filter(c => c.repairNeeded).length;

    // Most common issues (simple frequency count of the string)
    const issueFreq: Record<string, number> = {};
    machineChecks.forEach(c => {
      if (c.issues && c.issues.trim()) {
        const key = c.issues.trim().toLowerCase();
        issueFreq[key] = (issueFreq[key] || 0) + 1;
      }
    });

    const commonIssues = Object.entries(issueFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([text]) => text);

    return {
      avgConditionScore,
      avgLabel,
      repairsCount,
      commonIssues
    };
  }, [machineChecks]);

  const handleAddMachine = async () => {
    if (!newMachine.name || !newMachine.type) return;
    try {
      await addDocumentVerified('machines', {
        ...newMachine,
        isActive: true,
        lastCondition: MachineCondition.GOOD,
        lastCheckedAt: new Date().toISOString(),
      }, {
        module: 'Machines',
        action: 'CREATE',
        user: auth.currentUser?.displayName || 'Supervisor',
        details: `Registered equipment: ${newMachine.name} (${newMachine.type})`
      });
      setShowAddModal(false);
      setNewMachine({ name: '', type: '', serialNumber: '', isActive: true });
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error("Failed to add machine:", err);
      alert("Failed to register machine asset.");
    }
  };

  const handleUpdateMachine = async () => {
    if (!editingMachine || !newMachine.name || !newMachine.type) return;
    try {
      await saveDocumentVerified('machines', editingMachine.id, {
        name: newMachine.name,
        type: newMachine.type,
        serialNumber: newMachine.serialNumber,
        isActive: newMachine.isActive
      }, {
        module: 'Machines',
        action: 'UPDATE',
        user: auth.currentUser?.displayName || 'Supervisor',
        details: `Updated asset: ${newMachine.name}`
      });
      setEditingMachine(null);
      setNewMachine({ name: '', type: '', serialNumber: '', isActive: true });
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error("Failed to update machine:", err);
      alert("Error updating machine.");
    }
  };

  const handleRecordCheck = async () => {
    if (!selectedMachine) return;
    setCheckLoading(true);
    try {
      const now = new Date().toISOString();
      const st = serverTimestamp();
      
      await addDocumentVerified('machineChecks', {
        machineId: selectedMachine.id,
        machineName: selectedMachine.name,
        condition: checkData.condition,
        issues: checkData.issues,
        repairNeeded: checkData.repairNeeded,
        checkedAt: st,
        supervisorId: auth.currentUser?.uid || 'Unknown',
        supervisorName: auth.currentUser?.displayName || 'Supervisor'
      }, {
        module: 'Machines',
        action: 'CHECK',
        user: auth.currentUser?.displayName || 'Supervisor',
        details: `Condition check on ${selectedMachine.name}: ${checkData.condition}`
      });

      await saveDocumentVerified('machines', selectedMachine.id, {
        lastCondition: checkData.condition,
        lastCheckedAt: now
      }, {
        module: 'Machines',
        action: 'UPDATE_STATUS',
        user: auth.currentUser?.displayName || 'Supervisor',
        details: `Updated condition to ${checkData.condition}`
      });

      setSelectedMachine(null);
      setCheckData({ condition: MachineCondition.GOOD, issues: '', repairNeeded: false });
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error("Failed to record check:", err);
      alert("Error saving check log.");
    } finally {
      setCheckLoading(false);
    }
  };

  const handleScheduleMaintenance = async () => {
    if (!showMaintenanceModal) return;
    setMaintenanceLoading(true);
    try {
      await addDocumentVerified('machineMaintenance', {
        machineId: showMaintenanceModal.id,
        machineName: showMaintenanceModal.name,
        type: maintenanceData.type,
        frequency: maintenanceData.frequency,
        nextDueDate: new Date(maintenanceData.nextDueDate).toISOString(),
        assignedTechnician: maintenanceData.assignedTechnician,
        status: TaskStatus.PENDING,
        cost: Number(maintenanceData.cost) || 0,
        createdAt: serverTimestamp(),
        notes: maintenanceData.notes
      }, {
        module: 'Machines',
        action: 'SCHEDULE_MAINTENANCE',
        user: auth.currentUser?.displayName || 'Supervisor',
        details: `Scheduled ${maintenanceData.type} for ${showMaintenanceModal.name}`
      });
      setShowMaintenanceModal(null);
      setMaintenanceData({
        type: MaintenanceType.PREVENTIVE,
        frequency: TaskFrequency.MONTHLY,
        nextDueDate: format(new Date(), 'yyyy-MM-dd'),
        assignedTechnician: '',
        notes: '',
        cost: 0
      });
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error("Failed to schedule maintenance:", err);
      alert("Error scheduling maintenance.");
    } finally {
      setMaintenanceLoading(false);
    }
  };

  const handleCompleteMaintenance = async (task: MachineMaintenance) => {
    if (!window.confirm('Mark this maintenance task as completed?')) return;
    try {
      await updateDocument('machineMaintenance', task.id, {
        status: TaskStatus.COMPLETED,
        lastPerformedAt: serverTimestamp()
      });
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error("Failed to complete maintenance:", err);
    }
  };

  const upcomingMaintenance = useMemo(() => {
    return maintenance
      .filter(m => m.status !== TaskStatus.COMPLETED)
      .sort((a, b) => toDate(a.nextDueDate).getTime() - toDate(b.nextDueDate).getTime());
  }, [maintenance]);

  if (historyMachine) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setHistoryMachine(null)}
            className="p-2 hover:bg-slate-100 rounded-xl text-slate-400 transition-colors"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h2 className="text-2xl font-bold text-brand-900">{historyMachine.name}</h2>
            <p className="text-slate-500 text-sm font-medium">History & Status Reports</p>
          </div>
        </div>

        {/* Stats Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="p-2 bg-brand-50 text-brand-900 rounded-xl">
                <Activity className="w-5 h-5" />
              </div>
              <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-full ${
                stats?.avgLabel === 'Good' ? 'bg-emerald-50 text-emerald-600' : 
                stats?.avgLabel === 'Need Attention' ? 'bg-amber-50 text-amber-600' : 'bg-rose-50 text-rose-600'
              }`}>
                {stats?.avgLabel || 'No Data'}
              </span>
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {stats ? stats.avgConditionScore.toFixed(1) : '0.0'}
              </p>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Avg Condition Score</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl w-fit">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{stats?.repairsCount || 0}</p>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Repairs Needed (Total)</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl w-fit">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="min-h-[32px]">
                {stats?.commonIssues.length ? stats.commonIssues.map((issue, idx) => (
                  <p key={idx} className="text-xs font-bold text-slate-700 truncate capitalize">{issue}</p>
                )) : <p className="text-slate-400 text-xs italic">None reported</p>}
              </div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">Common Issues</p>
            </div>
          </div>
        </div>

        {/* History List */}
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-slate-800">Recent Checks</h3>
          <div className="bg-white rounded-3xl border border-slate-100 overflow-hidden">
            <div className="divide-y divide-slate-50">
              {machineChecks.map((check) => (
                <div key={check.id} className="p-5 flex items-start justify-between gap-4">
                  <div className="flex gap-4">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      check.condition === MachineCondition.GOOD ? 'bg-emerald-50 text-emerald-500' :
                      check.condition === MachineCondition.NEED_ATTENTION ? 'bg-amber-50 text-amber-500' : 'bg-rose-50 text-rose-500'
                    }`}>
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-700 capitalize">{check.condition.replace('_', ' ')} Condition</p>
                      <p className="text-sm text-slate-500 mt-0.5">{check.issues || 'No issues noted'}</p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                          {format(toDate(check.checkedAt), 'dd MMM yyyy, hh:mm a')}
                        </span>
                        {check.repairNeeded && (
                          <span className="text-[10px] font-black text-rose-600 uppercase tracking-widest bg-rose-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Wrench className="w-3 h-3" />
                            REPAIR
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Supervisor</p>
                    <p className="text-xs font-bold text-slate-600">{check.supervisorName}</p>
                  </div>
                </div>
              ))}
              
              {/* Maintenance Records Integrated */}
              {maintenance.filter(m => m.machineId === historyMachine.id && m.status === TaskStatus.COMPLETED).map((m) => (
                <div key={m.id} className="p-5 flex items-start justify-between gap-4 bg-slate-50/30">
                  <div className="flex gap-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-brand-50 text-brand-900 border border-brand-100">
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-700 capitalize">{m.type.replace('_', ' ')} Completed</p>
                      <p className="text-sm text-slate-500 mt-0.5">{m.notes || 'Routine maintenance performed.'}</p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="text-[10px] font-black text-brand-900 uppercase tracking-widest">
                          RM {m.cost || 0}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                          {format(toDate(m.lastPerformedAt || m.createdAt), 'dd MMM yyyy')}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-bold text-slate-300 uppercase tracking-tighter">Technician</p>
                    <p className="text-xs font-bold text-slate-600">{m.assignedTechnician || 'Staff'}</p>
                  </div>
                </div>
              ))}

              {machineChecks.length === 0 && maintenance.filter(m => m.machineId === historyMachine.id && m.status === TaskStatus.COMPLETED).length === 0 && (
                <div className="p-12 text-center text-slate-400">
                  No maintenance or check history available.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-bold text-brand-900">Machine Tracker</h2>
          <p className="text-slate-500">Inventory and weekly status reports.</p>
        </div>
        <button 
          onClick={() => setShowAddModal(true)}
          className="btn-primary flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          Add Machine
        </button>
      </div>

      {/* Upcoming Maintenance Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-brand-900" />
          <h3 className="text-xl font-bold text-slate-800">Upcoming Maintenance</h3>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {upcomingMaintenance.length > 0 ? (
            upcomingMaintenance.slice(0, 3).map((m) => (
              <div key={m.id} className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm flex flex-col gap-3">
                <div className="flex justify-between items-start">
                  <div className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-widest ${
                    m.type === MaintenanceType.REPAIR ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-900'
                  }`}>
                    {m.type.replace('_', ' ')}
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Due Date</p>
                    <p className="text-xs font-bold text-slate-700">{format(toDate(m.nextDueDate), 'dd MMM yyyy')}</p>
                  </div>
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">{m.machineName}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <User className="w-3 h-3 text-slate-400" />
                    <span className="text-xs text-slate-500">{m.assignedTechnician || 'Unassigned'}</span>
                  </div>
                </div>
                <button 
                  onClick={() => handleCompleteMaintenance(m)}
                  className="mt-2 w-full py-2 bg-brand-900 text-white rounded-xl text-[10px] font-bold uppercase tracking-widest hover:bg-slate-800 transition-all"
                >
                  Mark Completed
                </button>
              </div>
            ))
          ) : (
            <div className="col-span-full py-8 bg-slate-50 rounded-3xl border border-dashed border-slate-200 text-center">
              <p className="text-slate-400 text-sm">No maintenance scheduled.</p>
            </div>
          )}
          {upcomingMaintenance.length > 3 && (
            <div className="col-span-full text-center">
              <p className="text-xs text-slate-400 font-medium">+{upcomingMaintenance.length - 3} more scheduled tasks</p>
            </div>
          )}
        </div>
      </section>

      {loading ? (
        <div className="flex justify-center p-12">
          <RefreshCcw className="w-8 h-8 text-brand-900 animate-spin" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {machines.map((machine) => (
            <motion.div
              layout
              key={machine.id}
              className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-all group"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="w-12 h-12 bg-slate-50 text-brand-900 rounded-2xl flex items-center justify-center group-hover:bg-brand-900 group-hover:text-white transition-colors">
                  <Zap className="w-6 h-6" />
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => {
                      setEditingMachine(machine);
                      setNewMachine({ 
                        name: machine.name, 
                        type: machine.type, 
                        serialNumber: machine.serialNumber || '',
                        isActive: machine.isActive !== false
                      });
                    }}
                    className="p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 hover:text-brand-900 transition-all shadow-sm"
                    title="Edit machine details"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                  {machine.isActive === false && (
                    <div className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider h-fit bg-slate-100 text-slate-400">
                      Disabled
                    </div>
                  )}
                  <div className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider h-fit ${
                    machine.lastCondition === MachineCondition.GOOD ? 'bg-emerald-50 text-emerald-600' :
                    machine.lastCondition === MachineCondition.NEED_ATTENTION ? 'bg-amber-50 text-amber-600' :
                    'bg-rose-50 text-rose-600'
                  }`}>
                    {machine.lastCondition.replace('_', ' ')}
                  </div>
                </div>
              </div>

              {maintenance.some(m => m.machineId === machine.id && m.status !== TaskStatus.COMPLETED && isAfter(new Date(), toDate(m.nextDueDate))) && (
                <div className="mb-4 p-3 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
                  <p className="text-[10px] font-black text-rose-600 uppercase">Attention: Maintenance Overdue!</p>
                </div>
              )}

              <div className="space-y-1 mb-6">
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${getConditionColor(machine.lastCondition)} shadow-sm`} />
                  <h4 className="font-bold text-slate-800 text-lg leading-tight">{machine.name}</h4>
                </div>
                <div className="flex flex-col gap-0.5 ml-4.5">
                  <p className="text-xs text-slate-400 font-medium uppercase tracking-widest">{machine.type}</p>
                  {machine.serialNumber && (
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">S/N: {machine.serialNumber}</p>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <button 
                  onClick={() => setHistoryMachine(machine)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-slate-50 text-slate-600 rounded-xl text-[10px] font-bold hover:bg-slate-100 transition-colors"
                >
                  <History className="w-3.5 h-3.5" />
                  History
                </button>
                <button 
                  onClick={() => setShowMaintenanceModal(machine)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-amber-50 text-amber-600 rounded-xl text-[10px] font-bold hover:bg-amber-100 transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Schedule
                </button>
                <button 
                  onClick={() => {
                    setSelectedMachine(machine);
                    setCheckData({ ...checkData, condition: machine.lastCondition });
                  }}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 bg-brand-900 text-white rounded-xl text-[10px] font-bold hover:bg-slate-800 transition-colors shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Check
                </button>
              </div>
            </motion.div>
          ))}
          {machines.length === 0 && (
            <div className="col-span-full py-20 bg-white rounded-3xl border border-dashed border-slate-200 text-center">
              <p className="text-slate-400 font-medium">No machines in inventory.</p>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white w-full max-w-md rounded-3xl p-8 shadow-2xl space-y-6"
            >
              <h3 className="text-2xl font-bold text-brand-900 text-center">Add New Machine</h3>
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-700">Active Status</p>
                    <p className="text-[10px] text-slate-400 font-medium">Toggle machine availability for inspections</p>
                  </div>
                  <button 
                    onClick={() => setNewMachine({ ...newMachine, isActive: !newMachine.isActive })}
                    className={`w-12 h-6 rounded-full relative transition-colors ${newMachine.isActive ? 'bg-brand-900' : 'bg-slate-300'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${newMachine.isActive ? 'right-1' : 'left-1'}`} />
                  </button>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Machine Name</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. Scrubber Dryers T16"
                    value={newMachine.name}
                    onChange={(e) => setNewMachine({...newMachine, name: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Type</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. Ride-on Scrubber"
                    value={newMachine.type}
                    onChange={(e) => setNewMachine({...newMachine, type: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Serial Number (Optional)</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. SN-123456"
                    value={newMachine.serialNumber}
                    onChange={(e) => setNewMachine({...newMachine, serialNumber: e.target.value})}
                  />
                </div>
              </div>
              <div className="flex gap-4">
                <button 
                  onClick={() => {
                    setShowAddModal(false);
                    setNewMachine({ name: '', type: '', serialNumber: '', isActive: true });
                  }}
                  className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleAddMachine}
                  className="flex-1 py-4 bg-brand-900 text-white rounded-2xl font-bold"
                >
                  Add
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {showMaintenanceModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white w-full max-w-lg rounded-[40px] p-8 shadow-2xl space-y-6 my-auto"
            >
              <div className="text-center space-y-2">
                <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl flex items-center justify-center mx-auto mb-4">
                  <Calendar className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-brand-900">Schedule Maintenance</h3>
                <p className="text-slate-500 font-medium">Record recurring service for {showMaintenanceModal.name}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Type</label>
                  <select 
                    className="input-field"
                    value={maintenanceData.type}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, type: e.target.value as MaintenanceType })}
                  >
                    {Object.values(MaintenanceType).map(t => (
                      <option key={t} value={t}>{t.replace('_', ' ').toUpperCase()}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Frequency</label>
                  <select 
                    className="input-field"
                    value={maintenanceData.frequency}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, frequency: e.target.value as TaskFrequency })}
                  >
                    {Object.values(TaskFrequency).map(f => (
                      <option key={f} value={f}>{f.toUpperCase()}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Next Due Date</label>
                  <input 
                    type="date"
                    className="input-field"
                    value={maintenanceData.nextDueDate}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, nextDueDate: e.target.value })}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Maintenance Cost</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">RM</span>
                    <input 
                      type="number"
                      className="input-field pl-12"
                      placeholder="0.00"
                      value={maintenanceData.cost}
                      onChange={(e) => setMaintenanceData({ ...maintenanceData, cost: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Notes / Instructions</label>
                <textarea 
                  className="input-field min-h-[80px] resize-none py-3"
                  placeholder="Additional maintenance notes..."
                  value={maintenanceData.notes}
                  onChange={(e) => setMaintenanceData({ ...maintenanceData, notes: e.target.value })}
                />
              </div>

              <div className="flex gap-4 pt-2">
                <button 
                  onClick={() => setShowMaintenanceModal(null)}
                  disabled={maintenanceLoading}
                  className="flex-1 py-4 text-slate-400 font-bold hover:text-slate-600 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleScheduleMaintenance}
                  disabled={maintenanceLoading}
                  className="flex-[2] py-4 bg-brand-900 text-white rounded-2xl font-bold shadow-lg shadow-brand-900/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {maintenanceLoading ? <RefreshCcw className="w-5 h-5 animate-spin" /> : 'Schedule Task'}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {editingMachine && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white w-full max-w-md rounded-3xl p-8 shadow-2xl space-y-6"
            >
              <div className="text-center space-y-2">
                <div className="w-16 h-16 bg-brand-50 text-brand-900 rounded-3xl flex items-center justify-center mx-auto mb-4">
                  <Settings className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-brand-900">Edit Machine</h3>
                <p className="text-slate-500 text-sm font-medium">Update equipment specifications</p>
              </div>

              <div className="space-y-4">
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-700">Active Status</p>
                    <p className="text-[10px] text-slate-400 font-medium">Toggle machine availability for inspections</p>
                  </div>
                  <button 
                    onClick={() => setNewMachine({ ...newMachine, isActive: !newMachine.isActive })}
                    className={`w-12 h-6 rounded-full relative transition-colors ${newMachine.isActive ? 'bg-brand-900' : 'bg-slate-300'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${newMachine.isActive ? 'right-1' : 'left-1'}`} />
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Machine Name</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. Scrubber Dryers T16"
                    value={newMachine.name}
                    onChange={(e) => setNewMachine({...newMachine, name: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Type</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. Ride-on Scrubber"
                    value={newMachine.type}
                    onChange={(e) => setNewMachine({...newMachine, type: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-400 uppercase">Serial Number</label>
                  <input 
                    className="input-field" 
                    placeholder="e.g. SN-123456"
                    value={newMachine.serialNumber}
                    onChange={(e) => setNewMachine({...newMachine, serialNumber: e.target.value})}
                  />
                </div>
              </div>
              <div className="flex gap-4">
                <button 
                  onClick={() => {
                    setEditingMachine(null);
                    setNewMachine({ name: '', type: '', serialNumber: '', isActive: true });
                  }}
                  className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleUpdateMachine}
                  className="flex-1 py-4 bg-brand-900 text-white rounded-2xl font-bold shadow-lg shadow-brand-900/20 active:scale-95 transition-all"
                >
                  Save Changes
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {selectedMachine && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="bg-white w-full max-w-md rounded-[40px] p-8 shadow-2xl space-y-8 my-auto"
            >
              <div className="text-center space-y-2">
                <div className="w-16 h-16 bg-brand-50 text-brand-900 rounded-3xl flex items-center justify-center mx-auto mb-4">
                  <Zap className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-bold text-brand-900">Record Machine Check</h3>
                <p className="text-slate-500 font-medium">{selectedMachine.name}</p>
              </div>

              <div className="space-y-6">
                {/* Condition Selector */}
                <div className="space-y-3">
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Overall Condition</label>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.values(MachineCondition).map((cond) => (
                      <button
                        key={cond}
                        onClick={() => setCheckData({ ...checkData, condition: cond })}
                        className={`py-3 px-4 rounded-2xl text-xs font-bold transition-all border ${
                          checkData.condition === cond 
                          ? 'bg-brand-900 border-brand-900 text-white shadow-md' 
                          : 'bg-slate-50 border-slate-100 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        {cond.replace('_', ' ').toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Issues Description */}
                <div className="space-y-3">
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-widest">Issues Found</label>
                  <textarea 
                    placeholder="Describe any mechanical or electrical issues..."
                    className="input-field min-h-[100px] resize-none py-4"
                    value={checkData.issues}
                    onChange={(e) => setCheckData({ ...checkData, issues: e.target.value })}
                  />
                </div>

                {/* Repair Needed Toggle */}
                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-xl ${checkData.repairNeeded ? 'bg-rose-100 text-rose-600' : 'bg-white text-slate-400'}`}>
                      <Settings className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-700">Repair Needed</p>
                      <p className="text-[10px] text-slate-400 uppercase font-bold tracking-tighter">Schedule technical service</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setCheckData({ ...checkData, repairNeeded: !checkData.repairNeeded })}
                    className={`w-12 h-6 rounded-full p-1 transition-colors relative ${checkData.repairNeeded ? 'bg-rose-500' : 'bg-slate-200'}`}
                  >
                    <motion.div 
                      animate={{ x: checkData.repairNeeded ? 24 : 0 }}
                      className="w-4 h-4 bg-white rounded-full shadow-sm"
                    />
                  </button>
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button 
                  onClick={() => setSelectedMachine(null)}
                  disabled={checkLoading}
                  className="flex-1 py-4 text-slate-400 font-bold hover:text-slate-600 transition-colors disabled:opacity-50"
                >
                  Discard
                </button>
                <button 
                  onClick={handleRecordCheck}
                  disabled={checkLoading}
                  className="flex-[2] py-4 bg-brand-900 text-white rounded-2xl font-bold shadow-lg shadow-brand-900/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {checkLoading ? <RefreshCcw className="w-5 h-5 animate-spin" /> : 'Log Check Report'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
