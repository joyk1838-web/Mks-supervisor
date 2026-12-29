import React, { useState, useEffect, useRef } from 'react';
import { 
  CalendarDays, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  FileText, 
  Plus, 
  Trash2, 
  Edit, 
  Save, 
  ChevronRight, 
  Filter, 
  X, 
  FileDown, 
  Activity, 
  Check, 
  User, 
  MapPin, 
  Sparkles,
  RefreshCw,
  Search,
  CheckSquare
} from 'lucide-react';
import { subscribeToCollection, addDocument, updateDocument, deleteDocument, setDocument } from '../services/db';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import SignaturePad from './SignaturePad';

// Interfaces for our local model
interface WeekendTask {
  id?: string;
  area: string;
  name: string;
  frequency: string;
  assignedWorker: string;
  startTime: string;
  finishTime: string;
  status: 'Pending' | 'In Progress' | 'Completed' | 'Rescheduled';
  supervisorRemarks: string;
  date: string; // YYYY-MM-DD
  createdAt?: string;
}

interface WeekendArea {
  id?: string;
  name: string;
}

const DEFAULT_AREAS = [
  "MAIN LOBBY",
  "WALKWAY / CORRIDOR",
  "CANTEEN",
  "PRODUCTION",
  "EXTERNAL AREA",
  "WAREHOUSE (WH)",
  "L1 FEMALE AREA",
  "OFFICE AREA"
];

const DEFAULT_TASKS_BY_AREA: { [area: string]: string[] } = {
  "MAIN LOBBY": [
    "Main Lobby Glass Panel Cleaning",
    "Surau Deep Cleaning",
    "Gym Room Glass Panel Cleaning",
    "Gym Male Toilet Deep Cleaning",
    "Meeting Room Carpet Cleaning",
    "Meeting Room High Dusting",
    "Main Lobby Artificial Plants Cleaning",
    "Turnstile Cleaning & Polishing",
    "Surau Aircond Ceiling Cleaning",
    "Locker Room Aircond Ceiling Cleaning"
  ],
  "WALKWAY / CORRIDOR": [
    "Employee Lobby Glass Panel Cleaning",
    "Employee Lobby Turnstile Cleaning & Polishing",
    "Male Toilet 1.1 Deep Cleaning",
    "Male Toilet 1.2 Deep Cleaning",
    "Male Toilet 1.3 Deep Cleaning",
    "Facilities Room Top to Bottom Cleaning",
    "L1 Conference Room Cleaning",
    "Passenger Lift Cleaning & Polishing",
    "Metrology Room Cleaning",
    "ERT Room Cleaning",
    "Training Room Cleaning"
  ],
  "CANTEEN": [
    "Aircond Ceiling Cleaning",
    "Locker High Dusting",
    "Table & Chair Cleaning",
    "Outdoor Dining High Dusting",
    "Outdoor Glass Panel Cleaning",
    "Hand Basin Glass Panel Cleaning",
    "Entertainment Room Cleaning"
  ],
  "PRODUCTION": [
    "Glass Panel Cleaning",
    "Clean Room Glass Cleaning",
    "Top to Bottom Wall Cleaning",
    "Fire Extinguisher Cleaning",
    "Aircond Ceiling Cleaning",
    "Floor Scrubbing",
    "Outdoor Glass Cleaning"
  ],
  "EXTERNAL AREA": [
    "Security Post 1 Glass Cleaning",
    "Security Post 2 Glass Cleaning",
    "Toilet 1 Deep Cleaning",
    "Toilet 2 Deep Cleaning",
    "Outdoor Sports Area Cleaning"
  ],
  "WAREHOUSE (WH)": [
    "Toilet Deep Cleaning",
    "Office Top to Bottom Cleaning",
    "Meeting Room Top to Bottom Cleaning",
    "Floor Scrubbing",
    "Goods Lift Cleaning & Polishing"
  ],
  "L1 FEMALE AREA": [
    "Surau Deep Cleaning",
    "Locker High Dusting",
    "Locker & Surau Aircond Ceiling Cleaning",
    "Toilet 1.1 Deep Cleaning",
    "Toilet 1.2 Deep Cleaning",
    "Toilet 1.3 Deep Cleaning",
    "Gym Toilet Deep Cleaning",
    "Mother Room Top to Bottom Cleaning",
    "Clinic Top to Bottom Cleaning"
  ],
  "OFFICE AREA": [
    "IT Storage",
    "IT Help Desk",
    "Conference Room Everest",
    "Conference Room Danube",
    "Visitor Room 1",
    "Visitor Room 2",
    "Conference Room Tesla",
    "Conference Room Pacific",
    "Board Room",
    "Conference Room Aston",
    "Conference Room Atlantic",
    "Phone Room",
    "Eddie Khong Office",
    "Suek Sern Ng Office",
    "Director Office 1",
    "Conference Room Faraday",
    "Director Office 2",
    "Nick Cocilova Office",
    "Farnoush Salarzaei Office",
    "Human Resources Office",
    "Director Office 3",
    "Conference Room Newton",
    "Conference Room Mekong",
    "Conference Room Maxwell",
    "Director Office 4",
    "Conference Room Maiman",
    "Conference Room Thomson",
    "Pantry Area",
    "Refreshment Area",
    "Open Employee Desk Cleaning",
    "Carpet Vacuum",
    "Glass Panel Cleaning"
  ]
};

