import React, { useState, useEffect, useRef } from 'react';
import { 
  Plus, 
  Trash2, 
  Download, 
  Printer, 
  Share2, 
  Send, 
  Search, 
  Settings as SettingsIcon, 
  History, 
  FileText, 
  Check, 
  Edit3, 
  Upload, 
  X, 
  FileSpreadsheet, 
  ChevronDown, 
  Calendar, 
  User, 
  MapPin, 
  Activity, 
  Clock,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { format } from 'date-fns';
import SignatureCanvas from 'react-signature-canvas';
import * as XLSX from 'xlsx';

import { 
  subscribeToCollection, 
  subscribeToDocument, 
  setDocument, 
  addDocument, 
  deleteDocument,
  toDate, 
  serverTimestamp 
} from '../services/db';
import { generateNettoyageServiceCard } from '../services/pdfService';
import { BRAND } from '../constants/brand';

interface CardRow {
  date: string;
  job: string;
  clientRemark: string;
  clientSignature: string; // Base64
}

interface ServiceCard {
  id?: string;
  cardNo: string;
  jobsite: string;
  supervisorName: string;
  supervisorSignature: string; // Base64
  location: string;
  cleaningTask: string;
  frequency: string;
  companyName: string;
  companyLogo: string; // Base64 or Text
  companyStamp: string; // Base64
  rows: CardRow[];
  createdAt: any;
}

interface ServiceCardConfig {
  companyName: string;
  companyLogo: string;
  jobsite: string;
  supervisorName: string;
  supervisorSignature: string;
  companyStamp: string;
  frequencies: string[];
  tasks: string[];
  locations: string[];
  prefix: string;
  jobs: string[];
}

const DEFAULT_CONFIG: ServiceCardConfig = {
  companyName: 'NETTOYAGE STATION',
  companyLogo: BRAND.logo,
  jobsite: 'MKS INSTRUMENT',
  supervisorName: 'MD JOY HOSSEN',
  supervisorSignature: '',
  companyStamp: '',
  frequencies: ['Daily', 'Weekly', 'Monthly', 'Weekend', 'Ad-Hoc'],
  tasks: [
    'Weekend Deep Cleaning',
    'Daily Cleaning',
    'Glass Cleaning',
    'High Dusting',
    'Scrubbing',
    'Polishing',
    'Deep Cleaning',
    'Carpet Cleaning',
    'Toilet Cleaning',
    'Machine Cleaning'
  ],
  locations: ['Canteen Area', 'Production Floor', 'Office Areas', 'Toilet A', 'Toilet B', 'External Area', 'Server Room'],
  prefix: 'SC',
  jobs: [
    'Weekend Deep Cleaning',
    'Daily Cleaning',
    'Glass Cleaning',
    'High Dusting',
    'Scrubbing',
    'Polishing',
    'Deep Cleaning',
    'Carpet Cleaning',
    'Toilet Cleaning',
    'Machine Cleaning',
    'Other'
  ]
};

interface ServiceCardViewProps {
  initialData?: {
    name?: string;
    area?: string;
    location?: string;
    frequency?: string;
    dueDate?: string;
    completedDate?: string;
  } | null;
}

export default function ServiceCardView({ initialData }: ServiceCardViewProps = {}) {
  // Navigation tabs
  const [activeSubTab, setActiveSubTab] = useState<'new' | 'history' | 'settings'>('new');

  // Configuration
  const [config, setConfig] = useState<ServiceCardConfig>(DEFAULT_CONFIG);
  const [loadingConfig, setLoadingConfig] = useState(true);

  // History / Saved cards
  const [cards, setCards] = useState<ServiceCard[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCard, setSelectedCard] = useState<ServiceCard | null>(null);

  // New Service Card Form State
  const [location, setLocation] = useState(initialData?.location || (initialData?.area ? `${initialData.area} - ${initialData.location || ''}` : ''));
  const [cleaningTask, setCleaningTask] = useState(initialData?.name || '');
  const [frequency, setFrequency] = useState(initialData?.frequency || 'Weekend');
  const [cardNo, setCardNo] = useState('');
  const [rows, setRows] = useState<CardRow[]>([
    { 
      date: initialData?.completedDate?.split(' ')[0] || initialData?.dueDate || format(new Date(), 'yyyy-MM-dd'), 
      job: initialData?.name || 'Weekend Deep Cleaning', 
      clientRemark: 'SATISFACTORY', 
      clientSignature: '' 
    }
  ]);

  // Modal drawing states
  const [signingRowIndex, setSigningRowIndex] = useState<number | null>(null);
  const [signingSupervisor, setSigningSupervisor] = useState(false);
  const [drawingStamp, setDrawingStamp] = useState(false);

  // Refs for Signature pads
  const rowSigPadRef = useRef<SignatureCanvas | null>(null);
  const supSigPadRef = useRef<SignatureCanvas | null>(null);

  useEffect(() => {
    if (initialData) {
      if (initialData.location || initialData.area) {
        setLocation(initialData.location ? (initialData.area && !initialData.location.includes(initialData.area) ? `${initialData.area} - ${initialData.location}` : initialData.location) : (initialData.area || ''));
      }
      if (initialData.name) setCleaningTask(initialData.name);
      if (initialData.frequency) setFrequency(initialData.frequency);
      setRows([
        { 
          date: initialData.completedDate?.split(' ')[0] || initialData.dueDate || format(new Date(), 'yyyy-MM-dd'), 
          job: initialData.name || 'Periodic Deep Cleaning', 
          clientRemark: 'SATISFACTORY', 
          clientSignature: '' 
        }
      ]);
      setActiveSubTab('new');
    }
  }, [initialData]);

  // Subscribe to Config & Cards from Firestore
  useEffect(() => {
    const unsubConfig = subscribeToDocument('serviceCardConfigs', 'service_card_config', (data) => {
      if (data) {
        setConfig({
          ...DEFAULT_CONFIG,
          ...data
        } as ServiceCardConfig);
      } else {
        // Create initial default config document if not present
        setDocument('serviceCardConfigs', 'service_card_config', DEFAULT_CONFIG);
        setConfig(DEFAULT_CONFIG);
      }
      setLoadingConfig(false);
    }, (error) => {
      console.warn("Failed to subscribe to serviceCardConfigs:", error);
      setConfig(DEFAULT_CONFIG);
      setLoadingConfig(false);
    });

    const unsubCards = subscribeToCollection('serviceCards', (data) => {
      // Sort by createdAt desc
      const sorted = (data as ServiceCard[]).sort((a, b) => {
        const timeA = a.createdAt ? toDate(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? toDate(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });
      setCards(sorted);
      setLoadingCards(false);
    }, (error) => {
      console.warn("Failed to subscribe to serviceCards:", error);
      setLoadingCards(false);
    });

    return () => {
      unsubConfig();
      unsubCards();
    };
  }, []);

  // Update default states when config loads
  useEffect(() => {
    if (config) {
      setLocation(config.locations[0] || '');
      setCleaningTask(config.tasks[0] || '');
      setFrequency(config.frequencies[0] || 'Weekend');
    }
  }, [config]);

  // Generate non-duplicating card number automatically
  useEffect(() => {
    if (!config) return;
    const currentYear = new Date().getFullYear();
    const prefix = config.prefix || 'SC';
    let highestNum = 0;

    cards.forEach((c) => {
      if (c.cardNo && c.cardNo.startsWith(`${prefix}-${currentYear}-`)) {
        const parts = c.cardNo.split('-');
        const num = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(num) && num > highestNum) {
          highestNum = num;
        }
      }
    });

    const nextNum = highestNum + 1;
    const formattedNo = `${prefix}-${currentYear}-${String(nextNum).padStart(4, '0')}`;
    setCardNo(formattedNo);
  }, [cards, config, activeSubTab]);

  // Handle row mutations
  const handleAddRow = () => {
    setRows([
      ...rows,
      { 
        date: format(new Date(), 'yyyy-MM-dd'), 
        job: config.jobs[0] || 'Weekend Deep Cleaning', 
        clientRemark: 'SATISFACTORY', 
        clientSignature: '' 
      }
    ]);
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length === 1) return; // Keep at least one row
    const updated = [...rows];
    updated.splice(index, 1);
    setRows(updated);
  };

  const handleUpdateRow = (index: number, field: keyof CardRow, value: string) => {
    const updated = [...rows];
    updated[index] = {
      ...updated[index],
      [field]: value
    };
    setRows(updated);
  };

  // Base64 file loaders
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, field: 'companyLogo' | 'supervisorSignature' | 'companyStamp') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      
      // Update config
      const updatedConfig = { ...config, [field]: base64String };
      setConfig(updatedConfig);
      setDocument('serviceCardConfigs', 'service_card_config', updatedConfig);
    };
    reader.readAsDataURL(file);
  };

  // Save Signature pad drawings
  const saveRowSignature = () => {
    if (rowSigPadRef.current && signingRowIndex !== null) {
      if (rowSigPadRef.current.isEmpty()) return;
      const dataUrl = rowSigPadRef.current.getTrimmedCanvas().toDataURL('image/png');
      handleUpdateRow(signingRowIndex, 'clientSignature', dataUrl);
      setSigningRowIndex(null);
    }
  };

  const saveSupervisorSignature = () => {
    if (supSigPadRef.current) {
      if (supSigPadRef.current.isEmpty()) return;
      const dataUrl = supSigPadRef.current.getTrimmedCanvas().toDataURL('image/png');
      const updatedConfig = { ...config, supervisorSignature: dataUrl };
      setConfig(updatedConfig);
      setDocument('serviceCardConfigs', 'service_card_config', updatedConfig);
      setSigningSupervisor(false);
    }
  };

  // Save service card to history and generate PDF
  const handleSaveAndGenerate = async () => {
    if (!location) {
      alert('Please select or specify a location.');
      return;
    }

    const newCard: ServiceCard = {
      cardNo,
      jobsite: config.jobsite || 'MKS INSTRUMENT',
      supervisorName: config.supervisorName || 'MD JOY HOSSEN',
      supervisorSignature: config.supervisorSignature,
      location,
      cleaningTask,
      frequency,
      companyName: config.companyName || 'NETTOYAGE STATION',
      companyLogo: config.companyLogo || BRAND.logo,
      companyStamp: config.companyStamp,
      rows,
      createdAt: serverTimestamp()
    };

    try {
      // Save to Firestore
      await addDocument('serviceCards', newCard);
      
      // Generate print PDF
      generateNettoyageServiceCard(newCard);

      // Reset form table
      setRows([
        { date: format(new Date(), 'yyyy-MM-dd'), job: config.jobs[0] || 'Weekend Deep Cleaning', clientRemark: 'SATISFACTORY', clientSignature: '' }
      ]);
      
      // Navigate to history tab
      setActiveSubTab('history');
    } catch (e) {
      console.error('Error saving Service Card:', e);
      alert('Failed to save service card to database, but generating PDF file now.');
      generateNettoyageServiceCard(newCard);
    }
  };

  // Delete card from history
  const handleDeleteCard = async (id: string) => {
    if (confirm('Are you sure you want to delete this Service Card from history? This cannot be undone.')) {
      try {
        await deleteDocument('serviceCards', id);
        if (selectedCard?.id === id) {
          setSelectedCard(null);
        }
      } catch (e) {
        console.error('Error deleting card:', e);
      }
    }
  };

  // Export to Excel Spreadsheet (using xlsx)
  const handleExportToExcel = (card: ServiceCard) => {
    const data = card.rows.map((row, idx) => ({
      'No': idx + 1,
      'Date / Tarikh': row.date,
      'Job Description / Scope': row.job,
      'Client Remark / Catatan': row.clientRemark,
      'Verification Status': row.clientSignature ? 'Signed' : 'Pending Signature'
    }));

    const metaData = [
      ['Service Card Details', ''],
      ['Service Card No', card.cardNo],
      ['Jobsite', card.jobsite],
      ['Location', card.location],
      ['Cleaning Task', card.cleaningTask],
      ['Frequency', card.frequency],
      ['Supervisor in Charge', card.supervisorName],
      ['Generated Date', card.createdAt ? format(toDate(card.createdAt), 'dd MMM yyyy HH:mm') : format(new Date(), 'dd MMM yyyy HH:mm')],
      ['', '']
    ];

    const wb = XLSX.utils.book_new();
    const wsMeta = XLSX.utils.aoa_to_sheet(metaData);
    const wsRows = XLSX.utils.json_to_sheet(data);

    // Style and append sheets
    XLSX.utils.book_append_sheet(wb, wsMeta, 'Card Overview');
    XLSX.utils.book_append_sheet(wb, wsRows, 'Task Completion Rows');

    XLSX.writeFile(wb, `${card.cardNo}_ServiceCard_Record.xlsx`);
  };

  // WhatsApp share generator
  const handleShareWhatsApp = (card: ServiceCard) => {
    const dateFormatted = card.createdAt ? format(toDate(card.createdAt), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy');
    const text = `*Nettoyage Station - Service Card Completed*%0A` +
                 `----------------------------------------%0A` +
                 `*Card No:* ${card.cardNo}%0A` +
                 `*Jobsite:* ${card.jobsite}%0A` +
                 `*Location:* ${card.location}%0A` +
                 `*Cleaning Task:* ${card.cleaningTask}%0A` +
                 `*Frequency:* ${card.frequency}%0A` +
                 `*Supervisor:* ${card.supervisorName}%0A` +
                 `*Completed Rows:* ${card.rows.length}%0A` +
                 `*Verification Date:* ${dateFormatted}%0A` +
                 `----------------------------------------%0A` +
                 `*Status:* Successfully Verified & Signed by client.`;

    const url = `https://wa.me/?text=${text}`;
    window.open(url, '_blank');
  };

  // Native share handler
  const handleShareNative = async (card: ServiceCard) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Service Card ${card.cardNo}`,
          text: `Service Card Completed for ${card.jobsite} - ${card.location} by ${card.supervisorName}`,
          url: window.location.href
        });
      } catch (err) {
        console.log('Error sharing:', err);
      }
    } else {
      // Fallback: Copy summary to clipboard
      const textSummary = `Service Card Details:\nCard No: ${card.cardNo}\nJobsite: ${card.jobsite}\nLocation: ${card.location}\nCompleted Rows: ${card.rows.length}`;
      navigator.clipboard.writeText(textSummary);
      alert('Card summary copied to clipboard!');
    }
  };

  // Print trigger
  const handlePrintCard = (card: ServiceCard) => {
    generateNettoyageServiceCard(card);
  };

  // Filter history
  const filteredCards = cards.filter((c) => {
    const query = searchQuery.toLowerCase();
    const dateFormatted = c.createdAt ? format(toDate(c.createdAt), 'dd/MM/yyyy').toLowerCase() : '';
    
    return (
      c.cardNo?.toLowerCase().includes(query) ||
      c.location?.toLowerCase().includes(query) ||
      c.cleaningTask?.toLowerCase().includes(query) ||
      c.supervisorName?.toLowerCase().includes(query) ||
      c.jobsite?.toLowerCase().includes(query) ||
      dateFormatted.includes(query) ||
      c.rows.some(r => r.job.toLowerCase().includes(query) || r.clientRemark.toLowerCase().includes(query))
    );
  });

  return (
    <div className="space-y-6">
      {/* Sub Header Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-2">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <FileText className="w-6 h-6 text-slate-700" />
            Service Cards
          </h2>
          <p className="text-xs text-slate-500 font-mono mt-0.5 uppercase tracking-wider">
            Kad Perkhidmatan • Nettoyage Station Management System
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => { setActiveSubTab('new'); setSelectedCard(null); }}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold text-xs transition-all ${
              activeSubTab === 'new' && !selectedCard
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            New Card
          </button>
          <button
            onClick={() => { setActiveSubTab('history'); setSelectedCard(null); }}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold text-xs transition-all ${
              activeSubTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History ({cards.length})
          </button>
          <button
            onClick={() => { setActiveSubTab('settings'); setSelectedCard(null); }}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold text-xs transition-all ${
              activeSubTab === 'settings'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <SettingsIcon className="w-3.5 h-3.5" />
            Settings
          </button>
        </div>
      </div>

      {loadingConfig || loadingCards ? (
        <div className="flex flex-col items-center justify-center p-20 bg-white rounded-3xl border border-slate-100 shadow-sm">
          <div className="w-10 h-10 border-4 border-slate-800 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-400 text-xs font-mono mt-4 uppercase tracking-wider">Loading System Parameters...</p>
        </div>
      ) : (
        <>
          {/* TAB 1: NEW CARD FORM / VIEWER */}
          {activeSubTab === 'new' && !selectedCard && (
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
              {/* Left Column: Interactive Form Controls */}
              <div className="xl:col-span-1 space-y-5 bg-slate-50 p-5 rounded-2xl border border-slate-200">
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="font-bold text-sm text-slate-700 uppercase tracking-wide">Card Controller</h3>
                  <p className="text-xs text-slate-500 mt-1">Configure general metadata parameters</p>
                </div>

                <div className="space-y-4">
                  {/* Card No (auto generated, but editable) */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Service Card Number</label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-slate-800"
                      value={cardNo}
                      onChange={(e) => setCardNo(e.target.value)}
                    />
                  </div>

                  {/* Jobsite (Autofilled & disabled here, editable in settings) */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Jobsite (Tapak Kerja)</label>
                    <input
                      type="text"
                      disabled
                      className="w-full px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-500 cursor-not-allowed font-medium"
                      value={config.jobsite}
                    />
                    <p className="text-[9px] text-slate-400 italic">Configure in Settings</p>
                  </div>

                  {/* Supervisor (Autofilled & disabled here, editable in settings) */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Supervisor in Charge</label>
                    <input
                      type="text"
                      disabled
                      className="w-full px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-500 cursor-not-allowed font-medium"
                      value={config.supervisorName}
                    />
                    <p className="text-[9px] text-slate-400 italic">Configure in Settings</p>
                  </div>

                  {/* Location Dropdown */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Location (Lokasi) *</label>
                    <div className="relative">
                      <select
                        className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-slate-800"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                      >
                        {config.locations.map((loc) => (
                          <option key={loc} value={loc}>{loc}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>

                  {/* Cleaning Task */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Cleaning Task (Tugasan) *</label>
                    <div className="relative">
                      <select
                        className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-slate-800"
                        value={cleaningTask}
                        onChange={(e) => setCleaningTask(e.target.value)}
                      >
                        {config.tasks.map((tsk) => (
                          <option key={tsk} value={tsk}>{tsk}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>

                  {/* Frequency */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-slate-400">Frequency (Kekerapan) *</label>
                    <div className="relative">
                      <select
                        className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:border-slate-800"
                        value={frequency}
                        onChange={(e) => setFrequency(e.target.value)}
                      >
                        {config.frequencies.map((freq) => (
                          <option key={freq} value={freq}>{freq}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Supervisor Signature Status */}
                <div className="pt-4 border-t border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-black uppercase text-slate-400">Supervisor E-Sign</span>
                    <button 
                      onClick={() => setSigningSupervisor(true)}
                      className="text-[9px] font-bold text-slate-800 hover:underline flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" />
                      Draw/Replace
                    </button>
                  </div>
                  {config.supervisorSignature ? (
                    <div className="p-2 bg-white rounded-lg border border-slate-200 flex justify-center">
                      <img src={config.supervisorSignature} alt="Supervisor Signature" className="max-h-12 object-contain" />
                    </div>
                  ) : (
                    <div className="p-4 bg-amber-50 rounded-lg border border-dashed border-amber-200 text-center">
                      <p className="text-[10px] font-medium text-amber-700">No Signature set. Click "Draw/Replace" to configure supervisor signature.</p>
                    </div>
                  )}
                </div>

                {/* Company Stamp Status */}
                <div className="pt-2 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-black uppercase text-slate-400">Company Stamp</span>
                    <button 
                      type="button"
                      onClick={() => {
                        const svgStamp = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
                          <circle cx="100" cy="100" r="90" fill="none" stroke="#0B4068" stroke-width="4"/>
                          <circle cx="100" cy="100" r="82" fill="none" stroke="#0B4068" stroke-width="1.5" stroke-dasharray="4,4"/>
                          <text x="100" y="55" font-family="sans-serif" font-size="11" font-weight="bold" fill="#0B4068" text-anchor="middle">NETTOYAGE STATION</text>
                          <text x="100" y="100" font-family="sans-serif" font-size="14" font-weight="900" fill="#0B4068" text-anchor="middle">VERIFIED AUDIT</text>
                          <text x="100" y="125" font-family="sans-serif" font-size="10" font-weight="bold" fill="#0B4068" text-anchor="middle">CLEANING SOW</text>
                          <text x="100" y="155" font-family="sans-serif" font-size="9" fill="#0B4068" text-anchor="middle">ISO 9001 COMPLIANT</text>
                        </svg>`;
                        const stampData = `data:image/svg+xml;utf8,${encodeURIComponent(svgStamp)}`;
                        const updated = { ...config, companyStamp: stampData };
                        setConfig(updated);
                        setDocument('serviceCardConfigs', 'service_card_config', updated);
                      }}
                      className="text-[9px] font-bold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Generate Official Stamp
                    </button>
                  </div>
                  {config.companyStamp ? (
                    <div className="p-2 bg-white rounded-lg border border-slate-200 flex justify-center relative group">
                      <img src={config.companyStamp} alt="Company Stamp" className="max-h-12 object-contain" />
                      <button 
                        onClick={() => {
                          const updated = { ...config, companyStamp: '' };
                          setConfig(updated);
                          setDocument('serviceCardConfigs', 'service_card_config', updated);
                        }}
                        className="absolute top-1 right-1 bg-rose-50 p-1 text-rose-600 rounded-md hover:bg-rose-100 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-[9px] text-slate-400 italic">Optional. Upload PNG stamp with transparent background.</p>
                  )}
                </div>

                <button
                  onClick={handleSaveAndGenerate}
                  className="w-full bg-slate-900 text-white font-bold py-3 px-4 rounded-xl text-xs uppercase tracking-wider hover:bg-slate-800 hover:shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  Save & Generate PDF
                </button>
              </div>

              {/* Right Column: Dynamic Document Live Preview */}
              <div className="xl:col-span-3 bg-white p-6 md:p-12 rounded-2xl border border-slate-200 shadow-xl max-w-4xl mx-auto w-full font-sans text-black">
                {/* 1. CENTERED LOGO AT THE TOP */}
                <div className="flex flex-col items-center justify-center pb-4">
                  {config.companyLogo ? (
                    <img src={config.companyLogo} alt={config.companyName} className="h-14 md:h-16 object-contain" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="text-xl md:text-2xl font-black tracking-wider uppercase">{config.companyName || 'NETTOYAGE STATION'}</span>
                  )}
                </div>

                {/* 2. LOGO DIVIDER LINE */}
                <hr className="border-t border-black w-full" />

                {/* 3. SERVICE CARD TITLES (Centered) */}
                <div className="text-center mt-4">
                  <h1 className="text-lg md:text-xl font-bold tracking-wider text-black">SERVICE CARD</h1>
                  <h2 className="text-xs md:text-sm font-bold text-black mt-0.5 tracking-wide">( KAD PERKHIDMATAN )</h2>
                </div>

                {/* 4. BILINGUAL INSTRUCTION MESSAGE */}
                <div className="mt-5 text-left text-[11px] md:text-xs text-black space-y-0.5">
                  <p className="font-semibold text-slate-900">Please verify and acknowledge that the cleaning tasks have been satisfactorily completed : -</p>
                  <p className="italic text-slate-500">Sila sahkan bahawa kerja pembersihan telah dilaksanakan dengan sempurna : -</p>
                </div>

                {/* 5. METADATA FIELDS GRID (Bilingual labels, Colons, Underlined values) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-5 mt-6 text-xs text-black">
                  {/* Left Column */}
                  <div className="space-y-4">
                    {/* Jobsite */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Jobsite</p>
                        <p className="text-[10px] text-slate-500 italic">Tapak Kerja</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {config.jobsite}
                      </div>
                    </div>
                    {/* Cleaning Task */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Cleaning Task</p>
                        <p className="text-[10px] text-slate-500 italic">Kerja Pembersihan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {cleaningTask}
                      </div>
                    </div>
                    {/* Supervisor In Charge */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Supervisor In Charge</p>
                        <p className="text-[10px] text-slate-500 italic">Penyelia Bertugas</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {config.supervisorName}
                      </div>
                    </div>
                  </div>

                  {/* Right Column */}
                  <div className="space-y-4">
                    {/* Location */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Location</p>
                        <p className="text-[10px] text-slate-500 italic">Lokasi</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {location}
                      </div>
                    </div>
                    {/* Frequency */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Frequency</p>
                        <p className="text-[10px] text-slate-500 italic">Kekerapan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {frequency}
                      </div>
                    </div>
                    {/* Service Card No */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Service Card No</p>
                        <p className="text-[10px] text-slate-500 italic">No Kad Perkhidmatan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-mono font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {cardNo}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6. GRID TABLE OF ENTRIES */}
                <div className="mt-8 overflow-x-auto">
                  <table className="w-full border-collapse border-2 border-black text-xs text-left">
                    <thead>
                      <tr className="bg-white text-black font-bold uppercase border-b-2 border-black text-[9px] md:text-[10px]">
                        <th className="border border-black px-3 py-2 text-center w-28">
                          <div>Date</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Tarikh</div>
                        </th>
                        <th className="border border-black px-3 py-2">
                          <div>Job</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Kerja</div>
                        </th>
                        <th className="border border-black px-3 py-2">
                          <div>Client's Remark</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Catatan Pelanggan</div>
                        </th>
                        <th className="border border-black px-3 py-2 text-center w-48">
                          <div>Signature & Company Stamp</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Tandatangan & Cop Syarikat</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={index} className="border-b border-black hover:bg-slate-50/50 group">
                          {/* Date Field */}
                          <td className="border border-black p-2 text-center">
                            <input
                              type="date"
                              className="w-full text-center bg-transparent border-0 p-0 focus:ring-0 focus:outline-none font-mono font-bold text-slate-900"
                              value={row.date}
                              onChange={(e) => handleUpdateRow(index, 'date', e.target.value)}
                            />
                          </td>

                          {/* Job Description Dropdown */}
                          <td className="border border-black p-2">
                            <select
                              className="w-full bg-transparent border-0 p-0 focus:ring-0 focus:outline-none font-bold text-slate-900"
                              value={row.job}
                              onChange={(e) => handleUpdateRow(index, 'job', e.target.value)}
                            >
                              {config.jobs.map((jb) => (
                                <option key={jb} value={jb}>{jb}</option>
                              ))}
                            </select>
                          </td>

                          {/* Client Remark Free Text */}
                          <td className="border border-black p-2">
                            <input
                              type="text"
                              placeholder="e.g. SATISFACTORY"
                              className="w-full bg-transparent border-0 p-0 focus:ring-0 focus:outline-none text-slate-800"
                              value={row.clientRemark}
                              onChange={(e) => handleUpdateRow(index, 'clientRemark', e.target.value)}
                            />
                          </td>

                          {/* Interactive Signaturepad Box */}
                          <td className="border border-black p-2 text-center align-middle relative">
                            <div className="flex flex-col items-center justify-center gap-1 min-h-[45px]">
                              {row.clientSignature ? (
                                <div className="relative group/sig inline-block">
                                  <img 
                                    src={row.clientSignature} 
                                    alt="Client Signature" 
                                    className="max-h-12 max-w-[130px] object-contain mx-auto" 
                                  />
                                  <button
                                    onClick={() => handleUpdateRow(index, 'clientSignature', '')}
                                    className="absolute -top-1 -right-1 bg-rose-50 text-rose-500 p-0.5 rounded border border-rose-200 hover:bg-rose-100"
                                    title="Remove Signature"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setSigningRowIndex(index)}
                                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold border border-slate-200 transition-colors flex items-center gap-1 mx-auto"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Sign directly
                                </button>
                              )}
                            </div>

                            {/* Row Delete floating button */}
                            {rows.length > 1 && (
                              <button
                                onClick={() => handleRemoveRow(index)}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-500 p-1.5 rounded-lg transition-all"
                                title="Delete row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Add Row Button */}
                <button
                  onClick={handleAddRow}
                  className="mt-4 px-4 py-2 border-2 border-dashed border-slate-200 hover:border-slate-800 text-slate-600 hover:text-slate-900 rounded-xl text-xs font-bold transition-all flex items-center gap-1 w-full justify-center"
                >
                  <Plus className="w-4 h-4" />
                  Add Row (Sila Tambah Baris)
                </button>

                {/* 7. EXACT PAPER TEMPLATE FOOTER CODE */}
                <div className="mt-12 pt-4 border-t border-slate-200 flex justify-between text-xs text-black font-mono">
                  <p className="font-bold">F-31(1)</p>
                  <p className="font-bold">Eff. Date: 24.04.24</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: HISTORICAL SAVED CARDS LIST */}
          {activeSubTab === 'history' && !selectedCard && (
            <div className="space-y-4">
              {/* Filter & Search Panel */}
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Search service cards by location, date (dd/mm/yyyy), supervisor, job, remark, card number..."
                  className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-0 focus:outline-none focus:border-slate-800 text-sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* Grid of cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredCards.map((card) => (
                  <div 
                    key={card.id} 
                    className="bg-white rounded-[32px] border border-slate-100 overflow-hidden flex flex-col hover:border-slate-900/20 hover:shadow-lg transition-all group"
                  >
                    <div className="bg-slate-900 p-6 text-white relative flex flex-col justify-between h-36">
                      <div className="flex justify-between items-start">
                        <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-black px-3 py-1.5 rounded-full uppercase tracking-widest border border-emerald-500/30 font-mono">
                          {card.cardNo}
                        </span>
                        <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button 
                            onClick={() => setSelectedCard(card)}
                            className="bg-white/10 hover:bg-white/20 p-2 rounded-xl text-white transition-colors"
                            title="View / Edit Card Details"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleDeleteCard(card.id!)}
                            className="bg-rose-500/20 hover:bg-rose-500/30 p-2 rounded-xl text-rose-400 transition-colors"
                            title="Delete Service Card Record"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center gap-1.5 text-slate-400">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span className="text-[10px] uppercase font-bold tracking-wider">{card.location}</span>
                        </div>
                        <h4 className="font-bold text-base mt-1 truncate">{card.cleaningTask}</h4>
                      </div>
                    </div>

                    <div className="p-6 space-y-4 flex-1 flex flex-col justify-between">
                      <div className="space-y-3.5 text-xs">
                        <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                          <span className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Jobsite</span>
                          <span className="font-bold text-slate-700">{card.jobsite}</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                          <span className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Supervisor</span>
                          <span className="font-bold text-slate-700">{card.supervisorName}</span>
                        </div>
                        <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                          <span className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Frequency</span>
                          <span className="font-bold text-slate-700">{card.frequency}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400 font-bold uppercase tracking-wider text-[9px]">Dates Logged</span>
                          <span className="font-mono text-slate-600 font-bold">
                            {card.rows.length} rows completed
                          </span>
                        </div>
                      </div>

                      {/* Export Action Strip */}
                      <div className="grid grid-cols-4 gap-2 pt-2">
                        <button
                          onClick={() => generateNettoyageServiceCard(card)}
                          className="flex items-center justify-center p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl transition-all border border-slate-100"
                          title="Download PDF Document"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleExportToExcel(card)}
                          className="flex items-center justify-center p-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl transition-all border border-emerald-100"
                          title="Export to Excel Spreadsheet"
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handlePrintCard(card)}
                          className="flex items-center justify-center p-2.5 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl transition-all border border-sky-100"
                          title="Print Document"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleShareWhatsApp(card)}
                          className="flex items-center justify-center p-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl transition-all border border-emerald-100"
                          title="Share via WhatsApp"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {filteredCards.length === 0 && (
                  <div className="col-span-full text-center py-24 bg-white rounded-3xl border border-dashed border-slate-200 shadow-sm space-y-3">
                    <p className="text-slate-400 font-medium">No Service Card records match your current criteria.</p>
                    <button 
                      onClick={() => setSearchQuery('')}
                      className="px-4 py-2 text-xs font-bold text-slate-800 hover:underline"
                    >
                      Clear search filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* HISTORICAL DETAILED VIEWER */}
          {selectedCard && (
            <div className="space-y-6">
              {/* Back strip */}
              <div className="flex items-center justify-between">
                <button
                  onClick={() => setSelectedCard(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all"
                >
                  ← Back to History
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => generateNettoyageServiceCard(selectedCard)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800"
                  >
                    <Download className="w-4 h-4" />
                    PDF
                  </button>
                  <button
                    onClick={() => handleExportToExcel(selectedCard)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Excel
                  </button>
                  <button
                    onClick={() => handlePrintCard(selectedCard)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-sky-600 text-white rounded-xl text-xs font-bold hover:bg-sky-700"
                  >
                    <Printer className="w-4 h-4" />
                    Print
                  </button>
                  <button
                    onClick={() => handleShareWhatsApp(selectedCard)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500 text-white rounded-xl text-xs font-bold hover:bg-emerald-600"
                  >
                    <Send className="w-4 h-4" />
                    WhatsApp
                  </button>
                  <button
                    onClick={() => handleShareNative(selectedCard)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-200"
                  >
                    <Share2 className="w-4 h-4" />
                    Share
                  </button>
                </div>
              </div>

              {/* Preview canvas */}
              <div className="bg-white p-6 md:p-12 rounded-2xl border border-slate-200 shadow-xl max-w-4xl mx-auto w-full font-sans text-black">
                {/* 1. CENTERED LOGO AT THE TOP */}
                <div className="flex flex-col items-center justify-center pb-4">
                  {selectedCard.companyLogo ? (
                    <img src={selectedCard.companyLogo} alt={selectedCard.companyName} className="h-14 md:h-16 object-contain" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="text-xl md:text-2xl font-black tracking-wider uppercase">{selectedCard.companyName || 'NETTOYAGE STATION'}</span>
                  )}
                </div>

                {/* 2. LOGO DIVIDER LINE */}
                <hr className="border-t border-black w-full" />

                {/* 3. SERVICE CARD TITLES (Centered) */}
                <div className="text-center mt-4">
                  <h1 className="text-lg md:text-xl font-bold tracking-wider text-black">SERVICE CARD</h1>
                  <h2 className="text-xs md:text-sm font-bold text-black mt-0.5 tracking-wide">( KAD PERKHIDMATAN )</h2>
                </div>

                {/* 4. BILINGUAL INSTRUCTION MESSAGE */}
                <div className="mt-5 text-left text-[11px] md:text-xs text-black space-y-0.5">
                  <p className="font-semibold text-slate-900">Please verify and acknowledge that the cleaning tasks have been satisfactorily completed : -</p>
                  <p className="italic text-slate-500">Sila sahkan bahawa kerja pembersihan telah dilaksanakan dengan sempurna : -</p>
                </div>

                {/* 5. METADATA FIELDS GRID (Bilingual labels, Colons, Underlined values) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-5 mt-6 text-xs text-black">
                  {/* Left Column */}
                  <div className="space-y-4">
                    {/* Jobsite */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Jobsite</p>
                        <p className="text-[10px] text-slate-500 italic">Tapak Kerja</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.jobsite}
                      </div>
                    </div>
                    {/* Cleaning Task */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Cleaning Task</p>
                        <p className="text-[10px] text-slate-500 italic">Kerja Pembersihan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.cleaningTask}
                      </div>
                    </div>
                    {/* Supervisor In Charge */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Supervisor In Charge</p>
                        <p className="text-[10px] text-slate-500 italic">Penyelia Bertugas</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.supervisorName}
                      </div>
                    </div>
                  </div>

                  {/* Right Column */}
                  <div className="space-y-4">
                    {/* Location */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Location</p>
                        <p className="text-[10px] text-slate-500 italic">Lokasi</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.location}
                      </div>
                    </div>
                    {/* Frequency */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Frequency</p>
                        <p className="text-[10px] text-slate-500 italic">Kekerapan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.frequency}
                      </div>
                    </div>
                    {/* Service Card No */}
                    <div className="flex items-end">
                      <div className="w-28 shrink-0">
                        <p className="font-bold">Service Card No</p>
                        <p className="text-[10px] text-slate-500 italic">No Kad Perkhidmatan</p>
                      </div>
                      <span className="font-bold mr-2">:</span>
                      <div className="flex-1 border-b border-black font-mono font-bold text-xs uppercase px-1 min-h-[22px] flex items-center">
                        {selectedCard.cardNo}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6. GRID TABLE OF ENTRIES */}
                <div className="mt-8 overflow-x-auto">
                  <table className="w-full border-collapse border-2 border-black text-xs text-left">
                    <thead>
                      <tr className="bg-white text-black font-bold uppercase border-b-2 border-black text-[9px] md:text-[10px]">
                        <th className="border border-black px-3 py-2 text-center w-28">
                          <div>Date</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Tarikh</div>
                        </th>
                        <th className="border border-black px-3 py-2">
                          <div>Job</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Kerja</div>
                        </th>
                        <th className="border border-black px-3 py-2">
                          <div>Client's Remark</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Catatan Pelanggan</div>
                        </th>
                        <th className="border border-black px-3 py-2 text-center w-48">
                          <div>Signature & Company Stamp</div>
                          <div className="text-[8px] text-slate-500 font-normal lowercase italic">Tandatangan & Cop Syarikat</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCard.rows.map((row, index) => (
                        <tr key={index} className="border-b border-black">
                          <td className="border border-black p-3 text-center font-mono font-bold text-slate-900">
                            {row.date}
                          </td>
                          <td className="border border-black p-3 font-bold text-slate-900">
                            {row.job}
                          </td>
                          <td className="border border-black p-3 text-slate-800 font-medium">
                            {row.clientRemark}
                          </td>
                          <td className="border border-black p-3 text-center align-middle">
                            {row.clientSignature ? (
                              <img 
                                src={row.clientSignature} 
                                alt="Client Signature" 
                                className="max-h-12 max-w-[130px] object-contain mx-auto" 
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className="text-slate-400 italic text-[10px]">Unsigned</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 7. EXACT PAPER TEMPLATE FOOTER CODE */}
                <div className="mt-12 pt-4 border-t border-slate-200 flex justify-between text-xs text-black font-mono">
                  <p className="font-bold">F-31(1)</p>
                  <p className="font-bold">Eff. Date: 24.04.24</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SETTINGS EDITOR */}
          {activeSubTab === 'settings' && (
            <div className="bg-white p-6 md:p-8 rounded-[32px] border border-slate-200 shadow-sm max-w-3xl mx-auto space-y-8 text-slate-800">
              <div className="border-b border-slate-200 pb-4">
                <h3 className="text-lg font-bold text-slate-900">Nettoyage Station Parameter Controls</h3>
                <p className="text-xs text-slate-500">Edit company information, locations, frequencies, jobs, and supervisor credentials</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Company Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Company Name</label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-slate-800"
                    value={config.companyName}
                    onChange={(e) => {
                      const updated = { ...config, companyName: e.target.value };
                      setConfig(updated);
                      setDocument('serviceCardConfigs', 'service_card_config', updated);
                    }}
                  />
                </div>

                {/* Jobsite */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Jobsite (Tapak Kerja)</label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-slate-800"
                    value={config.jobsite}
                    onChange={(e) => {
                      const updated = { ...config, jobsite: e.target.value };
                      setConfig(updated);
                      setDocument('serviceCardConfigs', 'service_card_config', updated);
                    }}
                  />
                </div>

                {/* Supervisor Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Supervisor Name</label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-slate-800"
                    value={config.supervisorName}
                    onChange={(e) => {
                      const updated = { ...config, supervisorName: e.target.value };
                      setConfig(updated);
                      setDocument('serviceCardConfigs', 'service_card_config', updated);
                    }}
                  />
                </div>

                {/* Service Card Prefix */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Service Card Prefix</label>
                  <input
                    type="text"
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-slate-800 font-mono uppercase font-bold"
                    value={config.prefix}
                    onChange={(e) => {
                      const updated = { ...config, prefix: e.target.value.toUpperCase() };
                      setConfig(updated);
                      setDocument('serviceCardConfigs', 'service_card_config', updated);
                    }}
                  />
                </div>
              </div>

              {/* Company Logo Upload */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <h4 className="font-bold text-sm text-slate-800">Company Logo Banner</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">Upload a clean transparent square company banner/logo</p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-white rounded-lg border border-slate-200 flex items-center justify-center overflow-hidden">
                    <img src={config.companyLogo || BRAND.logo} alt="Logo preview" className="w-full h-full object-contain" />
                  </div>
                  <p className="text-xs text-slate-500 font-medium">Synchronized with corporate system branding.</p>
                </div>
              </div>

              {/* List Management (Locations, Tasks, Frequencies, Jobs) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-slate-200">
                {/* Locations list */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Locations List</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-2 border border-slate-100 p-2 rounded-xl bg-slate-50/50">
                    {config.locations.map((loc, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100 text-xs font-medium">
                        <span>{loc}</span>
                        <button
                          onClick={() => {
                            const list = [...config.locations];
                            list.splice(idx, 1);
                            const updated = { ...config, locations: list };
                            setConfig(updated);
                            setDocument('serviceCardConfigs', 'service_card_config', updated);
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    const input = (e.target as any).elements.newLoc;
                    if (!input.value.trim()) return;
                    const list = [...config.locations, input.value.trim()];
                    const updated = { ...config, locations: list };
                    setConfig(updated);
                    setDocument('serviceCardConfigs', 'service_card_config', updated);
                    input.value = '';
                  }} className="flex gap-1.5">
                    <input
                      name="newLoc"
                      type="text"
                      placeholder="Add Location..."
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none"
                    />
                    <button type="submit" className="px-3 bg-slate-900 text-white rounded-lg text-xs font-bold">+</button>
                  </form>
                </div>

                {/* Tasks list */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Tasks List</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-2 border border-slate-100 p-2 rounded-xl bg-slate-50/50">
                    {config.tasks.map((tsk, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100 text-xs font-medium">
                        <span className="truncate pr-4">{tsk}</span>
                        <button
                          onClick={() => {
                            const list = [...config.tasks];
                            list.splice(idx, 1);
                            const updated = { ...config, tasks: list };
                            setConfig(updated);
                            setDocument('serviceCardConfigs', 'service_card_config', updated);
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    const input = (e.target as any).elements.newTsk;
                    if (!input.value.trim()) return;
                    const list = [...config.tasks, input.value.trim()];
                    const updated = { ...config, tasks: list };
                    setConfig(updated);
                    setDocument('serviceCardConfigs', 'service_card_config', updated);
                    input.value = '';
                  }} className="flex gap-1.5">
                    <input
                      name="newTsk"
                      type="text"
                      placeholder="Add Cleaning Task..."
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none"
                    />
                    <button type="submit" className="px-3 bg-slate-900 text-white rounded-lg text-xs font-bold">+</button>
                  </form>
                </div>

                {/* Job Types (Table Dropdown List) */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Job Types Dropdown List</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-2 border border-slate-100 p-2 rounded-xl bg-slate-50/50">
                    {config.jobs.map((jb, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100 text-xs font-medium">
                        <span>{jb}</span>
                        <button
                          onClick={() => {
                            const list = [...config.jobs];
                            list.splice(idx, 1);
                            const updated = { ...config, jobs: list };
                            setConfig(updated);
                            setDocument('serviceCardConfigs', 'service_card_config', updated);
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    const input = (e.target as any).elements.newJb;
                    if (!input.value.trim()) return;
                    const list = [...config.jobs, input.value.trim()];
                    const updated = { ...config, jobs: list };
                    setConfig(updated);
                    setDocument('serviceCardConfigs', 'service_card_config', updated);
                    input.value = '';
                  }} className="flex gap-1.5">
                    <input
                      name="newJb"
                      type="text"
                      placeholder="Add Job Type..."
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none"
                    />
                    <button type="submit" className="px-3 bg-slate-900 text-white rounded-lg text-xs font-bold">+</button>
                  </form>
                </div>

                {/* Frequencies list */}
                <div className="space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500">Frequencies List</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-2 border border-slate-100 p-2 rounded-xl bg-slate-50/50">
                    {config.frequencies.map((freq, idx) => (
                      <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100 text-xs font-medium">
                        <span>{freq}</span>
                        <button
                          onClick={() => {
                            const list = [...config.frequencies];
                            list.splice(idx, 1);
                            const updated = { ...config, frequencies: list };
                            setConfig(updated);
                            setDocument('serviceCardConfigs', 'service_card_config', updated);
                          }}
                          className="text-rose-500 hover:text-rose-700 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    const input = (e.target as any).elements.newFreq;
                    if (!input.value.trim()) return;
                    const list = [...config.frequencies, input.value.trim()];
                    const updated = { ...config, frequencies: list };
                    setConfig(updated);
                    setDocument('serviceCardConfigs', 'service_card_config', updated);
                    input.value = '';
                  }} className="flex gap-1.5">
                    <input
                      name="newFreq"
                      type="text"
                      placeholder="Add Frequency..."
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none"
                    />
                    <button type="submit" className="px-3 bg-slate-900 text-white rounded-lg text-xs font-bold">+</button>
                  </form>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL 1: CLIENT ROW SIGNATURE DRAWER */}
      {signingRowIndex !== null && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-100 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div>
                <h4 className="font-bold text-slate-800 text-sm uppercase">Client Electronic Verification Signature</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Please sign with finger, stylus, or stylus touch inside the box</p>
              </div>
              <button 
                onClick={() => setSigningRowIndex(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl overflow-hidden touch-none relative">
              <SignatureCanvas
                ref={(ref) => { rowSigPadRef.current = ref; }}
                penColor="#000000"
                canvasProps={{
                  className: "w-full h-48 cursor-crosshair",
                  style: { width: '100%', height: '192px' }
                }}
              />
            </div>

            <div className="flex justify-between items-center pt-2">
              <button
                type="button"
                onClick={() => rowSigPadRef.current?.clear()}
                className="px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-all flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear canvas
              </button>

              <div className="flex gap-2">
                <button
                  onClick={() => setSigningRowIndex(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={saveRowSignature}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save Signature
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: SUPERVISOR SIGNATURE DRAWER */}
      {signingSupervisor && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-100 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <div>
                <h4 className="font-bold text-slate-800 text-sm uppercase">Supervisor Signature Pad</h4>
                <p className="text-[10px] text-slate-500 mt-0.5">Configure saved signature of supervisor MD JOY HOSSEN</p>
              </div>
              <button 
                onClick={() => setSigningSupervisor(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl overflow-hidden touch-none relative">
              <SignatureCanvas
                ref={(ref) => { supSigPadRef.current = ref; }}
                penColor="#000000"
                canvasProps={{
                  className: "w-full h-48 cursor-crosshair",
                  style: { width: '100%', height: '192px' }
                }}
              />
            </div>

            <div className="flex justify-between items-center pt-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => supSigPadRef.current?.clear()}
                  className="px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-all flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear canvas
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setSigningSupervisor(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={saveSupervisorSignature}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save Signature
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
