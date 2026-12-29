import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  Search, 
  X, 
  Edit2, 
  Trash2, 
  Eye, 
  Printer, 
  Download, 
  Plus, 
  Upload, 
  Check, 
  AlertTriangle,
  RefreshCcw,
  Building,
  Shield,
  ShieldAlert,
  Save,
  CheckCircle,
  FileText,
  FileSpreadsheet,
  Lock,
  Unlock,
  CheckSquare,
  Square
} from 'lucide-react';
import { AccessCard, SystemConfig } from '../types';
import { 
  subscribeToCollection, 
  setDocument, 
  deleteDocument, 
  serverTimestamp, 
  triggerGlobalSyncRefresh, 
  onAppForegroundOrSync 
} from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { exportToExcel } from '../services/excelService';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND } from '../constants/brand';
import * as XLSX from 'xlsx';

import { CANONICAL_MASTER_WORKERS } from '../constants/masterWorkers';

export const DEFAULT_WORKERS = CANONICAL_MASTER_WORKERS.map(w => ({
  staffId: w.employeeId,
  name: w.name,
  position: w.position,
  department: w.department || 'Operations',
  cardNumber: `AC-${w.employeeId}`
}));

export const ACCESS_AREA_OPTIONS = [
  "Production",
  "Clean Room",
  "Toilet Area",
  "Main Lobby",
  "Warehouse",
  "Canteen",
  "Gym Room",
  "Office Area",
  "External Area",
  "Facilities Room",
  "Walkway Corridor",
  "Other"
];

