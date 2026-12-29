import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Loader2,
  Package,
  Plus,
  Search,
  X
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  InventoryCategory,
  InventoryItemRecord,
  MonthlyInventoryReportRecord,
  StockRequisitionRecord,
  StockRequisitionStatus,
  SystemConfig
} from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getCurrentTimeKL } from '../utils/timezone';
import { auth } from '../lib/firebase';

type InventoryTab = 'STOCK' | 'SR' | 'MONTHLY_REPORT';

const CATEGORIES: InventoryCategory[] = [
  'Chemical',
  'Consumable',
  'PPE',
  'Tool / Equipment',
  'Spare Part'
];

const SR_STATUSES: StockRequisitionStatus[] = [
  'PENDING',
  'APPROVED',
  'ORDERED',
  'PARTIAL',
  'RECEIVED',
  'CANCELLED'
];

export default function InternalInventoryView({ initialTab = 'STOCK' }: { initialTab?: InventoryTab }) {
  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [srs, setSrs] = useState<StockRequisitionRecord[]>([]);
  const [reports, setReports] = useState<MonthlyInventoryReportRecord[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => getSystemToday().slice(0, 7));
  const [saveBanner, setSaveBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  // Stock Item Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState<InventoryCategory>('Chemical');
  const [itemUnit, setItemUnit] = useState('Bottle / Litre');
  const [openingStock, setOpeningStock] = useState(0);
  const [stockReceived, setStockReceived] = useState(0);
  const [stockIssued, setStockIssued] = useState(0);
  const [minStockLevel, setMinStockLevel] = useState(2);
  const [discrepancyQty, setDiscrepancyQty] = useState(0);
  const [discrepancyNote, setDiscrepancyNote] = useState('');
  const [storageLocation, setStorageLocation] = useState('MKS Store Room');

  // SR Modal
  const [showSrModal, setShowSrModal] = useState(false);
  const [editingSr, setEditingSr] = useState<StockRequisitionRecord | null>(null);
  const [srNumber, setSrNumber] = useState('');
  const [srRequestDate, setSrRequestDate] = useState(() => getSystemToday());
  const [srRequiredDate, setSrRequiredDate] = useState(() => getSystemToday());
  const [srRequestedBy, setSrRequestedBy] = useState<string>(BRAND.supervisorName);
  const [srItemsSummary, setSrItemsSummary] = useState('');
  const [srStatus, setSrStatus] = useState<StockRequisitionStatus>('PENDING');
  const [srRemarks, setSrRemarks] = useState('');
  const [srSyncConfirm, setSrSyncConfirm] = useState<StockRequisitionRecord | null>(null);
  const [syncingCal, setSyncingCal] = useState(false);

  const today = getSystemToday();

  useEffect(() => {
    const unsubCfg = subscribeToConfig(setConfig);
    const unsubItems = subscribeToCollection('inventoryItems', (data) => {
      setItems((data as InventoryItemRecord[]).filter(i => !i.isArchived));
      setLoading(false);
    });
    const unsubSrs = subscribeToCollection('stockRequisitions', (data) => {
      setSrs(
        (data as StockRequisitionRecord[])
          .filter(s => !s.isArchived)
          .sort((a, b) => (b.requestDate || '').localeCompare(a.requestDate || ''))
      );
    });
    const unsubReports = subscribeToCollection('monthlyInventoryReports', (data) => {
      setReports(
        (data as MonthlyInventoryReportRecord[])
          .filter(r => !r.isArchived)
          .sort((a, b) => (b.reportMonth || '').localeCompare(a.reportMonth || ''))
      );
    });

    return () => {
      unsubCfg();
      unsubItems();
      unsubSrs();
      unsubReports();
    };
  }, []);

  const stockMetrics = useMemo(() => {
    const lowStock = items.filter(i => Number(i.closingBalance) <= Number(i.minStockLevel)).length;
    const discrepancies = items.filter(i => Number(i.discrepancyQty || 0) !== 0).length;
    const pendingSrs = srs.filter(s => !['RECEIVED', 'CANCELLED'].includes(s.status)).length;
    return { totalItems: items.length, lowStock, discrepancies, pendingSrs };
  }, [items, srs]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter(i => {
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      const isAlert = Number(i.closingBalance) <= Number(i.minStockLevel) || Number(i.discrepancyQty || 0) !== 0;
      if (onlyAlerts && !isAlert) return false;
      if (q && !`${i.itemCode} ${i.itemName} ${i.category} ${i.storageLocation || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, categoryFilter, onlyAlerts, searchTerm]);

  const openAddItem = () => {
    setEditingItem(null);
    setItemCode(`INV-${String(items.length + 1).padStart(3, '0')}`);
    setItemName('');
    setItemCategory('Chemical');
    setItemUnit('Bottle');
    setOpeningStock(0);
    setStockReceived(0);
    setStockIssued(0);
    setMinStockLevel(2);
    setDiscrepancyQty(0);
    setDiscrepancyNote('');
    setStorageLocation('MKS Store Room');
    setShowItemModal(true);
  };

  const openEditItem = (item: InventoryItemRecord) => {
    setEditingItem(item);
    setItemCode(item.itemCode);
    setItemName(item.itemName);
    setItemCategory(item.category);
    setItemUnit(item.unit);
    setOpeningStock(Number(item.openingStock || 0));
    setStockReceived(Number(item.stockReceived || 0));
    setStockIssued(Number(item.stockIssued || 0));
    setMinStockLevel(Number(item.minStockLevel || 0));
    setDiscrepancyQty(Number(item.discrepancyQty || 0));
    setDiscrepancyNote(item.discrepancyNote || '');
    setStorageLocation(item.storageLocation || 'MKS Store Room');
    setShowItemModal(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;

    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const closing = Math.max(0, Number(openingStock) + Number(stockReceived) - Number(stockIssued));
    const docId = editingItem?.id || `INV_${Date.now()}`;

    setSaveBanner({ state: 'SAVING', text: `Saving stock item ${itemName.trim()}...` });
    try {
      await saveDocumentVerified(
        'inventoryItems',
        docId,
        {
          id: docId,
          itemCode: itemCode.trim().toUpperCase(),
          itemName: itemName.trim(),
          category: itemCategory,
          unit: itemUnit.trim() || 'Unit',
          openingStock: Number(openingStock),
          stockReceived: Number(stockReceived),
          stockIssued: Number(stockIssued),
          closingBalance: closing,
          minStockLevel: Number(minStockLevel),
          discrepancyQty: Number(discrepancyQty || 0),
          discrepancyNote: discrepancyNote.trim(),
          storageLocation: storageLocation.trim(),
          lastUpdatedDate: today,
          businessDate: today,
          isArchived: false,
          createdBy: editingItem?.createdBy || actor,
          createdAt: editingItem?.createdAt || serverTimestamp()
        },
        {
          module: 'Internal Inventory',
          action: editingItem ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${itemCode.trim()} ${itemName.trim()} (Closing: ${closing})`
        }
      );
      setShowItemModal(false);
      setSaveBanner({ state: 'SAVED', text: `Stock balance updated for ${itemName.trim()}.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to save inventory item.' });
    }
  };

  const openAddSr = () => {
    setEditingSr(null);
    setSrNumber(`SR-${today.slice(0, 4)}-${String(srs.length + 1).padStart(4, '0')}`);
    setSrRequestDate(today);
    setSrRequiredDate(today);
    setSrRequestedBy(config?.supervisorName || BRAND.supervisorName);
    setSrItemsSummary('');
    setSrStatus('PENDING');
    setSrRemarks('');
    setShowSrModal(true);
  };

  const openEditSr = (sr: StockRequisitionRecord) => {
    setEditingSr(sr);
    setSrNumber(sr.srNumber);
    setSrRequestDate(sr.requestDate);
    setSrRequiredDate(sr.requiredDate || sr.requestDate);
    setSrRequestedBy(sr.requestedBy);
    setSrItemsSummary(sr.itemsSummary);
    setSrStatus(sr.status);
    setSrRemarks(sr.remarks || '');
    setShowSrModal(true);
  };

  const handleSaveSr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!srItemsSummary.trim()) return;
    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const docId = editingSr?.id || `SR_${Date.now()}`;

    setSaveBanner({ state: 'SAVING', text: `Saving ${srNumber}...` });
    try {
      await saveDocumentVerified(
        'stockRequisitions',
        docId,
        {
          id: docId,
          srNumber: srNumber.trim().toUpperCase(),
          requestDate: srRequestDate,
          requiredDate: srRequiredDate,
          requestedBy: srRequestedBy.trim() || actor,
          itemsSummary: srItemsSummary.trim(),
          itemLines: editingSr?.itemLines || [],
          status: srStatus,
          remarks: srRemarks.trim(),
          receivedDate: srStatus === 'RECEIVED' ? today : editingSr?.receivedDate || '',
          businessDate: srRequestDate,
          isArchived: false,
          createdBy: editingSr?.createdBy || actor,
          createdAt: editingSr?.createdAt || serverTimestamp()
        },
        {
          module: 'SR / Stock Requisition',
          action: editingSr ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${srNumber} (${srStatus}): ${srItemsSummary.slice(0, 60)}`
        }
      );

      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `SR::${docId}`,
          title: `SR Stock Update [${srNumber.trim().toUpperCase()}]: ${srItemsSummary.trim().slice(0, 45)}`,
          description: `Status: ${srStatus} · Requested by ${srRequestedBy}`,
          category: 'SR Update',
          portal: 'INTERNAL',
          sourceModule: 'Inventory & SR',
          sourceRecordId: docId,
          sourceRoute: '/internal-inventory',
          location: 'MKS Store Room',
          assignedPerson: srRequestedBy.trim() || actor,
          startDate: srRequiredDate || srRequestDate || today,
          startTime: '15:00',
          endTime: '15:30',
          recurrence: 'NONE',
          reminderMinutesBefore: 60,
          status: srStatus === 'RECEIVED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowSrModal(false);
      setSaveBanner({ state: 'SAVED', text: `${srNumber} saved.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to save SR.' });
    }
  };

  const handleGenerateMonthlyReport = async () => {
    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const rows = items.map(i => ({
      itemCode: i.itemCode,
      itemName: i.itemName,
      category: i.category,
      unit: i.unit,
      openingStock: Number(i.openingStock || 0),
      stockReceived: Number(i.stockReceived || 0),
      stockIssued: Number(i.stockIssued || 0),
      closingBalance: Number(i.closingBalance || 0),
      minStockLevel: Number(i.minStockLevel || 0),
      discrepancyQty: Number(i.discrepancyQty || 0),
      isLowStock: Number(i.closingBalance || 0) <= Number(i.minStockLevel || 0)
    }));

    const reportId = `MINV_${selectedMonth}_${Date.now()}`;
    const reportObj: MonthlyInventoryReportRecord = {
      id: reportId,
      reportMonth: selectedMonth,
      generatedDate: today,
      generatedBy: actor,
      totalItems: rows.length,
      totalOpeningQty: rows.reduce((s, r) => s + r.openingStock, 0),
      totalReceivedQty: rows.reduce((s, r) => s + r.stockReceived, 0),
      totalIssuedQty: rows.reduce((s, r) => s + r.stockIssued, 0),
      totalClosingQty: rows.reduce((s, r) => s + r.closingBalance, 0),
      lowStockCount: rows.filter(r => r.isLowStock).length,
      discrepancyCount: rows.filter(r => r.discrepancyQty !== 0).length,
      rows,
      isArchived: false
    };

    setSaveBanner({ state: 'SAVING', text: `Archiving Monthly Inventory Report for ${selectedMonth}...` });
    try {
      await saveDocumentVerified('monthlyInventoryReports', reportId, {
        ...reportObj,
        businessDate: today,
        createdBy: actor,
        createdAt: serverTimestamp()
      }, {
        module: 'Monthly Inventory Report',
        action: 'CREATE',
        user: actor,
        details: `Generated Monthly Inventory Report for ${selectedMonth} (${rows.length} items)`
      });
      setSaveBanner({ state: 'SAVED', text: `Monthly Inventory Report archived for ${selectedMonth}.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Could not generate monthly report.' });
    }
  };

  const exportInventoryPdf = (report?: MonthlyInventoryReportRecord) => {
    const targetRows = report
      ? report.rows
      : items.map(i => ({
          itemCode: i.itemCode,
          itemName: i.itemName,
          category: i.category,
          unit: i.unit,
          openingStock: i.openingStock,
          stockReceived: i.stockReceived,
          stockIssued: i.stockIssued,
          closingBalance: i.closingBalance,
          minStockLevel: i.minStockLevel,
          discrepancyQty: i.discrepancyQty || 0,
          isLowStock: i.closingBalance <= i.minStockLevel
        }));

    const doc = new jsPDF('p', 'mm', 'a4');
    const logo = getNettoyageLogo();
    if (logo) {
      try {
        doc.addImage(logo, 'PNG', 14, 10, 40, 11);
      } catch {
        // Ignore logo error
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('NETTOYAGE STATION — MONTHLY INVENTORY REPORT', 58, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Site: MKS Instruments, Batu Kawan  |  Period: ${report?.reportMonth || selectedMonth}  |  Generated: ${today}`, 58, 22);

    autoTable(doc, {
      startY: 28,
      head: [['Code', 'Item Name', 'Category', 'Unit', 'Opening', 'Received', 'Issued', 'Closing', 'Min', 'Status']],
      body: targetRows.map(r => [
        r.itemCode,
        r.itemName,
        r.category,
        r.unit,
        r.openingStock,
        r.stockReceived,
        r.stockIssued,
        r.closingBalance,
        r.minStockLevel,
        r.isLowStock ? 'LOW STOCK' : r.discrepancyQty !== 0 ? `VAR (${r.discrepancyQty})` : 'OK'
      ]),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [11, 64, 104], textColor: 255 }
    });
    doc.save(`Nettoyage_Inventory_${report?.reportMonth || selectedMonth}.pdf`);
  };

  const exportInventoryExcel = (report?: MonthlyInventoryReportRecord) => {
    const targetRows = report ? report.rows : items;
    const sheetData = targetRows.map((r: any) => ({
      Code: r.itemCode,
      'Item Name': r.itemName,
      Category: r.category,
      Unit: r.unit,
      Opening: r.openingStock,
      Received: r.stockReceived,
      Issued: r.stockIssued,
      Closing: r.closingBalance,
      'Min Threshold': r.minStockLevel,
      Discrepancy: r.discrepancyQty || 0
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), 'Inventory');
    XLSX.writeFile(wb, `Nettoyage_Inventory_${report?.reportMonth || selectedMonth}.xlsx`);
  };

  const handleConfirmSrCalendarSync = async () => {
    if (!srSyncConfirm) return;
    setSyncingCal(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `SR::${srSyncConfirm.id}`,
          title: `SR Stock Update [${srSyncConfirm.srNumber}]: ${srSyncConfirm.itemsSummary.slice(0, 45)}`,
          description: `Status: ${srSyncConfirm.status} · Remarks: ${srSyncConfirm.remarks || '-'}`,
          category: 'SR Update',
          portal: 'INTERNAL',
          sourceModule: 'Inventory & SR',
          sourceRecordId: srSyncConfirm.id,
          sourceRoute: '/internal-inventory',
          location: 'MKS Store Room',
          assignedPerson: srSyncConfirm.requestedBy,
          startDate: srSyncConfirm.requiredDate || srSyncConfirm.requestDate || today,
          startTime: '15:00',
          endTime: '15:30',
          recurrence: 'NONE',
          reminderMinutesBefore: 60,
          status: srSyncConfirm.status === 'RECEIVED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: BRAND.supervisorName }
      );
      setSaveBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text: res.syncStatus === 'SYNCED' ? `${srSyncConfirm.srNumber} synced to Google Calendar.` : res.syncError || 'Sync failed.'
      });
      setSrSyncConfirm(null);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Sync error.' });
    } finally {
      setSyncingCal(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Internal Nettoyage Station · Chemicals, PPE, SR & Stock Control
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Internal Inventory, SR & Monthly Report
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Live stock balances, stock discrepancy detection, SR tracking, and archived monthly inventory reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportInventoryPdf()}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            onClick={() => exportInventoryExcel()}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>
          <button
            onClick={activeTab === 'SR' ? openAddSr : openAddItem}
            className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{activeTab === 'SR' ? 'New SR Request' : 'Add Stock Item'}</span>
          </button>
        </div>
      </header>

      {saveBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            saveBanner.state === 'SAVED'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : saveBanner.state === 'SAVING'
              ? 'bg-blue-50 border-blue-200 text-blue-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{saveBanner.state}: {saveBanner.text}</span>
          <button onClick={() => setSaveBanner(null)} className="p-1"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <p className="text-xs font-semibold text-slate-500">Tracked Items</p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-0.5">{stockMetrics.totalItems}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${stockMetrics.lowStock > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'}`}>
          <p className="text-xs font-semibold text-rose-700">Low Stock Alerts</p>
          <p className="text-2xl font-black font-mono tabular-nums text-rose-800 mt-0.5">{stockMetrics.lowStock}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${stockMetrics.discrepancies > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
          <p className="text-xs font-semibold text-amber-800">Stock Discrepancies</p>
          <p className="text-2xl font-black font-mono tabular-nums text-amber-900 mt-0.5">{stockMetrics.discrepancies}</p>
        </div>
        <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200">
          <p className="text-xs font-semibold text-blue-800">Active SR Requests</p>
          <p className="text-2xl font-black font-mono tabular-nums text-blue-900 mt-0.5">{stockMetrics.pendingSrs}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs">
        {[
          { id: 'STOCK', label: `Stock Balance (${items.length})`, icon: Package },
          { id: 'SR', label: `SR / Requisitions (${srs.length})`, icon: ClipboardList },
          { id: 'MONTHLY_REPORT', label: `Monthly Report Archive (${reports.length})`, icon: Archive }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as InventoryTab)}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              activeTab === t.id ? 'bg-[#0B4068] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'STOCK' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search item code, chemical, PPE, or location..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              onClick={() => setOnlyAlerts(v => !v)}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border ${
                onlyAlerts ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Alerts Only ({stockMetrics.lowStock + stockMetrics.discrepancies})
            </button>
          </div>

          {loading ? (
            <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
              <Package className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No inventory items recorded yet</p>
              <button onClick={openAddItem} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
                Add Stock Item
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="p-4">Code & Item</th>
                      <th className="p-4">Category</th>
                      <th className="p-4 text-right">Opening</th>
                      <th className="p-4 text-right">Received</th>
                      <th className="p-4 text-right">Issued</th>
                      <th className="p-4 text-right">Closing</th>
                      <th className="p-4">Health</th>
                      <th className="p-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredItems.map(item => {
                      const low = Number(item.closingBalance) <= Number(item.minStockLevel);
                      const hasVar = Number(item.discrepancyQty || 0) !== 0;
                      return (
                        <tr key={item.id} className={low ? 'bg-rose-50/40' : 'hover:bg-slate-50/60'}>
                          <td className="p-4">
                            <span className="font-mono font-black text-slate-900">{item.itemCode}</span>
                            <div className="font-bold text-slate-800">{item.itemName}</div>
                            <div className="text-[10px] text-slate-400">{item.unit} · {item.storageLocation}</div>
                          </td>
                          <td className="p-4 font-semibold text-slate-700">{item.category}</td>
                          <td className="p-4 text-right font-mono tabular-nums">{item.openingStock}</td>
                          <td className="p-4 text-right font-mono tabular-nums text-emerald-700">+{item.stockReceived}</td>
                          <td className="p-4 text-right font-mono tabular-nums text-amber-700">-{item.stockIssued}</td>
                          <td className="p-4 text-right font-mono tabular-nums font-black text-slate-900">{item.closingBalance}</td>
                          <td className="p-4">
                            <div className="flex flex-wrap gap-1">
                              {low ? (
                                <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black">LOW STOCK</span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">OK</span>
                              )}
                              {hasVar && (
                                <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                                  VAR: {item.discrepancyQty}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4 text-right">
                            <button
                              onClick={() => openEditItem(item)}
                              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold"
                            >
                              Update Stock
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'SR' && (
        <div className="space-y-3">
          {srs.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No Stock Requisitions (SR) logged yet</p>
              <button onClick={openAddSr} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
                Create SR Entry
              </button>
            </div>
          ) : (
            srs.map(sr => (
              <div key={sr.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-black text-slate-900">{sr.srNumber}</span>
                    <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                      sr.status === 'RECEIVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}>
                      {sr.status}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{sr.itemsSummary}</p>
                  <p className="text-xs text-slate-500">
                    Requested: <span className="font-mono">{sr.requestDate}</span> · Required: <span className="font-mono">{sr.requiredDate || '-'}</span> · By: {sr.requestedBy}
                  </p>
                  {sr.remarks && <p className="text-xs text-slate-600">{sr.remarks}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setSrSyncConfirm(sr)}
                    className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                    <span>Sync Calendar</span>
                  </button>
                  <button
                    onClick={() => openEditSr(sr)}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'MONTHLY_REPORT' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">Generate & Preserve Monthly Inventory Archive</h3>
              <p className="text-xs text-slate-500">Snapshots opening, received, issued, closing balance & low stock items permanently for the month.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              />
              <button
                onClick={handleGenerateMonthlyReport}
                className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold whitespace-nowrap"
              >
                Snapshot & Save Month
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {reports.map(r => (
              <div key={r.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black text-slate-900">{r.reportMonth}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                      ARCHIVED SNAPSHOT
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {r.totalItems} Items · Opening: {r.totalOpeningQty} · Received: {r.totalReceivedQty} · Issued: {r.totalIssuedQty} · Closing: {r.totalClosingQty} · Low Stock: {r.lowStockCount}
                  </p>
                  <p className="text-[11px] text-slate-400">Generated {r.generatedDate} by {r.generatedBy}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => exportInventoryPdf(r)}
                    className="px-3.5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
                  >
                    PDF
                  </button>
                  <button
                    onClick={() => exportInventoryExcel(r)}
                    className="px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
                  >
                    Excel
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stock Item Modal */}
      {showItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveItem} className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">{editingItem ? 'Update Stock Balance' : 'Add Inventory Item'}</h3>
              <button type="button" onClick={() => setShowItemModal(false)} className="p-2 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5 text-slate-500" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Item Code</label>
                <input type="text" value={itemCode} onChange={(e) => setItemCode(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" required />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Category</label>
                <select value={itemCategory} onChange={(e) => setItemCategory(e.target.value as InventoryCategory)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Item Name *</label>
                <input type="text" value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="e.g. Multipurpose Cleaner" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" required />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Unit</label>
                <input type="text" value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Opening</label>
                <input type="number" min={0} value={openingStock} onChange={(e) => setOpeningStock(Number(e.target.value))} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Received</label>
                <input type="number" min={0} value={stockReceived} onChange={(e) => setStockReceived(Number(e.target.value))} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Issued</label>
                <input type="number" min={0} value={stockIssued} onChange={(e) => setStockIssued(Number(e.target.value))} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Min Level</label>
                <input type="number" min={0} value={minStockLevel} onChange={(e) => setMinStockLevel(Number(e.target.value))} className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Discrepancy Qty (if any)</label>
                <input type="number" value={discrepancyQty} onChange={(e) => setDiscrepancyQty(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Storage Location</label>
                <input type="text" value={storageLocation} onChange={(e) => setStorageLocation(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Discrepancy Note</label>
              <input type="text" value={discrepancyNote} onChange={(e) => setDiscrepancyNote(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowItemModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Stock</button>
            </div>
          </form>
        </div>
      )}

      {/* SR Modal */}
      {showSrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveSr} className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">{editingSr ? `Edit ${editingSr.srNumber}` : 'New Stock Requisition (SR)'}</h3>
              <button type="button" onClick={() => setShowSrModal(false)} className="p-2 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">SR Number *</label>
                <input type="text" value={srNumber} onChange={(e) => setSrNumber(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" required />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                <select value={srStatus} onChange={(e) => setSrStatus(e.target.value as StockRequisitionStatus)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  {SR_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Request Date</label>
                <input type="date" value={srRequestDate} onChange={(e) => setSrRequestDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Required Date</label>
                <input type="date" value={srRequiredDate} onChange={(e) => setSrRequiredDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Requested Items Summary *</label>
              <textarea rows={2} value={srItemsSummary} onChange={(e) => setSrItemsSummary(e.target.value)} placeholder="e.g. 5x Floor Chemical, 10x Jumbo Roll Tissue, 2x Safety Boots" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Remarks / Quantity Discrepancy</label>
              <input type="text" value={srRemarks} onChange={(e) => setSrRemarks(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSrModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save SR</button>
            </div>
          </form>
        </div>
      )}

      {srSyncConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar SR Sync</h3>
            <p className="text-xs text-slate-600">
              Sync SR reminder <strong>{srSyncConfirm.srNumber}</strong> ({srSyncConfirm.requiredDate || srSyncConfirm.requestDate}) to Google Calendar?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSrSyncConfirm(null)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button disabled={syncingCal} onClick={handleConfirmSrCalendarSync} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
                {syncingCal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
