import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  LogOut, 
  Shield, 
  Database, 
  Bell, 
  User, 
  Check, 
  RefreshCcw, 
  MapPin, 
  Plus, 
  Trash2, 
  Save,
  Building2,
  Users,
  Wrench,
  FileText,
  AlertCircle,
  Eye,
  EyeOff,
  Briefcase,
  ChevronRight,
  Search,
  MoreVertical,
  X,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Activity,
  ShieldCheck
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { signOut, updateProfile } from 'firebase/auth';
import { INITIAL_TASKS } from '../constants/seedData';
import { addDocument, getCollection, updateDocument, deleteDocument, serverTimestamp, subscribeToCollection, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { TaskStatus, SystemConfig, Staff, Machine, Task, TaskFrequency, UserAccessProfile, UserRole } from '../types';
import { BRAND } from '../constants/brand';
import { subscribeToConfig, updateSystemConfig } from '../services/configService';
import { subscribeToUserAccessProfiles, saveUserAccessProfile, ROLE_DEFINITIONS } from '../services/rbacService';
import { motion, AnimatePresence } from 'motion/react';
import TaskMasterSettings from './TaskMasterSettings';
import SignaturePad from './SignaturePad';
import AuditTrailView from './AuditTrailView';

type SettingsTab = 'site' | 'tasks' | 'staff' | 'machines' | 'workflow' | 'reports' | 'access' | 'system' | 'audit';

export default function SettingsView({
  previewRole,
  onChangePreviewRole
}: {
  previewRole?: UserRole | null;
  onChangePreviewRole?: (role: UserRole | null) => void;
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('site');
  const [seeding, setSeeding] = useState(false);
  const [seedSuccess, setSeedSuccess] = useState(false);
  const [accessProfiles, setAccessProfiles] = useState<UserAccessProfile[]>([]);
  const [roleEmail, setRoleEmail] = useState('');
  const [roleDisplayName, setRoleDisplayName] = useState('');
  const [roleSelection, setRoleSelection] = useState<UserRole>('CLIENT');
  const [roleDept, setRoleDept] = useState('');
  const [roleFeedback, setRoleFeedback] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState(false);
  
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  
  const [editBranding, setEditBranding] = useState({
    supervisorName: '',
    supervisorDesignation: '',
    companyName: '',
    siteName: '',
    logo: '',
    reportHeader: '',
    targetPax: 12
  });

  const [signatureForm, setSignatureForm] = useState({
    enabled: false,
    image: '',
    name: '',
    designation: ''
  });

  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    employeeId: '',
    standardArea: '',
    isFemale: false,
    isBuffer: false,
    isHelper: false,
    isActive: true
  });

  const [machines, setMachines] = useState<Machine[]>([]);
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [machineForm, setMachineForm] = useState({
    name: '',
    type: '',
    serialNumber: '',
    isActive: true
  });

  const [tasks, setTasks] = useState<Task[]>([]);
  const [newArea, setNewArea] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [newComplaint, setNewComplaint] = useState('');

  useEffect(() => {
    const unsubConfig = subscribeToConfig((data) => {
      setConfig(data);
      setEditBranding({
        supervisorName: data.supervisorName,
        supervisorDesignation: data.supervisorDesignation || 'Supervisor',
        companyName: data.companyName,
        siteName: data.siteName || 'MKS SITE OPERATIONS',
        logo: data.logo,
        reportHeader: data.reportHeader || 'DAILY OPERATIONAL REPORT',
        targetPax: data.targetPax
      });
      if (data.signature) {
        setSignatureForm({
          enabled: data.signature.enabled || false,
          image: data.signature.image || '',
          name: data.signature.name || data.supervisorName,
          designation: data.signature.designation || data.supervisorDesignation || 'Site Supervisor'
        });
      } else {
        setSignatureForm({
          enabled: false,
          image: '',
          name: data.supervisorName,
          designation: data.supervisorDesignation || 'Site Supervisor'
        });
      }
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList(data as Staff[]);
    });

    const unsubMachines = subscribeToCollection('machines', (data) => {
      setMachines(data as Machine[]);
    });

    const unsubTasks = subscribeToCollection('tasks', (data) => {
      setTasks(data as Task[]);
    });

    return () => {
      unsubConfig();
      unsubStaff();
      unsubMachines();
      unsubTasks();
    };
  }, []);

  const handleSeed = async () => {
    const brandName = config?.companyName || BRAND.name;
    if (!window.confirm(`Initialize ${brandName} default master task database?`)) return;
    setSeeding(true);
    try {
      const existing = await getCollection('tasks');
      if (existing && existing.length > 0) {
        if (!window.confirm('Database already has tasks. Seed anyway (will create duplicates)?')) {
          setSeeding(false);
          return;
        }
      }

      for (const task of INITIAL_TASKS) {
        await addDocument('tasks', {
          ...task,
          status: TaskStatus.PENDING,
          lastCompletedAt: null,
          nextDueDate: new Date().toISOString(),
          createdAt: serverTimestamp()
        });
      }
      setSeedSuccess(true);
      setTimeout(() => setSeedSuccess(false), 3000);
    } catch (err) { 
      console.error(err); 
      alert("Failed to seed database.");
    } finally { 
      setSeeding(false); 
    }
  };

  const handleUpdateBranding = async () => {
    setIsUpdating(true);
    try {
      await updateSystemConfig(editBranding);
      if (auth.currentUser && editBranding.supervisorName !== auth.currentUser.displayName) {
        await updateProfile(auth.currentUser, { displayName: editBranding.supervisorName });
      }
      alert("Operational branding updated!");
    } catch (err) { console.error(err); } finally { setIsUpdating(false); }
  };

  // Staff Handlers
  const openStaffModal = (staff?: Staff) => {
    if (staff) {
      setEditingStaff(staff);
      setStaffForm({
        name: staff.name,
        employeeId: staff.employeeId || '',
        standardArea: staff.standardArea || '',
        isFemale: staff.isFemale || false,
        isBuffer: staff.isBuffer || false,
        isHelper: staff.isHelper || false,
        isActive: staff.isActive
      });
    } else {
      setEditingStaff(null);
      setStaffForm({ name: '', employeeId: '', standardArea: '', isFemale: false, isBuffer: false, isHelper: false, isActive: true });
    }
    setShowStaffModal(true);
  };

  const saveStaff = async () => {
    if (!staffForm.name) return;
    try {
      if (editingStaff) {
        await updateDocument('staff', editingStaff.id, staffForm);
      } else {
        await addDocument('staff', { ...staffForm, createdAt: serverTimestamp() });
      }
      setShowStaffModal(false);
    } catch (err) { 
      console.error(err);
      alert("Failed to save staff information. Please check your permissions.");
    }
  };

  const deleteStaffMember = async (id: string) => {
    if (!window.confirm("Permanent delete this worker?")) return;
    try {
      await deleteDocument('staff', id);
    } catch (err) {
      console.error(err);
      alert("Failed to delete worker. You might not have sufficient permissions.");
    }
  };

  // Machine Handlers
  const openMachineModal = (m?: Machine) => {
    if (m) {
      setEditingMachine(m);
      setMachineForm({
        name: m.name,
        type: m.type,
        serialNumber: m.serialNumber || '',
        isActive: m.isActive !== false
      });
    } else {
      setEditingMachine(null);
      setMachineForm({ name: '', type: '', serialNumber: '', isActive: true });
    }
    setShowMachineModal(true);
  };

  const saveMachine = async () => {
    if (!machineForm.name) return;
    try {
      if (editingMachine) {
        await updateDocument('machines', editingMachine.id, machineForm);
      } else {
        await addDocument('machines', {
          ...machineForm,
          lastCondition: 'good',
          createdAt: serverTimestamp()
        });
      }
      setShowMachineModal(false);
    } catch (err) { 
      console.error(err);
      alert("Failed to save machine information.");
    }
  };

  const deleteMachineItem = async (id: string) => {
    if (!window.confirm("Delete machine permanently?")) return;
    try {
      await deleteDocument('machines', id);
    } catch (err) {
      console.error(err);
      alert("Failed to delete machine asset.");
    }
  };

  // Workflow Handlers
  const addArea = async () => {
    if (!newArea || !config) return;
    if (config.areas.includes(newArea)) return;
    await updateSystemConfig({ areas: [...config.areas, newArea] });
    setNewArea('');
  };

  const removeArea = async (area: string) => {
    if (!config || !window.confirm(`Delete region: ${area}?`)) return;
    await updateSystemConfig({ areas: config.areas.filter(a => a !== area) });
  };

  const addDepartment = async () => {
    if (!newDepartment || !config) return;
    if (config.departments?.includes(newDepartment)) return;
    const departments = config.departments || [];
    await updateSystemConfig({ departments: [...departments, newDepartment] });
    setNewDepartment('');
  };

  const removeDepartment = async (dept: string) => {
    if (!config || !window.confirm(`Delete department: ${dept}?`)) return;
    await updateSystemConfig({ departments: config.departments.filter(d => d !== dept) });
  };

  const addComplaint = async () => {
    if (!newComplaint || !config) return;
    await updateSystemConfig({ complaintList: [...config.complaintList, newComplaint] });
    setNewComplaint('');
  };

  const removeComplaint = async (c: string) => {
    if (!config || !window.confirm(`Delete item: ${c}?`)) return;
    await updateSystemConfig({ complaintList: config.complaintList.filter(x => x !== c) });
  };

  const toggleReportSetting = async (key: keyof SystemConfig['reportSettings']) => {
    if (!config) return;
    const nextSettings = { ...config.reportSettings, [key]: !config.reportSettings[key] };
    await updateSystemConfig({ reportSettings: nextSettings });
  };

  const handleSignatureDraw = (signatureDataUrl: string) => {
    setSignatureForm(prev => ({ ...prev, image: signatureDataUrl }));
  };

  const saveSignatureSettings = async () => {
    setIsUpdating(true);
    try {
      await updateSystemConfig({ signature: signatureForm });
      alert("Signature settings updated!");
    } catch (err) {
      console.error(err);
      alert("Failed to update signature settings.");
    } finally {
      setIsUpdating(false);
    }
  };

  useEffect(() => {
    const unsubRoles = subscribeToUserAccessProfiles(setAccessProfiles);
    return () => unsubRoles();
  }, []);

  const handleSaveUserRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleEmail.trim()) return;
    setSavingRole(true);
    setRoleFeedback(null);
    try {
      await saveUserAccessProfile(
        {
          email: roleEmail.trim(),
          displayName: roleDisplayName.trim() || roleEmail.trim(),
          role: roleSelection,
          department: roleDept.trim(),
          isActive: true
        },
        auth.currentUser?.displayName || BRAND.supervisorName
      );
      setRoleFeedback(`Assigned ${ROLE_DEFINITIONS[roleSelection].label} to ${roleEmail.trim().toLowerCase()}.`);
      setRoleEmail('');
      setRoleDisplayName('');
      setRoleDept('');
    } catch (err: any) {
      setRoleFeedback(err?.message || 'Failed to save user role.');
    } finally {
      setSavingRole(false);
    }
  };

  const tabs: { id: SettingsTab; label: string; icon: any }[] = [
    { id: 'site', label: 'Organization', icon: Building2 },
    { id: 'tasks', label: 'Task Master', icon: Layers },
    { id: 'staff', label: 'Personnel', icon: Users },
    { id: 'machines', label: 'Equipment', icon: Wrench },
    { id: 'workflow', label: 'Operations & Areas', icon: MapPin },
    { id: 'reports', label: 'Reporting', icon: FileText },
    { id: 'access', label: 'Roles & Access', icon: ShieldCheck },
    { id: 'system', label: 'System', icon: Shield },
    { id: 'audit', label: 'Audit Trail', icon: Activity },
  ];

  return (
    <div className="space-y-8 pb-32">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <section>
          <h2 className="text-3xl font-bold text-brand-900">Control Panel</h2>
          <p className="text-slate-500 font-medium tracking-tight">Full administrative override for onsite operations.</p>
        </section>
        
        <div className="flex bg-white p-1 rounded-2xl shadow-subtle border border-slate-100 overflow-x-auto no-scrollbar">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-brand-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={{ duration: 0.2 }}
        >
          {activeTab === 'tasks' && (
            <TaskMasterSettings />
          )}

          {activeTab === 'site' && (
            <div className="grid md:grid-cols-2 gap-8">
              <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 space-y-6">
                <div className="flex items-center gap-3 text-brand-900 mb-2">
                  <div className="p-2 bg-brand-50 rounded-xl"><Building2 className="w-5 h-5" /></div>
                  <h3 className="text-lg font-bold">Company Identity</h3>
                </div>
                
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Organization Name</label>
                    <input 
                      type="text" 
                      value={editBranding.companyName}
                      onChange={(e) => setEditBranding({...editBranding, companyName: e.target.value})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Active Jobsite Name</label>
                    <input 
                      type="text" 
                      value={editBranding.siteName}
                      onChange={(e) => setEditBranding({...editBranding, siteName: e.target.value})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Report Header Text</label>
                    <input 
                      type="text" 
                      value={editBranding.reportHeader}
                      onChange={(e) => setEditBranding({...editBranding, reportHeader: e.target.value})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  <div className="space-y-1.5 pt-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Logo URL (Preview)</label>
                    <div className="flex gap-3">
                      <div className="relative flex-1">
                        <ImageIcon className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" />
                        <input 
                          type="text" 
                          value={editBranding.logo}
                          onChange={(e) => setEditBranding({...editBranding, logo: e.target.value})}
                          className="w-full h-14 bg-slate-50 border-none rounded-2xl pl-12 pr-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                        />
                      </div>
                      <div className="w-14 h-14 bg-slate-50 rounded-2xl border flex items-center justify-center p-2 overflow-hidden">
                        <img src={editBranding.logo || BRAND.logo} alt="Logo" className="max-w-full max-h-full object-contain" onError={(e) => (e.currentTarget.src = BRAND.logo)} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 space-y-6">
                <div className="flex items-center gap-3 text-brand-900 mb-2">
                  <div className="p-2 bg-brand-50 rounded-xl"><User className="w-5 h-5" /></div>
                  <h3 className="text-lg font-bold">Supervisor Settings</h3>
                </div>
                
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Primary Manager Name</label>
                    <input 
                      type="text" 
                      value={editBranding.supervisorName}
                      onChange={(e) => setEditBranding({...editBranding, supervisorName: e.target.value})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Designation</label>
                    <input 
                      type="text" 
                      value={editBranding.supervisorDesignation}
                      onChange={(e) => setEditBranding({...editBranding, supervisorDesignation: e.target.value})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Target Manpower Pax</label>
                    <input 
                      type="number" 
                      value={editBranding.targetPax}
                      onChange={(e) => setEditBranding({...editBranding, targetPax: parseInt(e.target.value) || 0})}
                      className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                    />
                  </div>
                  
                  <div className="pt-4">
                    <button 
                      onClick={handleUpdateBranding}
                      disabled={isUpdating}
                      className="w-full py-5 bg-brand-900 text-white rounded-[24px] font-bold flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl disabled:opacity-50"
                    >
                      {isUpdating ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                      Apply Master Settings
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'staff' && (
            <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col min-h-[600px]">
              <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><Users className="w-5 h-5" /></div>
                  <div>
                    <h3 className="text-lg font-bold">Personnel Master List</h3>
                    <p className="text-xs text-slate-400 font-medium uppercase tracking-widest">{staffList.length} Active Profiles</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setActiveTab('workflow')}
                    className="flex items-center gap-2 px-4 py-3 bg-slate-50 text-slate-500 rounded-xl text-xs font-bold hover:bg-slate-100 transition-all border border-slate-100"
                  >
                    <MapPin className="w-4 h-4" />
                    Manage Areas
                  </button>
                  <div className="relative group">
                    <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input 
                      type="text" 
                      placeholder="Search staff..."
                      className="bg-slate-50 border-none rounded-xl pl-11 pr-4 py-3 text-sm font-bold placeholder:text-slate-300 focus:ring-2 focus:ring-brand-900/10 w-full md:w-48"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                    />
                  </div>
                  <button 
                    onClick={() => openStaffModal()}
                    className="p-3 bg-brand-900 text-white rounded-xl shadow-lg hover:ring-4 hover:ring-brand-900/10 transition-all"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {staffList.filter(s => s.name.toLowerCase().includes(staffSearch.toLowerCase())).map(staff => (
                  <div key={staff.id} className="p-5 rounded-3xl bg-slate-50 border border-transparent hover:border-brand-900/10 transition-all group flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-sm border-2 ${staff.isFemale ? 'bg-pink-50 text-pink-500 border-pink-100' : 'bg-brand-50 text-brand-900 border-brand-100'}`}>
                        {staff.name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-bold text-slate-800">{staff.name}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${staff.isBuffer ? 'bg-slate-200 text-slate-500' : 'bg-emerald-50 text-emerald-600'}`}>
                            {staff.isBuffer ? 'Buffer' : 'Onsite'}
                          </span>
                          {staff.isHelper && (
                             <span className="text-[9px] font-black bg-amber-100 text-amber-600 px-2 py-0.5 rounded-md uppercase">Helper</span>
                          )}
                          {staff.standardArea && (
                            <span className="text-[9px] font-black bg-brand-50 text-brand-900 px-2 py-0.5 rounded-md uppercase border border-brand-100">
                              {staff.standardArea}
                            </span>
                          )}
                          {!staff.isActive && (
                             <span className="text-[9px] font-black bg-rose-50 text-rose-500 px-2 py-0.5 rounded-md uppercase">Inactive</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button 
                        onClick={() => openStaffModal(staff)} 
                        className="p-2 text-slate-600 hover:text-brand-900 hover:bg-white rounded-lg transition-all shadow-sm sm:shadow-none"
                        title="Edit Staff"
                      >
                        <User className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => deleteStaffMember(staff.id)} 
                        className="p-2 text-slate-600 hover:text-rose-500 hover:bg-white rounded-lg transition-all shadow-sm sm:shadow-none"
                        title="Delete Staff"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'machines' && (
             <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col min-h-[600px]">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><Wrench className="w-5 h-5" /></div>
                    <h3 className="text-lg font-bold">Equipment & Tools</h3>
                  </div>
                  <button onClick={() => openMachineModal()} className="p-3 bg-brand-900 text-white rounded-xl shadow-lg transition-all"><Plus className="w-5 h-5" /></button>
                </div>
                
                <div className="grid md:grid-cols-3 gap-6">
                  {machines.map(m => (
                    <div key={m.id} className="p-6 rounded-[32px] bg-slate-50 border border-transparent hover:border-brand-900/10 transition-all group relative overflow-hidden">
                      <div className="relative z-10 space-y-4">
                        <div className="flex items-center justify-between">
                          <div className="p-3 bg-white rounded-2xl shadow-sm text-brand-900 group-hover:scale-110 transition-all"><Wrench className="w-5 h-5" /></div>
                          <span className={`text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${m.isActive !== false ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-200 text-slate-500'}`}>
                            {m.isActive !== false ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-800 text-lg">{m.name}</h4>
                          <p className="text-xs text-slate-400 font-medium uppercase tracking-widest">{m.type || 'General Asset'}</p>
                        </div>
                        <div className="flex gap-3 pt-2">
                           <button onClick={() => openMachineModal(m)} className="flex-1 py-2.5 bg-white border border-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:shadow-md transition-all">Edit Details</button>
                           <button onClick={() => deleteMachineItem(m.id)} className="w-10 h-10 flex items-center justify-center text-rose-500 hover:bg-rose-50 rounded-xl transition-all" title="Delete Machine"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </div>
                      <div className="absolute -bottom-4 -right-4 w-24 h-24 bg-brand-900/5 rounded-full blur-2xl group-hover:scale-150 transition-all duration-700" />
                    </div>
                  ))}
                </div>
             </div>
          )}

          {activeTab === 'workflow' && (
             <div className="grid lg:grid-cols-2 gap-8">
                <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col h-full space-y-6">
                   <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><MapPin className="w-5 h-5" /></div>
                         <h3 className="font-bold">Operation Areas</h3>
                      </div>
                      <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">{config?.areas?.length || 0} Total</span>
                   </div>
                   
                   <div className="flex gap-3">
                      <input 
                        type="text" 
                        placeholder="Define new area..."
                        className="flex-1 h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold focus:ring-4 focus:ring-brand-900/5"
                        value={newArea}
                        onChange={(e) => setNewArea(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addArea()}
                      />
                      <button onClick={addArea} className="w-14 h-14 bg-brand-900 text-white rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-95"><Plus className="w-6 h-6" /></button>
                   </div>

                   <div className="space-y-2 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                      {config?.areas?.map(area => (
                        <div key={area} className="flex items-center justify-between p-4 bg-slate-50 border border-transparent rounded-2xl hover:border-brand-900/10 transition-all group">
                           <span className="font-bold text-slate-700">{area}</span>
                            <button onClick={() => removeArea(area)} className="p-2 text-slate-600 hover:text-rose-500 transition-all" title="Delete Area">
                              <Trash2 className="w-4 h-4" />
                            </button>
                        </div>
                      ))}
                   </div>
                </div>

                <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col h-full space-y-6">
                   <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-amber-50 text-amber-600 rounded-xl"><Building2 className="w-5 h-5" /></div>
                         <h3 className="font-bold">Requestor Departments</h3>
                      </div>
                      <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">{config?.departments?.length || 0} Total</span>
                   </div>
                   
                   <div className="flex gap-3">
                      <input 
                        type="text" 
                        placeholder="Define new department..."
                        className="flex-1 h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold focus:ring-4 focus:ring-amber-500/5"
                        value={newDepartment}
                        onChange={(e) => setNewDepartment(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addDepartment()}
                      />
                      <button onClick={addDepartment} className="w-14 h-14 bg-amber-500 text-white rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-95"><Plus className="w-6 h-6" /></button>
                   </div>

                   <div className="space-y-2 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                      {config?.departments?.map(dept => (
                        <div key={dept} className="flex items-center justify-between p-4 bg-slate-50 border border-transparent rounded-2xl hover:border-amber-900/10 transition-all group">
                           <span className="font-bold text-slate-700">{dept}</span>
                            <button onClick={() => removeDepartment(dept)} className="p-2 text-slate-600 hover:text-rose-500 transition-all" title="Delete Department">
                              <Trash2 className="w-4 h-4" />
                            </button>
                        </div>
                      ))}
                   </div>
                </div>

                <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col h-full space-y-6">
                   <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                         <div className="p-2 bg-rose-50 text-rose-500 rounded-xl"><AlertCircle className="w-5 h-5" /></div>
                         <h3 className="font-bold">Complaint Defaults</h3>
                      </div>
                      <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">{config?.complaintList?.length || 0} Active</span>
                   </div>

                   <div className="flex gap-3">
                      <input 
                        type="text" 
                        placeholder="Add standard issue..."
                        className="flex-1 h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold focus:ring-4 focus:ring-rose-500/5"
                        value={newComplaint}
                        onChange={(e) => setNewComplaint(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addComplaint()}
                      />
                      <button onClick={addComplaint} className="w-14 h-14 bg-rose-500 text-white rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-95"><Plus className="w-6 h-6" /></button>
                   </div>

                   <div className="divide-y divide-slate-50">
                      {config?.complaintList?.map(c => (
                        <div key={c} className="flex items-center justify-between py-4 group">
                           <span className="font-bold text-slate-600 text-sm">{c}</span>
                            <button onClick={() => removeComplaint(c)} className="p-2 text-slate-600 hover:text-rose-500 rounded-lg hover:bg-rose-50 transition-all" title="Delete Complaint">
                              <X className="w-4 h-4" />
                            </button>
                        </div>
                      ))}
                   </div>
                </div>
             </div>
          )}

          {activeTab === 'reports' && (
             <div className="space-y-8">
               <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100">
                  <div className="flex items-center gap-3 mb-8">
                    <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><FileText className="w-5 h-5" /></div>
                    <h3 className="text-lg font-bold">Report Display Logic</h3>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    {[
                      { key: 'showStaffSummary', label: 'Detailed Personnel Summary', sub: 'Shows attendance breakdown by category' },
                      { key: 'showMachineStatus', label: 'Machine Integrity Report', sub: 'Displays equipment inspection status' },
                      { key: 'showAreaChecks', label: 'Area Inspection Logs', sub: 'Detailed breakdown of supervisor walk-throughs' },
                      { key: 'showComplaints', label: 'Complaint & Issue Tracking', sub: 'Highlights reported problems during shifts' },
                    ].map((item) => (
                      <div key={item.key} className="p-6 rounded-[32px] bg-slate-50 flex items-center justify-between group">
                          <div className="space-y-1">
                            <p className="font-bold text-slate-800">{item.label}</p>
                            <p className="text-xs text-slate-400 font-medium tracking-tight">{item.sub}</p>
                          </div>
                          <button 
                            onClick={() => toggleReportSetting(item.key as keyof SystemConfig['reportSettings'])}
                            className={`w-14 h-8 rounded-full relative transition-all duration-300 ${config?.reportSettings?.[item.key as keyof SystemConfig['reportSettings']] ? 'bg-brand-900' : 'bg-slate-200'}`}
                          >
                            <div className={`absolute top-1 w-6 h-6 rounded-full bg-white transition-all shadow-sm ${config?.reportSettings?.[item.key as keyof SystemConfig['reportSettings']] ? 'right-1' : 'left-1'}`} />
                          </button>
                      </div>
                    ))}
                  </div>
               </div>

               {/* E-Signature System */}
               <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 space-y-8">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-brand-50 text-brand-900 rounded-xl"><Shield className="w-5 h-5" /></div>
                      <div>
                        <h3 className="text-lg font-bold">E-Signature System</h3>
                        <p className="text-xs text-slate-400 font-medium uppercase tracking-widest">Apply verified signatures to all PDF reports</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => setSignatureForm(prev => ({ ...prev, enabled: !prev.enabled }))}
                      className={`w-14 h-8 rounded-full relative transition-all duration-300 ${signatureForm.enabled ? 'bg-brand-900' : 'bg-slate-200'}`}
                    >
                      <div className={`absolute top-1 w-6 h-6 rounded-full bg-white transition-all shadow-sm ${signatureForm.enabled ? 'right-1' : 'left-1'}`} />
                    </button>
                  </div>

                  <div className="grid md:grid-cols-2 gap-8">
                    <div className="space-y-6">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Signatory Name</label>
                        <input 
                          type="text" 
                          value={signatureForm.name}
                          onChange={(e) => setSignatureForm({...signatureForm, name: e.target.value})}
                          placeholder="e.g. MD JOY HOSSEN"
                          className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Signatory Designation</label>
                        <input 
                          type="text" 
                          value={signatureForm.designation}
                          onChange={(e) => setSignatureForm({...signatureForm, designation: e.target.value})}
                          placeholder="e.g. Site Supervisor"
                          className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold text-slate-700 focus:ring-2 focus:ring-brand-900/10"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Digital Signature (Draw on screen)</label>
                        <div className="bg-slate-50 border border-slate-200 rounded-3xl p-4">
                          <SignaturePad onSave={handleSignatureDraw} lang="en" />
                          {signatureForm.image && (
                            <div className="mt-3 pt-3 border-t border-slate-200 flex items-center justify-between">
                              <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4" /> Signature captured & ready
                              </span>
                              <button
                                type="button"
                                onClick={() => setSignatureForm(prev => ({ ...prev, image: '' }))}
                                className="text-xs text-rose-500 font-bold hover:underline"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-6">
                      <div className="p-8 rounded-[32px] bg-slate-50 border border-slate-200/50 space-y-4">
                        <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest">PDF Placement Preview</h4>
                        <div className="aspect-[4/3] bg-white rounded-2xl shadow-sm border border-slate-100 p-6 flex flex-col relative overflow-hidden">
                          <div className="mt-auto">
                            <p className="text-[10px] font-bold text-slate-900 mb-1">Checked By:</p>
                            {signatureForm.image ? (
                              <img src={signatureForm.image} alt="Preview" className="h-10 object-contain mb-2" />
                            ) : (
                              <div className="h-10 border-b border-slate-100 mb-2 border-dashed" />
                            )}
                            <p className="text-[11px] font-black text-slate-900 uppercase leading-tight">{signatureForm.name || 'MD JOY HOSSEN'}</p>
                            <p className="text-[10px] text-slate-500 font-medium">{signatureForm.designation || 'Site Supervisor'}</p>
                          </div>
                          
                          <div className="absolute bottom-6 right-6 text-right">
                             <p className="text-[10px] font-bold text-slate-900 mb-1">Verified By (PIC):</p>
                             <p className="text-[9px] text-slate-400 mt-4 underline decoration-slate-200 underline-offset-4">NAME: __________________</p>
                             <p className="text-[9px] text-slate-400 mt-2 underline decoration-slate-200 underline-offset-4">SIGN: __________________</p>
                          </div>
                        </div>
                      </div>

                      <button 
                        onClick={saveSignatureSettings}
                        disabled={isUpdating}
                        className="w-full py-5 bg-brand-900 text-white rounded-[24px] font-bold flex items-center justify-center gap-3 hover:bg-slate-800 transition-all shadow-xl disabled:opacity-50"
                      >
                        {isUpdating ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                        Save Signature Settings
                      </button>
                    </div>
                  </div>
               </div>
             </div>
          )}

          {activeTab === 'system' && (
            <div className="grid md:grid-cols-2 gap-8">
               <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col h-full space-y-6">
                  <div className="flex items-center gap-3 mb-2">
                     <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl"><Database className="w-5 h-5" /></div>
                     <h3 className="font-bold text-lg text-slate-800">Operational Backup</h3>
                  </div>
                  
                  <div className="space-y-4">
                     <div className="p-5 rounded-3xl bg-slate-50 space-y-3">
                        <p className="font-bold text-slate-700">Restore Master Data</p>
                        <p className="text-xs text-slate-400">Restores the default task database for site operations. Use when initialization is needed.</p>
                        <button 
                           onClick={handleSeed}
                           disabled={seeding}
                           className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50"
                        >
                           {seeding ? <RefreshCcw className="w-5 h-5 animate-spin" /> : seedSuccess ? <CheckCircle2 className="w-5 h-5" /> : <Database className="w-5 h-5" />}
                           {seedSuccess ? 'Success!' : seeding ? 'Syncing...' : 'Sync Master Data'}
                        </button>
                     </div>
                  </div>
               </div>

               <div className="bg-white p-8 rounded-[40px] shadow-subtle border border-slate-100 flex flex-col h-full space-y-6">
                  <div className="flex items-center gap-3 mb-2">
                     <div className="p-2 bg-rose-50 text-rose-500 rounded-xl"><Shield className="w-5 h-5" /></div>
                     <h3 className="font-bold text-lg text-slate-800">Security & Exit</h3>
                  </div>
                  
                  <div className="space-y-4">
                     <div className="p-5 rounded-3xl bg-slate-50 space-y-3">
                        <p className="font-bold text-slate-700">Supervisor Session</p>
                        <p className="text-xs text-slate-400">Authenticated as: <span className="text-brand-900 font-bold">{auth.currentUser?.email}</span></p>
                        <button 
                           onClick={() => signOut(auth)}
                           className="w-full py-4 bg-rose-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-rose-700 transition-all shadow-lg shadow-rose-600/20"
                        >
                           <LogOut className="w-5 h-5" />
                           Sign Out Supervisor
                        </button>
                     </div>
                  </div>
               </div>
            </div>
          )}

          {activeTab === 'access' && (
            <div className="space-y-6">
              <div className="bg-white p-6 md:p-8 rounded-[32px] border border-slate-200 shadow-xs space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-lg font-black text-slate-900">Role-Based Access Control (RBAC)</h3>
                    <p className="text-xs text-slate-500">
                      Assign authorized emails to Head of Department, Operation Executive, Site Supervisor, Cleaner, or Client Portal access.
                    </p>
                  </div>
                  {onChangePreviewRole && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-slate-500">Preview Portal as:</span>
                      <select
                        value={previewRole || ''}
                        onChange={(e) => onChangePreviewRole((e.target.value || null) as UserRole | null)}
                        className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                      >
                        <option value="">Actual Assigned Role</option>
                        {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_DEFINITIONS[r].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {roleFeedback && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                    {roleFeedback}
                  </div>
                )}

                <form onSubmit={handleSaveUserRole} className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
                  <input
                    type="email"
                    required
                    value={roleEmail}
                    onChange={(e) => setRoleEmail(e.target.value)}
                    placeholder="user@company.com"
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-semibold md:col-span-2"
                  />
                  <input
                    type="text"
                    value={roleDisplayName}
                    onChange={(e) => setRoleDisplayName(e.target.value)}
                    placeholder="Display Name"
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                  <select
                    value={roleSelection}
                    onChange={(e) => setRoleSelection(e.target.value as UserRole)}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {(Object.keys(ROLE_DEFINITIONS) as UserRole[]).map((r) => (
                      <option key={r} value={r}>
                        {ROLE_DEFINITIONS[r].label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={savingRole}
                    className="p-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold disabled:opacity-50"
                  >
                    {savingRole ? 'Saving...' : 'Assign Role'}
                  </button>
                </form>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {accessProfiles.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No custom email role overrides configured yet. System owner defaults to Site Supervisor full access.
                    </div>
                  ) : (
                    accessProfiles.map((prof) => (
                      <div key={prof.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">{prof.displayName} ({prof.email})</p>
                          <p className="text-slate-500">
                            Role: <strong className="text-blue-700">{ROLE_DEFINITIONS[prof.role]?.label || prof.role}</strong>
                            {prof.department ? ` · ${prof.department}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded font-bold ${prof.isActive !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                            {prof.isActive !== false ? 'ACTIVE' : 'DISABLED'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              saveUserAccessProfile(
                                { ...prof, isActive: prof.isActive === false },
                                auth.currentUser?.displayName || BRAND.supervisorName
                              )
                            }
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold"
                          >
                            {prof.isActive !== false ? 'Disable' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              saveUserAccessProfile(
                                { ...prof, isArchived: true, isActive: false },
                                auth.currentUser?.displayName || BRAND.supervisorName
                              )
                            }
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg font-bold"
                          >
                            Archive
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <AuditTrailView />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Staff Modal */}
      {showStaffModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowStaffModal(false)} />
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 space-y-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-bold text-slate-800">{editingStaff ? 'Edit Staff Profile' : 'New Personnel Entry'}</h3>
              <button onClick={() => setShowStaffModal(false)} className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 hover:text-rose-500 transition-all"><X className="w-6 h-6" /></button>
            </div>
            
            <div className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Full Legal Name</label>
                <input 
                  type="text" 
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({...staffForm, name: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Employee ID / Permit</label>
                <input 
                  type="text" 
                  value={staffForm.employeeId}
                  onChange={(e) => setStaffForm({...staffForm, employeeId: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Standard Work Area / Deployment</label>
                <select 
                  value={staffForm.standardArea}
                  onChange={(e) => setStaffForm({...staffForm, standardArea: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold appearance-none"
                >
                  <option value="">Select Primary Assignment</option>
                  {config?.areas?.map(area => (
                    <option key={area} value={area}>{area}</option>
                  ))}
                  <option value="DEPLOYMENT">DEPLOYMENT</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                   <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Gender Identity</label>
                   <div className="flex gap-2">
                       <button onClick={() => setStaffForm({...staffForm, isFemale: false})} className={`flex-1 py-3 rounded-xl font-bold text-xs ${!staffForm.isFemale ? 'bg-brand-900 text-white' : 'bg-slate-50 text-slate-400'}`}>Male</button>
                       <button onClick={() => setStaffForm({...staffForm, isFemale: true})} className={`flex-1 py-3 rounded-xl font-bold text-xs ${staffForm.isFemale ? 'bg-pink-500 text-white' : 'bg-slate-50 text-slate-400'}`}>Female</button>
                   </div>
                </div>
                <div className="space-y-1.5">
                   <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Assignment Type</label>
                   <div className="flex gap-2">
                       <button onClick={() => setStaffForm({...staffForm, isBuffer: false})} className={`flex-1 py-3 rounded-xl font-bold text-xs ${!staffForm.isBuffer ? 'bg-emerald-600 text-white' : 'bg-slate-50 text-slate-400'}`}>Onsite</button>
                       <button onClick={() => setStaffForm({...staffForm, isBuffer: true})} className={`flex-1 py-3 rounded-xl font-bold text-xs ${staffForm.isBuffer ? 'bg-orange-500 text-white' : 'bg-slate-50 text-slate-400'}`}>Buffer</button>
                   </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div>
                   <p className="font-bold text-slate-700">Helper Category</p>
                   <p className="text-[10px] text-slate-400 font-medium">Mark if this worker is a general helper</p>
                </div>
                <button 
                  onClick={() => setStaffForm({...staffForm, isHelper: !staffForm.isHelper})}
                  className={`w-14 h-8 rounded-full relative transition-all ${staffForm.isHelper ? 'bg-amber-500' : 'bg-slate-300'}`}
                >
                  <div className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow-md transition-all ${staffForm.isHelper ? 'right-1' : 'left-1'}`} />
                </button>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div>
                   <p className="font-bold text-slate-700">Account Active</p>
                   <p className="text-[10px] text-slate-400 font-medium">Inactive staff won't show in daily counts</p>
                </div>
                <button 
                  onClick={() => setStaffForm({...staffForm, isActive: !staffForm.isActive})}
                  className={`w-14 h-8 rounded-full relative transition-all ${staffForm.isActive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                >
                  <div className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow-md transition-all ${staffForm.isActive ? 'right-1' : 'left-1'}`} />
                </button>
              </div>
            </div>

            <button 
              onClick={saveStaff}
              className="w-full py-5 bg-brand-900 text-white rounded-[24px] font-bold text-lg hover:bg-slate-800 transition-all shadow-xl"
            >
              {editingStaff ? 'Update Profile' : 'Register Service Worker'}
            </button>
          </motion.div>
        </div>
      )}

      {/* Machine Modal */}
      {showMachineModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowMachineModal(false)} />
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="relative w-full max-w-lg bg-white rounded-[40px] shadow-2xl p-8 space-y-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-2xl font-bold text-slate-800">{editingMachine ? 'Modify Asset' : 'Add New Equipment'}</h3>
              <button onClick={() => setShowMachineModal(false)} className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 hover:text-rose-500 transition-all"><X className="w-6 h-6" /></button>
            </div>
            
            <div className="space-y-5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Machine Name</label>
                <input 
                  type="text" 
                  value={machineForm.name}
                  onChange={(e) => setMachineForm({...machineForm, name: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold"
                  placeholder="e.g. Scrubber Drier"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Asset Category</label>
                <input 
                  type="text" 
                  value={machineForm.type}
                  onChange={(e) => setMachineForm({...machineForm, type: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold"
                  placeholder="e.g. Heavy Machinery"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Serial Number / Asset ID</label>
                <input 
                  type="text" 
                  value={machineForm.serialNumber}
                  onChange={(e) => setMachineForm({...machineForm, serialNumber: e.target.value})}
                  className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-bold"
                />
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div>
                   <p className="font-bold text-slate-700">Operation Status</p>
                   <p className="text-[10px] text-slate-400 font-medium">Deactivated machines won't show in checklists</p>
                </div>
                <button 
                  onClick={() => setMachineForm({...machineForm, isActive: !machineForm.isActive})}
                  className={`w-14 h-8 rounded-full relative transition-all ${machineForm.isActive ? 'bg-brand-900' : 'bg-slate-300'}`}
                >
                  <div className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow-md transition-all ${machineForm.isActive ? 'right-1' : 'left-1'}`} />
                </button>
              </div>
            </div>

            <button 
              onClick={saveMachine}
              className="w-full py-5 bg-brand-900 text-white rounded-[24px] font-bold text-lg hover:bg-slate-800 transition-all shadow-xl"
            >
              {editingMachine ? 'Update Machine' : 'Register Equipment'}
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