export default function AccessCardView() {
  const [cards, setCards] = useState<AccessCard[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'DEACTIVATED' | 'BLOCKED' | 'INACTIVE'>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  
  // Modals
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingCard, setEditingCard] = useState<AccessCard | null>(null);
  const [viewingCard, setViewingCard] = useState<AccessCard | null>(null);
  const [showBulkImport, setShowBulkImport] = useState(false);
  
  // Form State matching all required fields
  const initialFormState = {
    accessCardId: '',
    staffId: '',
    name: '',
    employeeNumber: '',
    department: 'Operations',
    company: 'Nettoyage Station / MKS',
    position: 'General Cleaner',
    cardNumber: '',
    status: 'ACTIVE' as 'ACTIVE' | 'DEACTIVATED' | 'BLOCKED' | 'INACTIVE',
    issueDate: new Date().toISOString().split('T')[0],
    returnDate: '',
    remarks: '',
    accessAreas: ['Production', 'Main Lobby', 'Toilet Area', 'Canteen'] as string[],
    site: 'MKS',
    accessType: 'General Access',
    supervisor: 'MD JOY HOSSEN'
  };
  const [formData, setFormData] = useState(initialFormState);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'IDLE' | 'SAVING' | 'SUCCESS' | 'ERROR'>('IDLE');

  // Auto seed and subscribe
  useEffect(() => {
    const unsubConfig = subscribeToConfig(setConfig);
    const unsubCards = subscribeToCollection('accessCards', async (data) => {
      setCards(data as AccessCard[]);
      setLoading(false);
      
      // Auto-populate with default 16 workers if database is empty on first startup
      if (data.length === 0 && !isSeeding) {
        setIsSeeding(true);
        try {
          for (const worker of DEFAULT_WORKERS) {
            const docData = {
              accessCardId: worker.cardNumber,
              staffId: worker.staffId,
              workerId: worker.staffId,
              name: worker.name,
              employeeNumber: worker.staffId,
              department: worker.department,
              company: 'Nettoyage Station / MKS',
              position: worker.position,
              cardNumber: worker.cardNumber,
              accessAreas: ['Production', 'Main Lobby', 'Toilet Area', 'Canteen'],
              status: 'ACTIVE',
              issueDate: new Date().toISOString().split('T')[0],
              returnDate: '',
              remarks: 'Active site worker card',
              site: 'MKS',
              accessType: 'General Access',
              supervisor: 'MD JOY HOSSEN',
              createdBy: 'SYSTEM',
              updatedBy: 'SYSTEM',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            };
            await setDocument('accessCards', worker.staffId, docData);
          }
          triggerGlobalSyncRefresh();
        } catch (err) {
          console.error("Autoseed failed:", err);
        } finally {
          setIsSeeding(false);
        }
      }
    });

    const unsubForeground = onAppForegroundOrSync(() => {
      // Re-fetch or sync trigger
    });

    return () => {
      unsubConfig();
      unsubCards();
      unsubForeground();
    };
  }, []);

  // Handler for Manual Seeding
  const forceReseed = async () => {
    if (!window.confirm("Do you want to re-sync database with the default 16 master workers? This will merge/overwrite missing ones.")) return;
    setIsSeeding(true);
    try {
      for (const worker of DEFAULT_WORKERS) {
        const docData = {
          accessCardId: worker.cardNumber,
          staffId: worker.staffId,
          workerId: worker.staffId,
          name: worker.name,
          employeeNumber: worker.staffId,
          department: worker.department,
          company: 'Nettoyage Station / MKS',
          position: worker.position,
          cardNumber: worker.cardNumber,
          accessAreas: ['Production', 'Main Lobby', 'Toilet Area', 'Canteen'],
          status: 'ACTIVE',
          issueDate: new Date().toISOString().split('T')[0],
          returnDate: '',
          remarks: 'Master list synced card',
          site: 'MKS',
          accessType: 'General Access',
          supervisor: 'MD JOY HOSSEN',
          createdBy: 'SUPERVISOR',
          updatedBy: 'SUPERVISOR',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await setDocument('accessCards', worker.staffId, docData);
      }
      triggerGlobalSyncRefresh();
      alert("Successfully synchronized 16 Master Workers into Access Card database!");
    } catch (err) {
      console.error(err);
      alert("Sync failed. Check connection.");
    } finally {
      setIsSeeding(false);
    }
  };

  // Filtered Cards
  const filteredCards = useMemo(() => {
    return cards.filter(card => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || 
        (card.name && card.name.toLowerCase().includes(q)) ||
        (card.staffId && card.staffId.toLowerCase().includes(q)) ||
        (card.accessCardId && card.accessCardId.toLowerCase().includes(q)) ||
        (card.cardNumber && card.cardNumber.toLowerCase().includes(q)) ||
        (card.employeeNumber && card.employeeNumber.toLowerCase().includes(q)) ||
        (card.department && card.department.toLowerCase().includes(q)) ||
        (card.position && card.position.toLowerCase().includes(q));

      const matchesStatus = statusFilter === 'all' || card.status === statusFilter;
      const matchesArea = areaFilter === 'all' || (card.accessAreas && card.accessAreas.includes(areaFilter));

      return matchesSearch && matchesStatus && matchesArea;
    });
  }, [cards, searchQuery, statusFilter, areaFilter]);

  // Open modal for add
  const handleOpenAdd = () => {
    setEditingCard(null);
    setFormData(initialFormState);
    setFormErrors({});
    setShowAddEditModal(true);
  };

  // Open modal for edit
  const handleOpenEdit = (card: AccessCard) => {
    setEditingCard(card);
    setFormData({
      accessCardId: card.accessCardId || `AC-${card.staffId}`,
      staffId: card.staffId || '',
      name: card.name || '',
      employeeNumber: card.employeeNumber || card.staffId || '',
      department: card.department || 'Operations',
      company: card.company || 'Nettoyage Station / MKS',
      position: card.position || 'General Cleaner',
      cardNumber: card.cardNumber || card.accessCardId || `AC-${card.staffId}`,
      accessAreas: card.accessAreas || [],
      status: (card.status as any) || 'ACTIVE',
      issueDate: card.issueDate || new Date().toISOString().split('T')[0],
      returnDate: card.returnDate || '',
      remarks: card.remarks || '',
      site: card.site || 'MKS',
      accessType: card.accessType || 'General Access',
      supervisor: card.supervisor || 'MD JOY HOSSEN'
    });
    setFormErrors({});
    setShowAddEditModal(true);
  };

  // Toggle Access Area selection
  const handleToggleArea = (area: string) => {
    const updatedAreas = formData.accessAreas.includes(area)
      ? formData.accessAreas.filter(a => a !== area)
      : [...formData.accessAreas, area];
    setFormData({ ...formData, accessAreas: updatedAreas });
  };

  // Deactivate or Activate toggle (preserves historical record without deleting!)
  const handleToggleDeactivate = async (card: AccessCard) => {
    const newStatus = card.status === 'DEACTIVATED' ? 'ACTIVE' : 'DEACTIVATED';
    if (!window.confirm(`Do you want to mark access card for ${card.name} (${card.staffId}) as ${newStatus}? Historical access records will be preserved.`)) return;
    try {
      await setDocument('accessCards', card.staffId, {
        ...card,
        status: newStatus,
        updatedBy: BRAND.supervisorName || 'MD JOY HOSSEN',
        updatedAt: new Date().toISOString()
      });
      triggerGlobalSyncRefresh();
    } catch (err) {
      alert("Failed to update card status.");
    }
  };

  // Handle Blocking Access Card
  const handleToggleBlock = async (card: AccessCard) => {
    const newStatus = card.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED';
    if (!window.confirm(`Are you sure you want to change security status to ${newStatus} for ${card.name}?`)) return;
    try {
      await setDocument('accessCards', card.staffId, {
        ...card,
        status: newStatus,
        updatedBy: BRAND.supervisorName || 'MD JOY HOSSEN',
        updatedAt: new Date().toISOString()
      });
      triggerGlobalSyncRefresh();
    } catch (err) {
      alert("Failed to update card status.");
    }
  };

  // Delete Card (with explicit confirmation as required by prompt)
  const handleDeleteCard = async (staffId: string, name: string) => {
    if (!window.confirm(`WARNING: Are you explicitly sure you want to permanently delete access card for ${name} (${staffId})? \n\nNote: For normal turnover, consider using 'Deactivate' instead of deleting historical records.`)) return;
    try {
      await deleteDocument('accessCards', staffId);
      triggerGlobalSyncRefresh();
    } catch (err) {
      alert("Failed to delete card.");
    }
  };

  // Save manual worker / access card
  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation
    const errors: Record<string, string> = {};
    if (!formData.staffId.trim()) errors.staffId = 'Worker ID / Staff ID is required';
    if (!formData.name.trim()) errors.name = 'Full Name is required';
    if (formData.accessAreas.length === 0) errors.accessAreas = 'Select at least one Access Area';
    
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    setSaveFeedback('SAVING');
    try {
      const generatedCardId = formData.accessCardId.trim() || formData.cardNumber.trim() || `AC-${formData.staffId.trim()}`;
      const docData: AccessCard = {
        id: formData.staffId.trim(),
        accessCardId: generatedCardId,
        staffId: formData.staffId.trim(),
        workerId: formData.staffId.trim(),
        name: formData.name.trim(),
        employeeNumber: formData.employeeNumber.trim() || formData.staffId.trim(),
        department: formData.department.trim() || 'Operations',
        company: formData.company.trim() || 'Nettoyage Station / MKS',
        position: formData.position.trim() || 'General Cleaner',
        cardNumber: formData.cardNumber.trim() || generatedCardId,
        accessAreas: formData.accessAreas,
        status: formData.status,
        issueDate: formData.issueDate || new Date().toISOString().split('T')[0],
        returnDate: formData.returnDate || '',
        remarks: formData.remarks || '',
        site: formData.site || 'MKS',
        accessType: formData.accessType || 'General Access',
        supervisor: formData.supervisor || 'MD JOY HOSSEN',
        updatedBy: BRAND.supervisorName || 'MD JOY HOSSEN',
        updatedAt: new Date().toISOString(),
        createdAt: editingCard ? (editingCard.createdAt || new Date().toISOString()) : new Date().toISOString(),
        createdBy: editingCard ? (editingCard.createdBy || 'SUPERVISOR') : (BRAND.supervisorName || 'MD JOY HOSSEN')
      };

      if (editingCard && editingCard.staffId !== docData.staffId) {
        await deleteDocument('accessCards', editingCard.staffId);
      }

      await setDocument('accessCards', docData.staffId, docData);
      triggerGlobalSyncRefresh();
      
      setSaveFeedback('SUCCESS');
      setTimeout(() => {
        setSaveFeedback('IDLE');
        setShowAddEditModal(false);
        setEditingCard(null);
      }, 1000);
    } catch (err: any) {
      console.error(err);
      setSaveFeedback('ERROR');
      alert(`Failed to save Access Card: ${err?.message || 'Database error'}`);
    } finally {
      setSaving(false);
    }
  };

  // Excel bulk upload
  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const workbook = XLSX.read(bstr, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rawData = XLSX.utils.sheet_to_json(worksheet) as any[];

        const importedRecords = rawData.map(row => {
          const idValue = row['ID'] || row['Staff ID'] || row['staffId'] || row['Id'] || row['Employee ID'] || '';
          const nameValue = row['Name'] || row['Full Name'] || row['name'] || row['fullName'] || '';
          const deptValue = row['Department'] || row['dept'] || row['department'] || 'Operations';
          const areaValue = row['Access Area'] || row['accessArea'] || row['Access Areas'] || 'General Access';

          const parsedAreas = typeof areaValue === 'string'
            ? areaValue.split(/[;,/]+/).map(a => a.trim()).filter(Boolean)
            : areaValue ? [String(areaValue)] : ['General Access'];

          return {
            staffId: String(idValue).trim(),
            name: String(nameValue).trim(),
            department: String(deptValue).trim(),
            accessAreas: parsedAreas.length > 0 ? parsedAreas : ['General Access'],
            status: 'ACTIVE' as const,
            site: config?.siteName || 'MKS',
            accessType: 'General Access',
            supervisor: config?.supervisorName || 'MD JOY HOSSEN'
          };
        }).filter(r => r.staffId && r.name && r.staffId !== 'undefined' && r.name !== 'undefined');

        if (importedRecords.length === 0) {
          alert("Could not extract any valid worker records. Please verify the Excel sheet columns (e.g. 'ID', 'Name', 'Department', 'Access Area') exist and contain non-empty values.");
          return;
        }

        let addedCount = 0;
        for (const rec of importedRecords) {
          const payload = {
            ...rec,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          await setDocument('accessCards', rec.staffId, payload);
          addedCount++;
        }

        alert(`Successfully imported and added ${addedCount} workers data!`);
        setShowBulkImport(false);
      } catch (err) {
        console.error(err);
        alert("Parsing failed. Please verify that the Excel document has correct spreadsheet layout.");
      }
    };
    reader.readAsBinaryString(file);
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (cards.length === 0) {
      alert("No data available to export.");
      return;
    }
    const dataForExport = filteredCards.map(c => ({
      'Staff ID': c.staffId,
      'Full Name': c.name,
      'Department': c.department || 'Operations',
      'Areas Approved': c.accessAreas?.join(', ') || 'None',
      'Status': c.status,
      'Access Type': c.accessType || 'General Access',
      'Site Code': c.site || 'MKS',
      'Supervisor': c.supervisor || 'MD JOY HOSSEN'
    }));

    exportToExcel(dataForExport, `MKS_Access_Cards_${format(new Date(), 'yyyyMMdd')}`);
  };

  // Export PDF Request Report
  const handleExportPDF = () => {
    if (filteredCards.length === 0) {
      alert("No matching workers available for print.");
      return;
    }

    const doc = new jsPDF();
    const brandName = config?.companyName || BRAND.name;
    const brandLogo = config?.logo || BRAND.logo;
    const supervisorName = config?.supervisorName || BRAND.supervisorName;
    const supervisorDesignation = config?.supervisorDesignation || 'Site Supervisor';

    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    const margin = 15;

    // Corporate style header block
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 42, 'F');

    try {
      doc.addImage(brandLogo, 'PNG', margin, 6, 30, 30);
    } catch (e) {
      doc.setFillColor(51, 65, 85);
      doc.rect(margin, 6, 30, 30, 'F');
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('MKS WORKING ACCESS REQUEST', pageWidth - margin, 18, { align: 'right' });

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('OFFICIAL SITE ACCESS AUTHORIZATION LIST', pageWidth - margin, 26, { align: 'right' });

    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(`REQUEST DATE: ${format(new Date(), 'dd/MM/yyyy HH:mm')} | SITE: MKS`, pageWidth - margin, 34, { align: 'right' });

    let currentY = 56;

    // General Summary block
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, currentY, pageWidth - (margin * 2), 24, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, currentY, pageWidth - (margin * 2), 24, 'S');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('SECURITY SUMMARY', margin + 5, currentY + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Total Staff Queried: ${filteredCards.length}`, margin + 5, currentY + 14);
    doc.text(`Active Authorization Cards: ${filteredCards.filter(c => c.status === 'ACTIVE').length}`, margin + 5, currentY + 19);

    doc.text(`Supervisor: ${supervisorName.toUpperCase()}`, pageWidth / 2, currentY + 14);
    doc.text(`Designation: ${supervisorDesignation.toUpperCase()}`, pageWidth / 2, currentY + 19);

    currentY += 34;

    // Staff Table
    autoTable(doc, {
      startY: currentY,
      head: [['#', 'STAFF ID', 'FULL NAME', 'DEPARTMENT', 'APPROVED ACCESS AREA', 'STATUS']],
      body: filteredCards.map((c, i) => [
        i + 1,
        c.staffId,
        c.name.toUpperCase(),
        (c.department || 'Operations').toUpperCase(),
        (c.accessAreas || []).join(', ') || 'GENERAL ACCESS',
        c.status.toUpperCase()
      ]),
      theme: 'grid',
      headStyles: { 
        fillColor: [15, 23, 42], 
        textColor: [255, 255, 255], 
        fontSize: 8,
        fontStyle: 'bold',
        cellPadding: 3
      },
      styles: { 
        fontSize: 8, 
        cellPadding: 3,
        valign: 'middle'
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 25 },
        2: { fontStyle: 'bold' },
        4: { cellWidth: 'auto' },
        5: { halign: 'center', fontStyle: 'bold', cellWidth: 25 }
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 5) {
          const val = data.cell.raw as string;
          if (val === 'ACTIVE') data.cell.styles.textColor = [5, 150, 105];
          if (val === 'BLOCKED') data.cell.styles.textColor = [225, 29, 72];
          if (val === 'INACTIVE') data.cell.styles.textColor = [100, 116, 139];
        }
      }
    });

    currentY = (doc as any).lastAutoTable.finalY + 15;

    // Signature Block - safety check
    if (currentY > pageHeight - 60) {
      doc.addPage();
      currentY = 20;
    }

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Prepared By (Site Supervisor):', margin, currentY);

    const signature = config?.signature;
    if (signature?.enabled && signature.image) {
      try {
        doc.addImage(signature.image, 'PNG', margin, currentY + 2, 40, 16);
      } catch (e) {}
    }

    doc.setFontSize(8);
    doc.text(supervisorName.toUpperCase(), margin, currentY + 25);
    doc.setFont('helvetica', 'normal');
    doc.text(supervisorDesignation.toUpperCase(), margin, currentY + 29);

    const clientX = pageWidth - margin - 80;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Verified & Approved By Client PIC:', clientX, currentY);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('Name: ____________________________', clientX, currentY + 12);
    doc.text('Signature: ________________________', clientX, currentY + 20);
    doc.text('Date & Stamp: _____________________', clientX, currentY + 28);

    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(`${brandName} • Operational Access Authorization PDF • Page 1`, pageWidth / 2, pageHeight - 10, { align: 'center' });

    doc.save(`MKS_WORKING_ACCESS_REQUEST_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`);
  };

  return (
    <div className="space-y-6">
      {/* Header section with clean cards summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-gray-100">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-gray-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-indigo-600" />
            ACCESS CARD NAME LIST
          </h1>
          <p className="text-xs text-gray-500 font-medium">
            Centralized master access card & security registry · Real-time synchronized across Phone, Laptop, and Browser
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cards.length > 0 && (
            <button
              id="reseed-force-btn"
              onClick={forceReseed}
              disabled={isSeeding}
              className="px-3 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${isSeeding ? 'animate-spin' : ''}`} />
              Sync Master List
            </button>
          )}
          <button
            id="bulk-import-toggle-btn"
            onClick={() => setShowBulkImport(true)}
            className="px-3 py-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 flex items-center gap-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Excel
          </button>
          <button
            id="export-excel-btn"
            onClick={handleExportExcel}
            className="px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            id="export-pdf-report-btn"
            onClick={handleExportPDF}
            className="px-3 py-2 text-xs font-bold text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded-xl flex items-center gap-1.5 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF Report
          </button>
          <button
            id="add-worker-manual-btn"
            onClick={handleOpenAdd}
            className="px-4 py-2 text-xs font-black text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            ADD ACCESS CARD
          </button>
        </div>
      </div>

      {/* Metrics Dashboard - Section 20 Professional Upgrade */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-gray-200/80 shadow-xs">
          <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Total Cards</p>
          <p className="text-2xl font-black text-gray-900 mt-0.5">{cards.length}</p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/20 shadow-xs">
          <p className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider">Active</p>
          <p className="text-2xl font-black text-emerald-600 mt-0.5">
            {cards.filter(c => c.status === 'ACTIVE').length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-gray-200/80 shadow-xs">
          <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Inactive</p>
          <p className="text-2xl font-black text-slate-700 mt-0.5">
            {cards.filter(c => c.status === 'INACTIVE' || c.status === 'DEACTIVATED').length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-amber-100 bg-amber-50/20 shadow-xs">
          <p className="text-[10px] text-amber-700 font-bold uppercase tracking-wider">Not Assigned</p>
          <p className="text-2xl font-black text-amber-600 mt-0.5">
            {cards.filter(c => !c.staffId || c.staffId.startsWith('UNASSIGNED') || (c as any).status === 'NOT_ASSIGNED').length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-rose-100 bg-rose-50/20 shadow-xs">
          <p className="text-[10px] text-rose-700 font-bold uppercase tracking-wider">Expired</p>
          <p className="text-2xl font-black text-rose-600 mt-0.5">
            {cards.filter(c => c.status === 'EXPIRED' || (c.expiryDate && new Date(c.expiryDate) < new Date())).length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-purple-100 bg-purple-50/20 shadow-xs">
          <p className="text-[10px] text-purple-700 font-bold uppercase tracking-wider">Returned</p>
          <p className="text-2xl font-black text-purple-600 mt-0.5">
            {cards.filter(c => c.status === 'RETURNED' || Boolean(c.returnDate)).length}
          </p>
        </div>
      </div>

      {/* Roster / Search / Filters bar */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              id="search-input"
              type="text"
              placeholder="Search by worker name, staff ID, card number, department, or position..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-200 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl text-xs transition-colors outline-hidden bg-white"
            />
          </div>
          
          <div className="flex items-center gap-2 flex-wrap">
            <select
              id="status-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold bg-white outline-hidden focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Statuses (ACTIVE, DEACTIVATED, BLOCKED, INACTIVE)</option>
              <option value="ACTIVE">ACTIVE only</option>
              <option value="DEACTIVATED">DEACTIVATED only</option>
              <option value="BLOCKED">BLOCKED only</option>
              <option value="INACTIVE">INACTIVE only</option>
            </select>

            <select
              id="area-filter-select"
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold bg-white outline-hidden focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Access Areas</option>
              {ACCESS_AREA_OPTIONS.map(area => (
                <option key={area} value={area}>{area}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Workers Authorization Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 space-y-2">
              <RefreshCcw className="w-8 h-8 text-indigo-500 animate-spin" />
              <p className="text-xs text-gray-500 font-bold">Connecting to central Access Card database...</p>
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <Users className="w-12 h-12 text-gray-300 mb-2" />
              <p className="text-gray-900 font-bold text-sm">No authorized workers found</p>
              <p className="text-gray-500 text-xs mt-1">Try resetting filters or sync the master default workers.</p>
              {cards.length === 0 && (
                <button
                  id="reseed-empty-btn"
                  onClick={forceReseed}
                  className="mt-4 px-4 py-2 text-xs font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition"
                >
                  Seed Default 16 Workers
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-[10px] uppercase tracking-wider font-extrabold text-gray-500">
                  <th className="py-3 px-4">Worker ID & Card No</th>
                  <th className="py-3 px-4">Employee Name</th>
                  <th className="py-3 px-4">Department & Position</th>
                  <th className="py-3 px-4">Approved Areas</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {filteredCards.map((card) => (
                  <tr key={card.staffId} className="hover:bg-gray-50/50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-gray-800">
                        {card.staffId}
                      </div>
                      <div className="text-[10px] font-mono text-indigo-600 font-semibold">
                        {card.cardNumber || card.accessCardId || `AC-${card.staffId}`}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div>
                        <p className="font-bold text-gray-900">{card.name}</p>
                        <p className="text-[10px] text-gray-400">
                          {card.company || 'Nettoyage Station / MKS'}
                        </p>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div>
                        <p className="font-semibold text-gray-700">{card.position || 'General Cleaner'}</p>
                        <p className="text-[10px] text-gray-400">{card.department || 'Operations'}</p>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1 max-w-sm">
                        {card.accessAreas && card.accessAreas.length > 0 ? (
                          card.accessAreas.slice(0, 3).map((area, idx) => (
                            <span 
                              key={idx} 
                              className="px-2 py-0.5 text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 rounded-md"
                            >
                              {area}
                            </span>
                          ))
                        ) : (
                          <span className="text-gray-400">None configured</span>
                        )}
                        {card.accessAreas && card.accessAreas.length > 3 && (
                          <span className="text-[9px] font-bold text-slate-400 px-1 py-0.5">
                            +{card.accessAreas.length - 3} more
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`inline-flex px-2.5 py-1 text-[10px] font-black rounded-full border leading-tight uppercase ${
                        card.status === 'ACTIVE' 
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                          : card.status === 'DEACTIVATED'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : card.status === 'BLOCKED'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-gray-50 text-gray-600 border-gray-200'
                      }`}>
                        {card.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {/* VIEW */}
                        <button
                          id={`view-card-${card.staffId}-btn`}
                          onClick={() => setViewingCard(card)}
                          title="View Access Card Slip"
                          className="p-1.5 text-xs text-gray-500 hover:text-indigo-600 bg-gray-50 hover:bg-gray-100 rounded-lg transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* DEACTIVATE / ACTIVATE TOGGLE */}
                        <button
                          id={`deactivate-card-${card.staffId}-btn`}
                          onClick={() => handleToggleDeactivate(card)}
                          title={card.status === 'DEACTIVATED' ? "Activate Card" : "Deactivate Card (Preserve History)"}
                          className={`p-1.5 text-xs rounded-lg transition ${
                            card.status === 'DEACTIVATED'
                              ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              : 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                          }`}
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </button>

                        {/* BLOCK / UNBLOCK */}
                        <button
                          id={`block-card-${card.staffId}-btn`}
                          onClick={() => handleToggleBlock(card)}
                          title={card.status === 'BLOCKED' ? "Unblock Access Card" : "Block Access Card"}
                          className={`p-1.5 text-xs rounded-lg transition ${
                            card.status === 'BLOCKED' 
                              ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              : 'text-rose-700 bg-rose-50 hover:bg-rose-100'
                          }`}
                        >
                          {card.status === 'BLOCKED' ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>

                        {/* EDIT */}
                        <button
                          id={`edit-card-${card.staffId}-btn`}
                          onClick={() => handleOpenEdit(card)}
                          title="Edit Card Details"
                          className="p-1.5 text-gray-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* DELETE */}
                        <button
                          id={`delete-card-${card.staffId}-btn`}
                          onClick={() => handleDeleteCard(card.staffId, card.name)}
                          title="Delete Access Configuration"
                          className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-rose-50/50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* --- ADD/EDIT ACCESS CARD MODAL --- */}
      <AnimatePresence>
        {showAddEditModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl border border-gray-150 max-w-xl w-full overflow-hidden"
            >
              <div className="p-5 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-gray-900">
                    {editingCard ? `Edit Access Card: ${editingCard.name}` : 'Add New Access Card'}
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Records are stored directly in the central cloud database.
                  </p>
                </div>
                <button
                  id="close-add-modal-btn"
                  onClick={() => setShowAddEditModal(false)}
                  className="p-1.5 text-gray-400 hover:text-gray-600 bg-gray-100 rounded-full transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCard} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Worker / Staff ID *</label>
                    <input
                      id="form-staff-id"
                      type="text"
                      value={formData.staffId}
                      onChange={(e) => setFormData({ ...formData, staffId: e.target.value })}
                      placeholder="e.g. 100630"
                      className={`w-full p-2.5 border rounded-xl text-xs bg-white outline-indigo-500 font-mono font-bold ${
                        formErrors.staffId ? 'border-red-400 focus:border-red-500' : 'border-gray-250 focus:border-indigo-500'
                      }`}
                    />
                    {formErrors.staffId && <p className="text-red-500 text-[10px] mt-0.5">{formErrors.staffId}</p>}
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Full Name *</label>
                    <input
                      id="form-worker-name"
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. SARDER WASIM"
                      className={`w-full p-2.5 border rounded-xl text-xs bg-white outline-indigo-500 font-bold ${
                        formErrors.name ? 'border-red-400 focus:border-red-500' : 'border-gray-250 focus:border-indigo-500'
                      }`}
                    />
                    {formErrors.name && <p className="text-red-500 text-[10px] mt-0.5">{formErrors.name}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Access Card ID / Number</label>
                    <input
                      id="form-card-num"
                      type="text"
                      value={formData.cardNumber || formData.accessCardId}
                      onChange={(e) => setFormData({ ...formData, cardNumber: e.target.value, accessCardId: e.target.value })}
                      placeholder="e.g. AC-100630"
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Employee Number</label>
                    <input
                      id="form-emp-num"
                      type="text"
                      value={formData.employeeNumber}
                      onChange={(e) => setFormData({ ...formData, employeeNumber: e.target.value })}
                      placeholder="e.g. EMP-100630"
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Department</label>
                    <input
                      id="form-worker-dept"
                      type="text"
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      placeholder="Operations"
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Company</label>
                    <input
                      id="form-worker-company"
                      type="text"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      placeholder="Nettoyage Station / MKS"
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Position / Designation</label>
                    <input
                      id="form-worker-pos"
                      type="text"
                      value={formData.position}
                      onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                      placeholder="General Cleaner"
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Access Card Status</label>
                    <select
                      id="form-worker-status"
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs bg-white font-bold"
                    >
                      <option value="ACTIVE">ACTIVE (Authorized Entry)</option>
                      <option value="DEACTIVATED">DEACTIVATED (Inactive Worker)</option>
                      <option value="BLOCKED">BLOCKED (Access Denied)</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Issue Date</label>
                    <input
                      type="date"
                      value={formData.issueDate}
                      onChange={(e) => setFormData({ ...formData, issueDate: e.target.value })}
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Return Date (if returned)</label>
                    <input
                      type="date"
                      value={formData.returnDate}
                      onChange={(e) => setFormData({ ...formData, returnDate: e.target.value })}
                      className="w-full p-2.5 border border-gray-250 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Remarks</label>
                  <input
                    type="text"
                    value={formData.remarks}
                    onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                    placeholder="e.g. Card replaced on Jan 2026, issued with lanyard"
                    className="w-full p-2.5 border border-gray-250 rounded-xl text-xs"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-bold text-gray-600 uppercase">Authorized Access Areas (Allow Multiple) *</label>
                    {formErrors.accessAreas && <span className="text-red-500 text-[10px] font-medium">{formErrors.accessAreas}</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-3 bg-gray-50 border border-gray-200 rounded-2xl max-h-36 overflow-y-auto">
                    {ACCESS_AREA_OPTIONS.map((area) => {
                      const selected = formData.accessAreas.includes(area);
                      return (
                        <button
                          key={area}
                          type="button"
                          id={`toggle-area-${area.replace(/\s+/g, '-')}-btn`}
                          onClick={() => handleToggleArea(area)}
                          className={`p-2 rounded-xl text-left text-[11px] font-bold flex items-center gap-1.5 border transition ${
                            selected 
                              ? 'bg-indigo-600 text-white border-indigo-600' 
                              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          {selected ? <CheckSquare className="w-3.5 h-3.5 shrink-0" /> : <Square className="w-3.5 h-3.5 text-gray-300 shrink-0" />}
                          <span className="truncate">{area}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                  <div>
                    {saveFeedback === 'SAVING' && (
                      <span className="text-xs font-bold text-indigo-600">SAVING TO CLOUD...</span>
                    )}
                    {saveFeedback === 'SUCCESS' && (
                      <span className="text-xs font-bold text-emerald-600">✓ SAVED SUCCESSFULLY</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddEditModal(false)}
                      className="px-4 py-2 text-xs font-bold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 text-xs font-black text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'SAVING...' : 'SAVE ACCESS CARD'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- BULK IMPORT EXCEL MODAL --- */}
      <AnimatePresence>
        {showBulkImport && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden border border-gray-150"
            >
              <div className="p-5 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-950 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-indigo-500" />
                  Import Workers from Excel
                </h3>
                <button
                  id="close-import-modal-btn"
                  onClick={() => setShowBulkImport(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 bg-gray-100 rounded-full transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <p className="text-sm text-gray-600 leading-relaxed text-left">
                  Upload an Excel Spreadsheet (`.xlsx` / `.xls`) to mass-provision logins and entry credentials.
                </p>

                <div className="p-3 bg-indigo-50/50 border border-indigo-100 rounded-lg">
                  <p className="text-xs font-semibold text-indigo-800 uppercase tracking-wide">Excel Header Requirements:</p>
                  <ul className="list-disc pl-4 text-xs text-indigo-700/80 mt-1 space-y-0.5 text-left">
                    <li><b>ID</b> or <b>Staff ID</b> (Unique Worker Identifier)</li>
                    <li><b>Name</b> or <b>Full Name</b> (Full text description)</li>
                    <li><b>Department</b> (e.g. Production, Admin, Catering) [Optional]</li>
                    <li><b>Access Area</b> (production, canteen, etc. split by commas) [Optional]</li>
                  </ul>
                </div>

                <div className="border-2 border-dashed border-gray-250 p-6 rounded-xl text-center hover:border-indigo-500/50 transition relative">
                  <input
                    type="file"
                    id="excel-file-uploader"
                    accept=".xlsx,.xls"
                    onChange={handleExcelImport}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <div className="space-y-1.5 flex flex-col items-center">
                    <FileSpreadsheet className="w-8 h-8 text-indigo-500" />
                    <p className="text-sm font-semibold text-gray-700">Click or Drag Excel file here</p>
                    <p className="text-xs text-gray-400">Works with standard worksheet grids</p>
                  </div>
                </div>

                <div className="text-right">
                  <button
                    id="cancel-import-btn"
                    onClick={() => setShowBulkImport(false)}
                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition"
                  >
                    Close Dialog
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- WORKER SLIP VIEW CARD MODAL --- */}
      <AnimatePresence>
        {viewingCard && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-xl shadow-xl max-w-sm w-full overflow-hidden border border-gray-150 relative text-left"
            >
              {/* Card Header design */}
              <div className="bg-indigo-950 text-white p-5 pb-8 relative">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-bold tracking-widest text-indigo-300 uppercase">MKS Access Card</h4>
                    <p className="text-[10px] text-indigo-400">Site: {viewingCard.site || 'MKS'}</p>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border border-current tracking-wide ${
                    viewingCard.status === 'ACTIVE' ? 'text-emerald-400' : 'text-red-400'
                  }`}>
                    {viewingCard.status}
                  </span>
                </div>
                
                <div className="mt-6">
                  <p className="text-xl font-bold tracking-tight text-white">{viewingCard.name}</p>
                  <p className="text-xs text-indigo-305 font-mono">STAFF ID: #{viewingCard.staffId}</p>
                </div>
              </div>

              {/* Card Details section */}
              <div className="p-5 bg-white space-y-4">
                <div className="space-y-1 bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Authorized Area Entitlements</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {viewingCard.accessAreas && viewingCard.accessAreas.length > 0 ? (
                      viewingCard.accessAreas.map((area, index) => (
                        <span key={index} className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-700 rounded-md border border-indigo-100">
                          {area}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-gray-400">No clearance configured</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Card Number</p>
                    <p className="font-mono font-bold text-indigo-700">
                      {viewingCard.cardNumber || viewingCard.accessCardId || `AC-${viewingCard.staffId}`}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Position</p>
                    <p className="font-semibold text-gray-800">{viewingCard.position || 'General Cleaner'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Department</p>
                    <p className="font-semibold text-gray-800">{viewingCard.department || 'Operations'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Company</p>
                    <p className="font-semibold text-gray-800">{viewingCard.company || 'Nettoyage Station / MKS'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Issue Date</p>
                    <p className="font-mono font-bold text-gray-700">{viewingCard.issueDate || 'N/A'}</p>
                  </div>
                  {viewingCard.returnDate && (
                    <div>
                      <p className="text-[10px] text-gray-400 font-bold uppercase">Return Date</p>
                      <p className="font-mono font-bold text-amber-700">{viewingCard.returnDate}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Supervisor</p>
                    <p className="font-semibold text-gray-800">{viewingCard.supervisor || 'MD JOY HOSSEN'}</p>
                  </div>
                </div>

                {viewingCard.remarks && (
                  <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                    <p className="text-[10px] text-gray-400 font-bold uppercase">Remarks</p>
                    <p className="text-gray-700 mt-0.5">{viewingCard.remarks}</p>
                  </div>
                )}

                <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-2">
                  <p className="text-[10px] text-gray-400 font-mono">ID: {viewingCard.staffId}</p>
                  <div className="flex gap-1.5">
                    <button
                      id="close-viewer-btn"
                      onClick={() => setViewingCard(null)}
                      className="px-3 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                    >
                      Dismiss
                    </button>
                    <button
                      id="print-individual-slip-btn"
                      onClick={handleExportPDF}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1 transition shadow-xs"
                    >
                      <Printer className="w-3 h-3" />
                      Print
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