export default function WeekendTasksView() {
  const [tasks, setTasks] = useState<WeekendTask[]>([]);
  const [areas, setAreas] = useState<WeekendArea[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // View States: 'tracker' | 'dashboard' | 'settings'
  const [activeSubTab, setActiveSubTab] = useState<'tracker' | 'dashboard' | 'settings'>('tracker');

  // Filters State
  const [filterArea, setFilterArea] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterDate, setFilterDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [filterWorker, setFilterWorker] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // UI Toast & Custom Confirm Modal States
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    show: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Modals & Forms
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<WeekendTask | null>(null);
  const [taskForm, setTaskForm] = useState({
    name: '',
    area: '',
    frequency: 'Weekly',
    assignedWorker: '',
    startTime: '',
    finishTime: '',
    status: 'Pending' as 'Pending' | 'In Progress' | 'Completed' | 'Rescheduled',
    supervisorRemarks: '',
    date: new Date().toISOString().split('T')[0]
  });

  const [showAreaModal, setShowAreaModal] = useState(false);
  const [areaFormName, setAreaFormName] = useState('');

  // Report Builder Modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportType, setReportType] = useState<'Weekend' | 'Daily' | 'Weekly' | 'Monthly'>('Weekend');
  const [reportDate, setReportDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [supervisorName, setSupervisorName] = useState('MD JOY HOSSEN');
  const [signatureData, setSignatureData] = useState<string>('');
  const [showSignaturePad, setShowSignaturePad] = useState(false);

  // Load and Subscribe data
  useEffect(() => {
    const unsubTasks = subscribeToCollection('weekendTasks', (data) => {
      setTasks(data as WeekendTask[]);
      setLoading(false);
    });

    const unsubAreas = subscribeToCollection('weekendAreas', (data) => {
      setAreas(data as WeekendArea[]);
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaff(data);
    });

    return () => {
      unsubTasks();
      unsubAreas();
      unsubStaff();
    };
  }, []);

  // Initialize DB with standard weekend schema
  const handleSeedDefaults = async (targetDate?: string) => {
    const seedDate = targetDate || filterDate || new Date().toISOString().split('T')[0];
    setSeeding(true);
    try {
      // 1. Seed areas
      for (const area of DEFAULT_AREAS) {
        const safeDocId = area.replace(/\//g, '-').trim();
        await setDocument('weekendAreas', safeDocId, { name: area });
      }

      // 2. Seed tasks
      for (const [area, taskNames] of Object.entries(DEFAULT_TASKS_BY_AREA)) {
        for (const taskName of taskNames) {
          const docId = `${seedDate}_${area.replace(/[^a-zA-Z0-9]/g, '')}_${taskName.replace(/[^a-zA-Z0-9]/g, '')}`;
          await setDocument('weekendTasks', docId, {
            area,
            name: taskName,
            frequency: 'Weekly',
            assignedWorker: '',
            startTime: '',
            finishTime: '',
            status: 'Pending',
            supervisorRemarks: '',
            date: seedDate,
            createdAt: new Date().toISOString()
          });
        }
      }
      showToast(`Successfully initialized 92 tasks for ${seedDate}.`, 'success');
    } catch (err) {
      console.error('Error seeding defaults:', err);
      showToast('Error seeding defaults. Please try again.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  // Add or Edit Task Action
  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.name || !taskForm.area) {
      showToast('Please provide a Task Name and Area', 'error');
      return;
    }

    try {
      if (editingTask && editingTask.id) {
        await updateDocument('weekendTasks', editingTask.id, taskForm);
        showToast('Task updated successfully.', 'success');
      } else {
        await addDocument('weekendTasks', taskForm);
        showToast('Task added successfully.', 'success');
      }
      setShowTaskModal(false);
      setEditingTask(null);
      resetTaskForm();
    } catch (err) {
      console.error('Error saving task:', err);
      showToast('Error saving task. Please try again.', 'error');
    }
  };

  const handleEditClick = (task: WeekendTask) => {
    setEditingTask(task);
    setTaskForm({
      name: task.name,
      area: task.area,
      frequency: task.frequency || 'Weekly',
      assignedWorker: task.assignedWorker || '',
      startTime: task.startTime || '',
      finishTime: task.finishTime || '',
      status: task.status || 'Pending',
      supervisorRemarks: task.supervisorRemarks || '',
      date: task.date || new Date().toISOString().split('T')[0]
    });
    setShowTaskModal(true);
  };

  const handleDeleteTask = (taskId: string) => {
    setConfirmModal({
      show: true,
      title: 'Delete Weekend Task',
      message: `Are you sure you want to delete this task? This action cannot be undone.`,
      onConfirm: async () => {
        try {
          await deleteDocument('weekendTasks', taskId);
          showToast('Task deleted successfully.', 'success');
        } catch (err) {
          console.error('Error deleting task:', err);
          showToast('Error deleting task.', 'error');
        }
        setConfirmModal(null);
      }
    });
  };

  const handleCreateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!areaFormName.trim()) return;
    try {
      const name = areaFormName.toUpperCase().trim();
      const id = name.replace(/\//g, '-');
      await setDocument('weekendAreas', id, { name });
      setAreaFormName('');
      setShowAreaModal(false);
      showToast(`Area "${name}" created successfully.`, 'success');
    } catch (err) {
      console.error('Error creating area:', err);
      showToast('Error creating area.', 'error');
    }
  };

  const handleDeleteArea = (areaId: string) => {
    setConfirmModal({
      show: true,
      title: 'Delete Weekend Area',
      message: `Are you sure you want to delete Area "${areaId}"? It won't delete tasks associated with it, but the area will be removed from your settings list.`,
      onConfirm: async () => {
        try {
          await deleteDocument('weekendAreas', areaId);
          showToast('Area deleted successfully.', 'success');
        } catch (err) {
          console.error('Error deleting area:', err);
          showToast('Error deleting area.', 'error');
        }
        setConfirmModal(null);
      }
    });
  };

  const resetTaskForm = () => {
    setTaskForm({
      name: '',
      area: areas[0]?.name || 'MAIN LOBBY',
      frequency: 'Weekly',
      assignedWorker: '',
      startTime: '',
      finishTime: '',
      status: 'Pending',
      supervisorRemarks: '',
      date: filterDate || new Date().toISOString().split('T')[0]
    });
  };

  // Fast state update from tracker view
  const handleQuickStatusUpdate = async (task: WeekendTask, status: 'Pending' | 'In Progress' | 'Completed' | 'Rescheduled') => {
    if (!task.id) return;
    try {
      const updates: any = { status };
      if (status === 'In Progress' && !task.startTime) {
        updates.startTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      if (status === 'Completed' && !task.finishTime) {
        updates.finishTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      await updateDocument('weekendTasks', task.id, updates);
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

  // Computed metrics
  const totalTasksCount = tasks.length;
  const pendingCount = tasks.filter(t => t.status === 'Pending').length;
  const inProgressCount = tasks.filter(t => t.status === 'In Progress').length;
  const completedCount = tasks.filter(t => t.status === 'Completed').length;
  const rescheduledCount = tasks.filter(t => t.status === 'Rescheduled').length;
  
  // A task is computed overdue if it is not completed/rescheduled and its date is in the past
  const todayString = new Date().toISOString().split('T')[0];
  const overdueCount = tasks.filter(t => t.status !== 'Completed' && t.status !== 'Rescheduled' && t.date < todayString).length;

  const completionPercent = totalTasksCount > 0 ? Math.round((completedCount / totalTasksCount) * 100) : 0;

  // Filter & Search Logic
  const filteredTasks = tasks.filter(task => {
    const matchArea = filterArea ? task.area === filterArea : true;
    const matchStatus = filterStatus ? task.status === filterStatus : true;
    const matchDate = filterDate ? task.date === filterDate : true;
    const matchWorker = filterWorker ? task.assignedWorker === filterWorker : true;
    const matchSearch = searchQuery ? (
      task.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (task.assignedWorker && task.assignedWorker.toLowerCase().includes(searchQuery.toLowerCase()))
    ) : true;
    return matchArea && matchStatus && matchDate && matchWorker && matchSearch;
  });

  // Get status class/color
  const getStatusColorClasses = (status: string) => {
    switch (status) {
      case 'Pending':
        return 'bg-slate-100 text-slate-700 border-slate-200';
      case 'In Progress':
        return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'Completed':
        return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      case 'Rescheduled':
        return 'bg-amber-100 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  // Generate PDF Report using jsPDF and autoTable
  const generatePDFReport = () => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.width;
    
    // Header section
    doc.setFillColor(15, 23, 42); // slate-900 background
    doc.rect(0, 0, pageWidth, 40, 'F');
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(255, 255, 255);
    doc.text('WEEKEND TASKS REPORT', 14, 18);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(226, 232, 240); // slate-200
    doc.text(`Type: ${reportType} Report  |  Date: ${reportDate}`, 14, 25);
    doc.text(`Supervisor: ${supervisorName}`, 14, 30);
    
    // Add some visual style (brand bar)
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.rect(0, 38, pageWidth, 2, 'F');
    
    // Summary KPI section on page
    let currentY = 50;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('Performance Summary', 14, currentY);
    
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, currentY + 4, pageWidth - 28, 22, 2, 2, 'FD');
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('Total Tasks', 20, currentY + 12);
    doc.text('Completed', 60, currentY + 12);
    doc.text('Pending', 100, currentY + 12);
    doc.text('Completion Rate', 140, currentY + 12);
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(String(totalTasksCount), 20, currentY + 20);
    doc.setTextColor(16, 185, 129); // completed green
    doc.text(String(completedCount), 60, currentY + 20);
    doc.setTextColor(239, 68, 68); // pending red
    doc.text(String(pendingCount), 100, currentY + 20);
    doc.setTextColor(59, 130, 246); // rate blue
    doc.text(`${completionPercent}%`, 140, currentY + 20);
    
    currentY += 34;

    // Filtered lists for the report table
    const tableRows = filteredTasks.map((t, idx) => [
      idx + 1,
      t.area,
      t.name,
      t.frequency || 'Weekly',
      t.assignedWorker || 'Unassigned',
      t.status.toUpperCase(),
      t.startTime && t.finishTime ? `${t.startTime} - ${t.finishTime}` : (t.startTime || t.finishTime || '-'),
      t.supervisorRemarks || '-'
    ]);

    // Draw the table
    autoTable(doc, {
      startY: currentY,
      head: [['#', 'Area', 'Task Description', 'Freq', 'Assigned Worker', 'Status', 'Time Block', 'Supervisor Remarks']],
      body: tableRows,
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        halign: 'left'
      },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 30, fontStyle: 'bold' },
        2: { cellWidth: 45 },
        3: { cellWidth: 15 },
        4: { cellWidth: 25 },
        5: { cellWidth: 22, fontStyle: 'bold' },
        6: { cellWidth: 22 },
        7: { cellWidth: 25 }
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          const val = data.cell.raw as string;
          if (val === 'COMPLETED') {
            data.cell.styles.textColor = [16, 185, 129];
          } else if (val === 'IN PROGRESS') {
            data.cell.styles.textColor = [59, 130, 246];
          } else if (val === 'RESCHEDULED') {
            data.cell.styles.textColor = [249, 115, 22];
          } else {
            data.cell.styles.textColor = [100, 116, 139];
          }
        }
      }
    });

    let finalY = (doc as any).lastAutoTable.finalY + 15;
    
    // Check page constraints for signature block
    const pageHeight = doc.internal.pageSize.height;
    if (finalY > pageHeight - 60) {
      doc.addPage();
      finalY = 25;
    }

    // E-signature section
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(14, finalY, pageWidth - 14, finalY);

    finalY += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Supervisor Authorization:', 14, finalY);
    
    if (signatureData) {
      try {
        doc.addImage(signatureData, 'PNG', 14, finalY + 2, 45, 18);
      } catch (e) {
        console.warn('Signature graphic rendering skipped', e);
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(156, 163, 175);
      doc.text('(E-Signature drawing missing)', 14, finalY + 10);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(supervisorName, 14, finalY + 24);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('AUTHORIZED SITE SUPERVISOR', 14, finalY + 28);

    // Right hand side client verification placeholders
    const picX = pageWidth - 75;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Client Representative (PIC) Verification:', picX, finalY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Name: ____________________________', picX, finalY + 12);
    doc.text('Signature: ________________________', picX, finalY + 20);
    doc.text('Date: ____________________________', picX, finalY + 28);

    doc.save(`Weekend_Tasks_Report_${reportDate}.pdf`);
    setShowReportModal(false);
  };

  return (
    <div className="space-y-6" id="weekend-tasks-module">
      {/* Title & Top Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800">Weekend Tasks Manager</h2>
            <p className="text-sm text-slate-500">Deep cleaning & periodic schedules control tower</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            id="btn-trigger-report"
            onClick={() => setShowReportModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition-all shadow-sm text-sm"
          >
            <FileDown className="w-4 h-4" />
            Generate Report
          </button>
          
          {totalTasksCount === 0 && (
            <button
              id="btn-seed-defaults"
              disabled={seeding}
              onClick={() => handleSeedDefaults()}
              className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl transition-all shadow-sm text-sm"
            >
              <RefreshCw className={`w-4 h-4 ${seeding ? 'animate-spin' : ''}`} />
              {seeding ? 'Initializing...' : 'Seed Default Tasks'}
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs Nav */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveSubTab('tracker')}
          className={`px-6 py-3 font-semibold text-sm border-b-2 transition-all ${
            activeSubTab === 'tracker' 
            ? 'border-indigo-600 text-indigo-600' 
            : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          📋 Task Tracker
        </button>
        <button
          onClick={() => setActiveSubTab('dashboard')}
          className={`px-6 py-3 font-semibold text-sm border-b-2 transition-all ${
            activeSubTab === 'dashboard' 
            ? 'border-indigo-600 text-indigo-600' 
            : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          📊 Dashboard Analytics
        </button>
        <button
          onClick={() => setActiveSubTab('settings')}
          className={`px-6 py-3 font-semibold text-sm border-b-2 transition-all ${
            activeSubTab === 'settings' 
            ? 'border-indigo-600 text-indigo-600' 
            : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          ⚙️ Weekend Settings
        </button>
      </div>

      {/* RENDER TRACKER VIEW */}
      {activeSubTab === 'tracker' && (
        <div className="space-y-6">
          {/* Quick Filters */}
          <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-semibold text-slate-700 flex items-center gap-2 text-sm">
                <Filter className="w-4 h-4 text-slate-400" />
                Quick Filters
              </span>
              {(filterArea || filterStatus || filterDate || filterWorker || searchQuery) && (
                <button
                  onClick={() => {
                    setFilterArea('');
                    setFilterStatus('');
                    setFilterDate('');
                    setFilterWorker('');
                    setSearchQuery('');
                  }}
                  className="text-xs text-indigo-600 font-medium hover:underline flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Clear Filters
                </button>
              )}
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search tasks..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {/* Area select */}
              <select
                value={filterArea}
                onChange={(e) => setFilterArea(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">All Areas</option>
                {areas.map(a => (
                  <option key={a.id} value={a.name}>{a.name}</option>
                ))}
              </select>

              {/* Status Select */}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Rescheduled">Rescheduled</option>
              </select>

              {/* Date Input */}
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />

              {/* Worker select */}
              <select
                value={filterWorker}
                onChange={(e) => setFilterWorker(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">All Workers</option>
                {staff.map(s => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Task Grid & List */}
          {loading ? (
            <div className="flex justify-center items-center py-20">
              <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin" />
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-100 shadow-sm space-y-4">
              <CheckSquare className="w-12 h-12 text-slate-300 mx-auto" />
              <div>
                <h3 className="font-bold text-slate-700 text-lg">No Weekend Tasks found</h3>
                <p className="text-sm text-slate-400 mt-1">
                  {filterDate 
                    ? `No tasks are scheduled for ${filterDate}.` 
                    : "Try resetting your filters or seed default schedule in settings."}
                </p>
              </div>
              {filterDate && tasks.filter(t => t.date === filterDate).length === 0 ? (
                <button
                  onClick={() => handleSeedDefaults(filterDate)}
                  disabled={seeding}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-md inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  {seeding ? 'Scheduling...' : `Schedule 92 Default Tasks for ${filterDate}`}
                </button>
              ) : tasks.length === 0 ? (
                <button
                  onClick={() => handleSeedDefaults()}
                  disabled={seeding}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-md inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  {seeding ? 'Seeding...' : 'Load 92 Default Weekend Tasks'}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Grouping by area */}
              {Array.from(new Set(filteredTasks.map(t => t.area))).map(areaName => {
                const areaTasks = filteredTasks.filter(t => t.area === areaName);
                return (
                  <div key={areaName} className="space-y-3">
                    <div className="flex items-center gap-2 px-1">
                      <MapPin className="w-4 h-4 text-indigo-500" />
                      <h3 className="font-bold text-slate-800 text-sm tracking-wide uppercase">{areaName}</h3>
                      <span className="text-xs bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-bold">
                        {areaTasks.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {areaTasks.map(task => (
                        <div 
                          key={task.id} 
                          className="bg-white border border-slate-100 rounded-2xl p-5 hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                        >
                          <div className="space-y-2">
                            <div className="flex justify-between items-start gap-2">
                              <h4 className="font-bold text-slate-800 text-sm leading-tight">{task.name}</h4>
                              <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase border ${getStatusColorClasses(task.status)}`}>
                                {task.status}
                              </span>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-2 text-xs text-slate-500">
                              <div className="flex items-center gap-1.5">
                                <User className="w-3.5 h-3.5 text-slate-400" />
                                <span className="truncate">{task.assignedWorker || 'Unassigned'}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-slate-400" />
                                <span>{task.startTime && task.finishTime ? `${task.startTime} - ${task.finishTime}` : (task.startTime || 'No time')}</span>
                              </div>
                            </div>

                            {task.supervisorRemarks && (
                              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs text-slate-600 mt-1">
                                <strong className="text-[10px] uppercase text-indigo-600 block mb-0.5">Remarks</strong>
                                {task.supervisorRemarks}
                              </div>
                            )}
                          </div>

                          {/* Quick Controls */}
                          <div className="flex items-center justify-between border-t border-slate-50 pt-3 mt-2">
                            <div className="flex items-center gap-1">
                              <button 
                                onClick={() => handleQuickStatusUpdate(task, 'In Progress')}
                                className="px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors border border-blue-100"
                              >
                                In Progress
                              </button>
                              <button 
                                onClick={() => handleQuickStatusUpdate(task, 'Completed')}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors border border-emerald-100"
                              >
                                Complete
                              </button>
                            </div>

                            <button
                              onClick={() => handleEditClick(task)}
                              className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                              title="Edit details"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* RENDER DASHBOARD ANALYTICS VIEW */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Main KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase">Total Tasks</span>
              <span className="text-3xl font-black text-slate-800 mt-2">{totalTasksCount}</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase">Pending</span>
              <span className="text-3xl font-black text-slate-500 mt-2">{pendingCount}</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase">In Progress</span>
              <span className="text-3xl font-black text-blue-600 mt-2">{inProgressCount}</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase">Completed</span>
              <span className="text-3xl font-black text-emerald-600 mt-2">{completedCount}</span>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between col-span-2 md:col-span-1">
              <span className="text-xs font-semibold text-slate-400 uppercase">Overdue</span>
              <span className="text-3xl font-black text-rose-600 mt-2">{overdueCount}</span>
            </div>
          </div>

          {/* Performance Rate Wheel */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm flex flex-col items-center justify-center text-center space-y-4">
              <h3 className="font-bold text-slate-700 text-sm uppercase">Overall Progress</h3>
              <div className="relative w-36 h-36 flex items-center justify-center">
                {/* SVG Circle Progress */}
                <svg className="w-full h-full transform -rotate-90">
                  <circle
                    cx="72"
                    cy="72"
                    r="60"
                    stroke="#F1F5F9"
                    strokeWidth="10"
                    fill="transparent"
                  />
                  <circle
                    cx="72"
                    cy="72"
                    r="60"
                    stroke="#4F46E5"
                    strokeWidth="10"
                    fill="transparent"
                    strokeDasharray={376.8}
                    strokeDashoffset={376.8 - (376.8 * completionPercent) / 100}
                    strokeLinecap="round"
                    className="transition-all duration-1000 ease-out"
                  />
                </svg>
                <div className="absolute text-center">
                  <span className="text-3xl font-black text-slate-800">{completionPercent}%</span>
                  <span className="text-[10px] text-slate-400 block uppercase font-bold mt-0.5">Done</span>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                {completedCount} of {totalTasksCount} tasks successfully verified.
              </p>
            </div>

            {/* Completion by Area status table */}
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm md:col-span-2 space-y-4">
              <h3 className="font-bold text-slate-700 text-sm uppercase">Area-Wise Progress</h3>
              <div className="space-y-4 max-h-[300px] overflow-y-auto pr-1">
                {DEFAULT_AREAS.map(area => {
                  const areaTasks = tasks.filter(t => t.area === area);
                  const areaCompleted = areaTasks.filter(t => t.status === 'Completed').length;
                  const percent = areaTasks.length > 0 ? Math.round((areaCompleted / areaTasks.length) * 100) : 0;
                  return (
                    <div key={area} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-slate-700">{area}</span>
                        <span className="text-slate-500">{areaCompleted}/{areaTasks.length} ({percent}%)</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                        <div 
                          className="bg-indigo-600 h-full rounded-full transition-all"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RENDER SETTINGS VIEW */}
      {activeSubTab === 'settings' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Weekend Areas Setup</h3>
                <p className="text-xs text-slate-500">Create, rename, or delete weekend physical locations</p>
              </div>
              <button
                onClick={() => setShowAreaModal(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition-all"
              >
                <Plus className="w-4 h-4" /> Create Area
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {areas.map(area => (
                <div key={area.id} className="p-4 bg-slate-50 rounded-xl border border-slate-150 flex items-center justify-between">
                  <span className="font-bold text-slate-700 text-xs tracking-wider">{area.name}</span>
                  <button
                    onClick={() => area.id && handleDeleteArea(area.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-800 text-base">Schedule Task Master</h3>
                <p className="text-xs text-slate-500">Configure core periodic tasks and workers</p>
              </div>
              <button
                onClick={() => {
                  setEditingTask(null);
                  resetTaskForm();
                  setShowTaskModal(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition-all"
              >
                <Plus className="w-4 h-4" /> Add Task
              </button>
            </div>

            {/* List with admin actions */}
            <div className="border border-slate-100 rounded-xl overflow-hidden">
              <div className="max-h-[500px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100 text-[10px] font-black text-slate-400 uppercase">
                      <th className="p-3 pl-4">Task Details</th>
                      <th className="p-3">Area</th>
                      <th className="p-3">Freq</th>
                      <th className="p-3">Worker</th>
                      <th className="p-3 pr-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 text-sm">
                    {tasks.map(t => (
                      <tr key={t.id} className="hover:bg-slate-50/50">
                        <td className="p-3 pl-4 font-semibold text-slate-800">{t.name}</td>
                        <td className="p-3 text-slate-500 font-bold text-xs">{t.area}</td>
                        <td className="p-3 text-slate-500 text-xs">{t.frequency || 'Weekly'}</td>
                        <td className="p-3 text-slate-600 font-medium">{t.assignedWorker || 'Unassigned'}</td>
                        <td className="p-3 pr-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => handleEditClick(t)}
                              className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => t.id && handleDeleteTask(t.id)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}

      {/* Task Creation / Editing Modal */}
      <AnimatePresence>
        {showTaskModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-xl"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                <h3 className="font-black text-slate-800 text-lg uppercase tracking-wide">
                  {editingTask ? 'Edit Weekend Task' : 'Add Weekend Task'}
                </h3>
                <button onClick={() => setShowTaskModal(false)} className="p-2 hover:bg-slate-50 rounded-full text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveTask} className="p-6 space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Task Name</label>
                  <input
                    type="text"
                    required
                    value={taskForm.name}
                    onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
                    placeholder="e.g. Glass panel cleaning"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Area</label>
                    <select
                      value={taskForm.area}
                      onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value })}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      {areas.map(a => (
                        <option key={a.id} value={a.name}>{a.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Frequency</label>
                    <input
                      type="text"
                      value={taskForm.frequency}
                      onChange={(e) => setTaskForm({ ...taskForm, frequency: e.target.value })}
                      placeholder="e.g. Weekly, Monthly"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Worker Assigned</label>
                    <select
                      value={taskForm.assignedWorker}
                      onChange={(e) => setTaskForm({ ...taskForm, assignedWorker: e.target.value })}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="">Unassigned</option>
                      {staff.map(s => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Date</label>
                    <input
                      type="date"
                      value={taskForm.date}
                      onChange={(e) => setTaskForm({ ...taskForm, date: e.target.value })}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Start Time</label>
                    <input
                      type="text"
                      value={taskForm.startTime}
                      onChange={(e) => setTaskForm({ ...taskForm, startTime: e.target.value })}
                      placeholder="e.g. 08:30 AM"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Finish Time</label>
                    <input
                      type="text"
                      value={taskForm.finishTime}
                      onChange={(e) => setTaskForm({ ...taskForm, finishTime: e.target.value })}
                      placeholder="e.g. 10:30 AM"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Status</label>
                  <select
                    value={taskForm.status}
                    onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value as any })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Rescheduled">Rescheduled</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Supervisor Remarks</label>
                  <textarea
                    value={taskForm.supervisorRemarks}
                    onChange={(e) => setTaskForm({ ...taskForm, supervisorRemarks: e.target.value })}
                    placeholder="Enter special observations or follow-ups..."
                    rows={2}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div className="flex gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowTaskModal(false)}
                    className="flex-1 py-3 text-slate-500 hover:bg-slate-50 rounded-2xl font-bold transition-all text-sm uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold transition-all text-sm uppercase shadow-md"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Area Creation Modal */}
      <AnimatePresence>
        {showAreaModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-xl"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                <h3 className="font-black text-slate-800 text-sm uppercase tracking-wider">Create Custom Area</h3>
                <button onClick={() => setShowAreaModal(false)} className="p-2 hover:bg-slate-50 rounded-full text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateArea} className="p-6 space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Area Name</label>
                  <input
                    type="text"
                    required
                    value={areaFormName}
                    onChange={(e) => setAreaFormName(e.target.value)}
                    placeholder="e.g. MEZZANINE FLOOR"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAreaModal(false)}
                    className="flex-1 py-2.5 text-slate-500 hover:bg-slate-50 rounded-xl font-bold transition-all text-xs uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-all text-xs uppercase"
                  >
                    Add Location
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Report Generation Modal with Signature */}
      <AnimatePresence>
        {showReportModal && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-xl max-h-[90vh] flex flex-col"
            >
              <div className="p-6 border-b border-slate-100 flex justify-between items-center shrink-0">
                <h3 className="font-black text-slate-800 text-lg uppercase tracking-wide">Generate Weekend Report</h3>
                <button onClick={() => setShowReportModal(false)} className="p-2 hover:bg-slate-50 rounded-full text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Report Scope</label>
                    <select
                      value={reportType}
                      onChange={(e) => setReportType(e.target.value as any)}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="Weekend">Weekend Tasks Report</option>
                      <option value="Daily">Daily Report</option>
                      <option value="Weekly">Weekly Report</option>
                      <option value="Monthly">Monthly Report</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Report Date</label>
                    <input
                      type="date"
                      value={reportDate}
                      onChange={(e) => setReportDate(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-slate-400">Supervisor Name</label>
                  <input
                    type="text"
                    required
                    value={supervisorName}
                    onChange={(e) => setSupervisorName(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:outline-none"
                  />
                </div>

                {/* E-Signature Drawing Pad */}
                <div className="border border-slate-100 rounded-2xl p-4 bg-slate-50 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-slate-700">Supervisor Signature Verification</span>
                    <button
                      type="button"
                      onClick={() => setShowSignaturePad(!showSignaturePad)}
                      className="text-[10px] font-bold text-indigo-600 uppercase hover:underline"
                    >
                      {showSignaturePad ? 'Hide Pad' : 'Draw Signature'}
                    </button>
                  </div>

                  {showSignaturePad ? (
                    <SignaturePad 
                      onSave={(data) => setSignatureData(data)} 
                      lang="en"
                    />
                  ) : (
                    <div className="min-h-[100px] border-2 border-dashed border-slate-200 rounded-2xl flex items-center justify-center p-2 bg-white">
                      {signatureData ? (
                        <div className="relative">
                          <img src={signatureData} alt="E-signature" className="max-h-20" />
                          <button
                            type="button"
                            onClick={() => setSignatureData('')}
                            className="absolute -top-2 -right-2 p-1 bg-rose-500 text-white rounded-full hover:bg-rose-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowSignaturePad(true)}
                          className="text-xs text-indigo-500 font-semibold hover:underline flex items-center gap-1.5"
                        >
                          <Edit className="w-4 h-4" /> Sign with Finger
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-6 border-t border-slate-100 flex gap-3 shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="flex-1 py-3 text-slate-500 hover:bg-slate-50 rounded-2xl font-bold transition-all text-sm uppercase"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={generatePDFReport}
                  className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl font-bold transition-all text-sm uppercase shadow-md flex items-center justify-center gap-2"
                >
                  <FileDown className="w-4 h-4" /> Export PDF
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-xl border text-sm font-bold min-w-[320px] justify-between bg-white text-slate-800 border-slate-100"
          >
            <div className="flex items-center gap-2.5">
              {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />}
              {toast.type === 'error' && <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />}
              {toast.type === 'info' && <Clock className="w-5 h-5 text-indigo-500 shrink-0" />}
              <span>{toast.message}</span>
            </div>
            <button onClick={() => setToast(null)} className="p-1 hover:bg-slate-50 rounded-full text-slate-400">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Confirmation Modal */}
      <AnimatePresence>
        {confirmModal && confirmModal.show && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-slate-50 space-y-4"
            >
              <div className="flex gap-3 items-start">
                <div className="p-3 bg-rose-50 text-rose-500 rounded-2xl shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-black text-slate-800 text-lg uppercase tracking-wide">{confirmModal.title}</h3>
                  <p className="text-slate-500 text-sm mt-1">{confirmModal.message}</p>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setConfirmModal(null)}
                  className="flex-1 py-3 text-slate-500 hover:bg-slate-50 rounded-2xl font-bold transition-all text-sm uppercase"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmModal.onConfirm}
                  className="flex-1 py-3 bg-rose-500 hover:bg-rose-600 text-white rounded-2xl font-bold transition-all text-sm uppercase shadow-md shadow-rose-100"
                >
                  Confirm Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
