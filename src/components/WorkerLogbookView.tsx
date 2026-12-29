import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowRight, 
  CheckCircle2, 
  RotateCcw, 
  User, 
  AlertTriangle, 
  Languages, 
  ClipboardList,
  ArrowUpRight,
  ArrowDownLeft,
  Loader2,
  Trash2,
  XCircle,
  Monitor,
  Signature,
  RefreshCw,
  ArrowLeft
} from 'lucide-react';
import SignaturePad from './SignaturePad';
import { LogbookMachine, MachineLog, LogStatus, LogbookWorker } from '../types';
import { getDocument, addDocument, updateDocument, queryCollection, serverTimestamp } from '../services/db';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { format } from 'date-fns';

type Language = 'en' | 'bn';

const translations = {
  en: {
    title: 'Machine Logbook Portal',
    subtitle: 'Scan QR and update machine usage',
    companyName: 'NETTOYAGE STATION',
    takeOut: 'Take Out / Checkout',
    return: 'Return / Check-in',
    workerName: 'Worker Name',
    machineName: 'Machine Name',
    next: 'Proceed',
    cancel: 'Cancel',
    submit: 'Submit & Save',
    success: 'Successfully Submitted\nThank you',
    visualCheck: 'Visual Inspection',
    functionalCheck: 'Functional Test',
    cableOk: 'Cable & Plug OK?',
    bodyOk: 'Body condition OK?',
    poweredOn: 'Machine powered ON?',
    normalSound: 'No abnormal sound?',
    damageReport: 'Existing Damage?',
    remarks: 'Additional Remarks',
    signatureLabel: 'E-Signature Required',
    workerNamePlaceholder: 'Enter your name...',
    newDamage: 'New Damage Found?',
    workingWell: 'Machine working well?',
    loading: 'Accessing portal...',
    invalidId: 'Machine not found.',
    inUse: 'Currently in use.',
    available: 'Available to use.',
    notLoggedIn: 'Please scan QR code again.',
    refresh: 'Refresh',
    refreshing: 'Refreshing...'
  },
  bn: {
    title: 'মেশিন লগবুক পোর্টাল',
    subtitle: 'কিউআর স্ক্যান করুন এবং মেশিনের ব্যবহার আপডেট করুন',
    companyName: 'NETTOYAGE STATION',
    takeOut: 'মেশিন নেওয়া (Check-out)',
    return: 'মেশিন ফেরত (Check-in)',
    workerName: 'কর্মীর নাম',
    machineName: 'মেশিনের নাম',
    next: 'এগিয়ে যান',
    cancel: 'বাতিল করুন',
    submit: 'জমা দিন',
    success: 'সফলভাবে জমা দেওয়া হয়েছে\nধন্যবাদ',
    visualCheck: 'চাক্ষুষ পরিদর্শন',
    functionalCheck: 'কার্যকরী পরীক্ষা',
    cableOk: 'কেবল এবং প্লাগ ঠিক আছে কি?',
    bodyOk: 'বডি কন্ডিশন ঠিক আছে কি?',
    poweredOn: 'মেশিন চালু হয়েছে কি?',
    normalSound: 'শব্দ স্বাভাবিক কি?',
    damageReport: 'আগের কোনো ক্ষতি আছে?',
    remarks: 'অতিরিক্ত মন্তব্য',
    signatureLabel: 'ই-স্বাক্ষর প্রয়োজন',
    workerNamePlaceholder: 'আপনার নাম লিখুন...',
    newDamage: 'নতুন কোনো ক্ষতি হয়েছে?',
    workingWell: 'মেশিন ঠিকমতো কাজ করছে?',
    loading: 'তথ্য লোড হচ্ছে...',
    invalidId: 'মেশিন পাওয়া যায়নি।',
    available: 'ব্যবহারের জন্য প্রস্তুত।',
    inUse: 'বর্তমানে ব্যবহৃত হচ্ছে।',
    notLoggedIn: 'আবার কিউআর কোড স্ক্যান করুন।',
    refresh: 'রিফ্রেশ',
    refreshing: 'রিফ্রেশ হচ্ছে...'
  }
};

const machineSpecificChecklists: Record<string, { visual: any[], functional: any[] }> = {
  'Walk-behind floor Scrubber': {
    visual: [
      { id: 'cable', labelEn: 'Power cable condition', labelBn: 'পাওয়ার কেবল কন্ডিশন' },
      { id: 'brush', labelEn: 'Brush condition', labelBn: 'ব্রাশের কন্ডিশন' },
      { id: 'tank', labelEn: 'Water tank condition', labelBn: 'ওয়াটার ট্যাঙ্ক কন্ডিশন' },
      { id: 'squeegee', labelEn: 'Squeegee condition', labelBn: 'স্কুইজি কন্ডিশন' }
    ],
    functional: [
      { id: 'battery', labelEn: 'Battery indicator', labelBn: 'ব্যাটারি ইন্ডিকেটর' },
      { id: 'wheels', labelEn: 'Wheels functionality', labelBn: 'চাকা ঠিক আছে' },
      { id: 'handle', labelEn: 'Handle condition', labelBn: 'হ্যান্ডেল কন্ডিশন' },
      { id: 'working', labelEn: 'Working test', labelBn: 'ওয়ার্কিং টেস্ট' }
    ]
  },
  'High pressure water jet': {
    visual: [
      { id: 'cable', labelEn: 'Power cable condition', labelBn: 'পাওয়ার কেবল কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'hose', labelEn: 'Water hose integrity', labelBn: 'ওয়াটার হোস পাইপ ঠিক আছে' },
      { id: 'body', labelEn: 'Body condition', labelBn: 'বডি কন্ডিশন' }
    ],
    functional: [
      { id: 'trigger', labelEn: 'Trigger gun working', labelBn: 'ট্রিগার গান কাজ করছে' },
      { id: 'leakage', labelEn: 'No water leakage', labelBn: 'পানি লিক করছে না' },
      { id: 'pressure', labelEn: 'Pressure test OK', labelBn: 'প্রেসার টেস্ট ঠিক আছে' }
    ]
  },
  'Single disk scrubbing machine': {
    visual: [
      { id: 'cable', labelEn: 'Power cable condition', labelBn: 'পাওয়ার কেবল কন্ডিশন' },
      { id: 'pad', labelEn: 'Brush/pad holder condition', labelBn: 'ব্রাশ/প্যাড হোল্ডার কন্ডিশন' },
      { id: 'body', labelEn: 'Body condition', labelBn: 'বডি কন্ডিশন' }
    ],
    functional: [
      { id: 'lock', labelEn: 'Handle lock working', labelBn: 'হ্যান্ডেল লক কাজ করছে' },
      { id: 'motor', labelEn: 'Motor sound normal', labelBn: 'মোটরের শব্দ স্বাভাবিক' },
      { id: 'working', labelEn: 'Working test', labelBn: 'ওয়ার্কিং টেস্ট' }
    ]
  },
  'ELCB 1': {
    visual: [
      { id: 'body', labelEn: 'Body condition', labelBn: 'বডি কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'burn', labelEn: 'No burn marks', labelBn: 'কোনো পোড়া দাগ নেই' }
    ],
    functional: [
      { id: 'test', labelEn: 'Test button works', labelBn: 'টেস্ট বাটন কাজ করছে' },
      { id: 'indicator', labelEn: 'Power indicator ON', labelBn: 'পাওয়ার ইন্ডিকেটর জ্বলছে' },
      { id: 'socket', labelEn: 'Socket output OK', labelBn: 'সকেট আউটপুট ঠিক আছে' }
    ]
  },
  'ELCB 2': {
    visual: [
      { id: 'body', labelEn: 'Body condition', labelBn: 'বডি কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'burn', labelEn: 'No burn marks', labelBn: 'কোনো পোড়া দাগ নেই' }
    ],
    functional: [
      { id: 'test', labelEn: 'Test button works', labelBn: 'টেস্ট বাটন কাজ করছে' },
      { id: 'indicator', labelEn: 'Power indicator ON', labelBn: 'পাওয়ার ইন্ডিকেটর জ্বলছে' },
      { id: 'socket', labelEn: 'Socket output OK', labelBn: 'সকেট আউটপুট ঠিক আছে' }
    ]
  },
  'Wet & dry vacuum': {
    visual: [
      { id: 'cable', labelEn: 'Power cable condition', labelBn: 'পাওয়ার কেবল কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'tank', labelEn: 'Tank condition', labelBn: 'ট্যাঙ্ক কন্ডিশন' },
      { id: 'hose', labelEn: 'Hose integrity', labelBn: 'হোস পাইপ ঠিক আছে' }
    ],
    functional: [
      { id: 'suction', labelEn: 'Suction working', labelBn: 'সাকশন কাজ করছে' },
      { id: 'filter', labelEn: 'Filter clean/present', labelBn: 'ফিল্টার ঠিক আছে' },
      { id: 'wheels', labelEn: 'Wheels condition', labelBn: 'চাকা ঠিক আছে' },
      { id: 'noise', labelEn: 'Noise level normal', labelBn: 'শব্দ স্বাভাবিক' }
    ]
  },
  'Dry vacuum': {
    visual: [
      { id: 'cable', labelEn: 'Power cable condition', labelBn: 'পাওয়ার কেবল কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'hose', labelEn: 'Hose integrity', labelBn: 'হোস পাইপ ঠিক আছে' }
    ],
    functional: [
      { id: 'filter', labelEn: 'Filter clean', labelBn: 'ফিল্টার পরিষ্কার' },
      { id: 'bag', labelEn: 'Dust bag condition', labelBn: 'ডাস্ট ব্যাগ কন্ডিশন' },
      { id: 'suction', labelEn: 'Suction working', labelBn: 'সাকশন কাজ করছে' },
      { id: 'noise', labelEn: 'Noise level normal', labelBn: 'শব্দ স্বাভাবিক' }
    ]
  },
  'Extension wire': {
    visual: [
      { id: 'cable', labelEn: 'Cable condition', labelBn: 'ক্যাবল কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'socket', labelEn: 'Socket point working', labelBn: 'সকেট পয়েন্ট কাজ করছে' },
      { id: 'physical', labelEn: 'No physical damage', labelBn: 'দৃশ্যমান কোনো ক্ষতি নেই' }
    ],
    functional: [
      { id: 'loose', labelEn: 'No loose connections', labelBn: 'লুজ কানেকশন নেই' },
      { id: 'burn', labelEn: 'No burn marks', labelBn: 'কোনো পোড়া দাগ নেই' }
    ]
  },
  'HEPA Filter vacuum': {
    visual: [
      { id: 'cable', labelEn: 'Cable condition', labelBn: 'ক্যাবল কন্ডিশন' },
      { id: 'plug', labelEn: 'Plug condition', labelBn: 'প্লাগ কন্ডিশন' },
      { id: 'chamber', labelEn: 'Dust chamber condition', labelBn: 'ডাস্ট চেম্বার কন্ডিশন' },
      { id: 'hose', labelEn: 'Hose integrity', labelBn: 'হোস পাইপ ঠিক আছে' }
    ],
    functional: [
      { id: 'hepa', labelEn: 'HEPA filter status', labelBn: 'হেপা ফিল্টার স্ট্যাটাস' },
      { id: 'suction', labelEn: 'Suction working', labelBn: 'সাকশন কাজ করছে' },
      { id: 'noise', labelEn: 'Noise level normal', labelBn: 'শব্দ স্বাভাবিক' }
    ]
  }
};

const defaultChecklist = {
  visual: [
    { id: 'cable', labelEn: 'Cable condition OK', labelBn: 'কেবল কন্ডিশন ঠিক আছে' },
    { id: 'plug', labelEn: 'Plug condition OK', labelBn: 'প্লাগ কন্ডিশন ঠিক আছে' },
    { id: 'body', labelEn: 'Body no crack', labelBn: 'বডিতে কোনো ফাটল নেই' }
  ],
  functional: [
    { id: 'power', labelEn: 'Power ON tested', labelBn: 'পাওয়ার অন পরীক্ষা করা হয়েছে' },
    { id: 'working', labelEn: 'Working condition OK', labelBn: 'কাজের অবস্থা ঠিক আছে' }
  ]
};

const returnChecks = [
  { id: 'clean', labelEn: 'Machine returned clean', labelBn: 'মেশিন পরিষ্কার অবস্থায় ফেরত' },
  { id: 'noDamage', labelEn: 'No new damage', labelBn: 'নতুন কোনো ক্ষতি হয়নি' },
  { id: 'off', labelEn: 'Power off checked', labelBn: 'পাওয়ার অফ চেক করা হয়েছে' },
  { id: 'cableArranged', labelEn: 'Cable properly arranged', labelBn: 'কেবল নিটলি গুছানো হয়েছে' },
  { id: 'storeCondition', labelEn: 'Store condition OK', labelBn: 'স্টোর কন্ডিশন ঠিক আছে' }
];

export default function WorkerLogbookView({ onBack }: { onBack?: () => void } = {}) {
  const [lang, setLang] = useState<Language>('bn');
  const [machines, setMachines] = useState<LogbookMachine[]>([]);
  const [workers, setWorkers] = useState<LogbookWorker[]>([]);
  const [machine, setMachine] = useState<LogbookMachine | null>(null);
  const [activeLog, setActiveLog] = useState<MachineLog | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<'home' | 'checkout_form' | 'return_form' | 'success' | 'select_machine'>('home');
  const [saving, setSaving] = useState(false);
  const [signature, setSignature] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [customWorkerName, setCustomWorkerName] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);

  const t = translations[lang];

  const fetchData = async (showLocalLoader = true) => {
    if (showLocalLoader) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    
    const params = new URLSearchParams(window.location.search);
    const id = machine?.id || params.get('machineId');

    if (!id) {
      setStep('select_machine');
    }

    try {
      const mList = await queryCollection('logbookMachines', 'isActive', true);
      setMachines(mList as LogbookMachine[]);
      
      const wList = await queryCollection('logbookWorkers', 'isActive', true);
      setWorkers(wList as LogbookWorker[]);

      if (id) {
        const m = (mList as LogbookMachine[]).find(x => x.id === id);
        if (m) {
          setMachine(m);
          const logs = await queryCollection('machineLogs', 'machineId', id);
          const active = (logs as MachineLog[] | undefined)?.find(l => l.status === LogStatus.CHECKED_OUT);
          setActiveLog(active || null);
        }
      } else {
        setMachine(null);
        setActiveLog(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('machineId');

    if (!id) {
      setStep('select_machine');
    }
    fetchData(true);
  }, []);

  const handleSelectMachine = async (m: LogbookMachine) => {
    setLoading(true);
    setMachine(m);
    try {
      const logs = await queryCollection('machineLogs', 'machineId', m.id);
      const active = (logs as MachineLog[] | undefined)?.find(l => l.status === LogStatus.CHECKED_OUT);
      setActiveLog(active || null);
      setStep('home');
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!machine) return;
    setSaving(true);

    const formData = new FormData(e.target as HTMLFormElement);
    const workerName = formData.get('workerName') as string;

    if (!signature) {
      alert(lang === 'en' ? "Signature is required" : "স্বাক্ষর আবশ্যক");
      setSaving(false);
      return;
    }

    const config = machine && machineSpecificChecklists[machine.name] ? machineSpecificChecklists[machine.name] : defaultChecklist;
    
    const checklist: Record<string, boolean> = {};
    config.visual.forEach(c => { checklist[`visual_${c.id}`] = formData.get(`visual_${c.id}`) === 'on'; });
    config.functional.forEach(c => { checklist[`func_${c.id}`] = formData.get(`func_${c.id}`) === 'on'; });

    const realWorkerId = selectedWorkerId && selectedWorkerId !== 'other' ? selectedWorkerId : ('worker_' + Date.now());

    const logData = {
      machineId: machine.id,
      machineName: machine.name,
      machineSerialNumber: machine.serialNumber,
      workerName: workerName || 'Unknown',
      workerId: realWorkerId,
      timeOut: serverTimestamp(),
      checkoutChecklist: checklist,
      checkoutRemarks: formData.get('remarks') as string,
      checkoutSignature: signature,
      checkoutNewDamage: formData.get('newDamage') === 'yes',
      checkoutDamageDescription: formData.get('damageDescription') as string || '',
      status: LogStatus.CHECKED_OUT,
      createdAt: serverTimestamp()
    };

    try {
      await addDocument('machineLogs', logData);
      await updateDocument('logbookMachines', machine.id, { 
        status: 'in_use', 
        lastWorkerName: logData.workerName 
      });
      setStep('success');
    } catch (err) {
      alert("Failed to submit.");
    } finally {
      setSaving(false);
    }
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!machine || !activeLog) return;
    setSaving(true);

    if (!signature) {
      alert(lang === 'en' ? "Signature is required" : "স্বাক্ষর আবশ্যক");
      setSaving(false);
      return;
    }

    const formData = new FormData(e.target as HTMLFormElement);
    const checklist: Record<string, boolean> = {};
    returnChecks.forEach(c => { checklist[`return_${c.id}`] = formData.get(`return_${c.id}`) === 'on'; });

    const returnData = {
      timeIn: serverTimestamp(),
      returnChecklist: checklist,
      returnRemarks: formData.get('remarks') as string,
      returnSignature: signature,
      returnNewDamage: formData.get('newDamage') === 'yes',
      returnDamageDescription: formData.get('damageDescription') as string || '',
      status: LogStatus.RETURNED
    };

    try {
      await updateDocument('machineLogs', activeLog.id, returnData);
      await updateDocument('logbookMachines', machine.id, { status: 'available' });
      setStep('success');
    } catch (err) {
      alert("Failed to return.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
        <p className="font-bold text-slate-500">{t.loading}</p>
      </div>
    );
  }

  if (!machine && step !== 'select_machine') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <XCircle className="w-20 h-20 text-rose-300" />
        <h2 className="text-2xl font-black text-slate-900">{t.invalidId}</h2>
        <p className="text-slate-500">{t.notLoggedIn}</p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'en' ? 'Back' : 'ফিরে যান'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12 font-sans selection:bg-blue-100">
      {/* Top Banner - Redesigned for Nettoyage Station */}
      <div className="bg-white px-6 pt-14 pb-10 rounded-b-[64px] shadow-sm flex flex-col items-center relative overflow-hidden">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="absolute top-4 left-4 flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-full text-[11px] font-bold active:scale-95 transition-all shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Back' : 'ফিরে যান'}</span>
          </button>
        )}
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <button 
            type="button"
            onClick={() => fetchData(false)}
            disabled={refreshing}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-[10px] font-black uppercase active:scale-95 transition-all border ${
              refreshing 
                ? 'bg-slate-50 text-slate-400 border-slate-100' 
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-200 cursor-pointer'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-500' : ''}`} />
            {refreshing ? t.refreshing : t.refresh}
          </button>

          <button 
            type="button"
            onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 rounded-full text-[10px] font-black uppercase text-slate-600 active:scale-95 transition-transform border border-slate-200 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
        </div>
        
        <div className="flex flex-col items-center space-y-3 mb-6 mt-2">
          <img
            src={BRAND.logo}
            alt="NETTOYAGE STATION"
            onError={(e) => {
              const fallback = getNettoyageLogo();
              if (fallback && e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
            }}
            referrerPolicy="no-referrer"
            className="w-20 h-20 object-contain drop-shadow-md"
          />
          <div className="text-center">
            <h2 className="text-[10px] font-black tracking-[0.3em] text-slate-400 uppercase leading-none">{t.companyName}</h2>
            <h1 className="text-2xl font-black text-slate-900 leading-tight mt-1">{t.title}</h1>
            <p className="text-slate-400 font-bold uppercase text-[9px] tracking-widest mt-1 opacity-70">
              {t.subtitle}
            </p>
          </div>
        </div>
      </div>

      <div className="px-6 -mt-8">
        <AnimatePresence mode="wait">
          {step === 'select_machine' && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4"
            >
              <div className="bg-white p-10 rounded-[48px] shadow-2xl shadow-blue-900/5 text-center space-y-4 border border-slate-100">
                <div className="w-20 h-20 bg-blue-50 text-blue-600 rounded-[32px] flex items-center justify-center mx-auto shadow-inner">
                  <Monitor className="w-10 h-10" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-slate-800">
                    {lang === 'en' ? 'Select Machine' : 'মেশিন নির্বাচন করুন'}
                  </h3>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1">
                    {lang === 'en' ? 'Choose machine to update status' : 'স্ট্যাটাস আপডেট করতে মেশিনটি বেছে নিন'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {machines.map(m => (
                  <button
                    key={m.id}
                    onClick={() => handleSelectMachine(m)}
                    className="flex items-center justify-between p-6 bg-white rounded-[32px] shadow-sm border border-slate-100 active:scale-[0.98] transition-all group hover:border-blue-300 hover:shadow-lg hover:shadow-blue-500/5"
                  >
                    <div className="text-left">
                      <p className="font-black text-slate-900 group-hover:text-blue-600 transition-colors text-lg">
                        {lang === 'en' ? m.name : (m.nameBn || m.name)}
                      </p>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mt-1.5">{m.serialNumber}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className={`px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-tighter ${
                        m.status === 'available' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                      }`}>
                        {m.status.replace('_', ' ')}
                      </div>
                      <ArrowRight className="w-5 h-5 text-slate-200 group-hover:text-blue-400 group-hover:translate-x-1 transition-all" />
                    </div>
                  </button>
                ))}
                {machines.length === 0 && (
                  <div className="py-20 text-center text-slate-400 font-black uppercase tracking-[0.2em] text-xs">
                    {lang === 'en' ? 'No machines found.' : 'কোনো মেশিন পাওয়া যায়নি।'}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {step === 'home' && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="space-y-6"
            >
              <div className="bg-white p-8 rounded-[48px] shadow-2xl shadow-blue-900/5 border border-slate-100 text-center space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 leading-none">{t.machineName}</p>
                <h2 className="text-2xl font-black text-slate-900 leading-tight pt-1">{lang === 'en' ? machine?.name : (machine?.nameBn || machine?.name)}</h2>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{machine?.serialNumber}</p>
                
                <div className="pt-4 flex justify-center">
                  <div className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full text-[10px] font-black uppercase tracking-widest ${
                    machine?.status === 'available' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    <div className={`w-2 h-2 rounded-full ${machine?.status === 'available' ? 'bg-emerald-500' : 'bg-amber-500'} animate-pulse`} />
                    {machine?.status === 'available' ? t.available : t.inUse}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                {machine?.status === 'available' ? (
                  <button 
                    onClick={() => {
                      setSelectedWorkerId('');
                      setCustomWorkerName('');
                      setSignature('');
                      setStep('checkout_form');
                    }}
                    className="w-full bg-blue-600 text-white p-8 rounded-[40px] flex items-center justify-between shadow-2xl shadow-blue-600/30 active:scale-95 transition-all group overflow-hidden relative"
                  >
                    <div className="relative z-10 flex items-center gap-6">
                      <div className="w-16 h-16 bg-white/20 rounded-3xl flex items-center justify-center backdrop-blur-sm shadow-inner group-hover:scale-110 transition-transform">
                        <ArrowUpRight className="w-8 h-8" />
                      </div>
                      <div className="text-left">
                        <p className="text-xl font-black tracking-tight">{t.takeOut}</p>
                        <p className="text-[10px] opacity-70 font-black uppercase tracking-widest mt-1">Start New Usage Log</p>
                      </div>
                    </div>
                    <ArrowRight className="w-8 h-8 opacity-20 group-hover:translate-x-2 group-hover:opacity-50 transition-all" />
                  </button>
                ) : (
                  <button 
                    onClick={() => {
                      setSignature('');
                      setStep('return_form');
                    }}
                    className="w-full bg-amber-600 text-white p-8 rounded-[40px] flex items-center justify-between shadow-2xl shadow-amber-600/30 active:scale-95 transition-all group overflow-hidden relative"
                  >
                    <div className="relative z-10 flex items-center gap-6">
                      <div className="w-16 h-16 bg-white/20 rounded-3xl flex items-center justify-center backdrop-blur-sm shadow-inner group-hover:scale-110 transition-transform">
                        <ArrowDownLeft className="w-8 h-8" />
                      </div>
                      <div className="text-left">
                        <p className="text-xl font-black tracking-tight">{t.return}</p>
                        <p className="text-[10px] opacity-70 font-black uppercase tracking-widest mt-1">End Usage & Check-in</p>
                      </div>
                    </div>
                    <ArrowRight className="w-8 h-8 opacity-20 group-hover:translate-x-2 group-hover:opacity-50 transition-all" />
                  </button>
                )}
                
                <button 
                  onClick={() => setStep('select_machine')}
                  className="w-full bg-white border-2 border-slate-100 text-slate-400 p-6 rounded-[32px] flex items-center justify-center gap-4 hover:bg-slate-50 transition-all active:scale-95 group"
                >
                  <RotateCcw className="w-6 h-6 group-hover:rotate-180 transition-transform duration-500" />
                  <p className="text-xs font-black uppercase tracking-widest">Switch to different machine</p>
                </button>
              </div>
            </motion.div>
          )}

          {(step === 'checkout_form' || step === 'return_form') && (
            <motion.div
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              className="bg-white rounded-[40px] shadow-xl overflow-hidden mt-2"
            >
              <div className="p-8 space-y-8">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-black text-slate-800">{step === 'checkout_form' ? t.takeOut : t.return}</h3>
                  <button onClick={() => setStep('home')} className="p-2 text-slate-400"><RotateCcw className="w-5 h-5" /></button>
                </div>

                <form onSubmit={step === 'checkout_form' ? handleCheckout : handleReturn} className="space-y-6">
                  <div className="space-y-6">
                    <div className="space-y-1.5 px-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">{t.workerName} / কর্মীর নাম</label>
                      <div className="space-y-3">
                        {step === 'checkout_form' ? (
                          <>
                            {workers.length > 0 ? (
                              <div className="relative">
                                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300 z-10" />
                                <select
                                  value={selectedWorkerId}
                                  required
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedWorkerId(val);
                                    if (val === 'other') {
                                      setCustomWorkerName('');
                                    } else {
                                      const wObj = workers.find(x => x.id === val);
                                      if (wObj) setCustomWorkerName(wObj.name);
                                    }
                                  }}
                                  className="pl-12 w-full h-14 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10 cursor-pointer appearance-none pr-8"
                                >
                                  <option value="" disabled>{lang === 'en' ? 'Select your name...' : 'আপনার নাম নির্বাচন করুন...'}</option>
                                  {workers.map(w => (
                                    <option key={w.id} value={w.id}>
                                      {w.name} {w.nameBn ? `(${w.nameBn})` : ''}
                                    </option>
                                  ))}
                                  <option value="other">{lang === 'en' ? '-- Other (Type below) --' : '-- অন্যান্য (নিচে লিখুন) --'}</option>
                                </select>
                              </div>
                            ) : null}
                            
                            {(selectedWorkerId === 'other' || workers.length === 0) && (
                              <div className="relative">
                                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                                <input 
                                  name="workerName" 
                                  required 
                                  value={customWorkerName}
                                  onChange={(e) => setCustomWorkerName(e.target.value)}
                                  placeholder={t.workerNamePlaceholder}
                                  className="pl-12 w-full h-14 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10"
                                />
                              </div>
                            )}
                            
                            {selectedWorkerId && selectedWorkerId !== 'other' && workers.length > 0 && (
                              <input type="hidden" name="workerName" value={customWorkerName} />
                            )}
                          </>
                        ) : (
                          <div className="relative">
                            <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                            <input 
                              name="workerName" 
                              required 
                              placeholder={t.workerNamePlaceholder}
                              defaultValue={activeLog?.workerName}
                              className="pl-12 w-full h-14 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10"
                              readOnly
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 px-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">{t.machineName} / মেশিনের নাম</label>
                      <div className="relative">
                        <Monitor className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-300" />
                        <select 
                          name="machineId" 
                          required 
                          className="pl-12 w-full h-14 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10 appearance-none"
                          onChange={(e) => {
                            const m = machines.find(x => x.id === e.target.value);
                            if (m) handleSelectMachine(m);
                          }}
                          value={machine?.id}
                        >
                          {machines.map(m => (
                            <option key={m.id} value={m.id}>{lang === 'en' ? m.name : (m.nameBn || m.name)}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-8">
                      {step === 'checkout_form' ? (
                        (() => {
                          const config = machine && machineSpecificChecklists[machine.name] ? machineSpecificChecklists[machine.name] : defaultChecklist;
                          return (
                            <div className="space-y-8">
                              <div>
                                <p className="text-[10px] font-black uppercase text-slate-400 px-1 mb-2">Visual Inspection / চাক্ষুষ পরিদর্শন</p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {config.visual.map(c => (
                                    <CheckboxLabel key={c.id} name={`visual_${c.id}`} label={lang === 'en' ? c.labelEn : c.labelBn} />
                                  ))}
                                </div>
                              </div>

                              <div>
                                <p className="text-[10px] font-black uppercase text-slate-400 px-1 mb-2">Functional Test / কার্যকরী পরীক্ষা</p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {config.functional.map(c => (
                                    <CheckboxLabel key={c.id} name={`func_${c.id}`} label={lang === 'en' ? c.labelEn : c.labelBn} />
                                  ))}
                                </div>
                              </div>
                              <DamageToggle lang={lang} />
                            </div>
                          );
                        })()
                      ) : (
                        <div>
                          <p className="text-[10px] font-black uppercase text-slate-400 px-1 mb-2">Return Checks / ফেরত পরীক্ষা</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {returnChecks.map(c => (
                              <CheckboxLabel key={c.id} name={`return_${c.id}`} label={lang === 'en' ? c.labelEn : c.labelBn} />
                            ))}
                          </div>
                          <div className="mt-6">
                            <DamageToggle lang={lang} />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 px-1">
                      <label className="text-[10px] font-black uppercase text-slate-400">{t.remarks} / মন্তব্য</label>
                      <textarea name="remarks" className="w-full h-24 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10 px-5 py-4 resize-none" placeholder="..." />
                    </div>

                    <div className="space-y-1.5 px-1">
                      <SignaturePad onSave={setSignature} lang={lang} />
                    </div>
                  </div>

                  <div className="flex gap-4 pt-4">
                    <button type="button" onClick={() => setStep('home')} className="flex-1 py-5 text-slate-400 font-black uppercase tracking-widest text-xs">{t.cancel}</button>
                    <button type="submit" disabled={saving} className="flex-[2] bg-slate-900 text-white rounded-3xl font-black uppercase tracking-widest py-5 text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2">
                       {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : t.submit}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          )}

          {step === 'success' && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white p-10 rounded-[48px] shadow-2xl text-center space-y-6 mt-4"
            >
              <div className="w-24 h-24 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-12 h-12" />
              </div>
              <div>
                <h3 className="text-2xl font-black text-slate-900 mb-2 whitespace-pre-line">{t.success}</h3>
                <p className="text-slate-500 font-medium">{format(new Date(), 'HH:mm (eeee, dd MMM)')}</p>
              </div>
              <button 
                type="button"
                onClick={async () => {
                  await fetchData(true);
                  setStep('home');
                }}
                className="w-full py-5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-3xl font-black uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                Done / শেষ
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="fixed bottom-8 left-0 right-0 text-center">
        <p className="text-[9px] font-black uppercase text-slate-300 tracking-[0.2em]">{lang === 'en' ? 'MKS Logbook System' : 'এমকেএস লগবুক সিস্টেম'}</p>
      </div>
    </div>
  );
}

function CheckboxLabel({ name, label, intent = 'primary' }: { name: string, label: string, intent?: 'primary' | 'danger', key?: any }) {
  const [checked, setChecked] = useState(false);
  return (
    <label className={`flex items-center justify-between p-4 rounded-2xl border-2 transition-all cursor-pointer ${
      checked 
        ? (intent === 'danger' ? 'bg-rose-50 border-rose-200' : 'bg-blue-50 border-blue-200') 
        : 'bg-white border-slate-100 hover:border-slate-200'
    }`}>
      <span className={`text-xs font-black transition-colors ${
        checked ? (intent === 'danger' ? 'text-rose-700' : 'text-blue-700') : 'text-slate-600'
      }`}>{label}</span>
      <input 
        type="checkbox" 
        name={name} 
        className="hidden" 
        onChange={(e) => setChecked(e.target.checked)} 
      />
      <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
        checked 
          ? (intent === 'danger' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-blue-600 border-blue-600 text-white') 
          : 'bg-slate-50 border-slate-200'
      }`}>
        {checked && <CheckCircle2 className="w-4 h-4" />}
      </div>
    </label>
  );
}

function DamageToggle({ lang }: { lang: Language }) {
  const [hasDamage, setHasDamage] = useState(false);
  return (
    <div className="space-y-4 px-1">
      <label className="text-[10px] font-black uppercase text-slate-400">
        {lang === 'en' ? 'New Damage Found?' : 'নতুন কোনো ক্ষতি হয়েছে?'}
      </label>
      <div className="flex gap-2">
        <button 
          type="button"
          onClick={() => setHasDamage(true)}
          className={`flex-1 py-3 rounded-xl font-black text-xs transition-all ${hasDamage ? 'bg-rose-600 text-white shadow-lg' : 'bg-slate-100 text-slate-400'}`}
        >
          {lang === 'en' ? 'YES' : 'হ্যাঁ'}
        </button>
        <button 
          type="button"
          onClick={() => setHasDamage(false)}
          className={`flex-1 py-3 rounded-xl font-black text-xs transition-all ${!hasDamage ? 'bg-emerald-600 text-white shadow-lg' : 'bg-slate-100 text-slate-400'}`}
        >
          {lang === 'en' ? 'NO' : 'না'}
        </button>
        <input type="hidden" name="newDamage" value={hasDamage ? 'yes' : 'no'} />
      </div>
      {hasDamage && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          className="space-y-1.5"
        >
          <label className="text-[10px] font-black uppercase text-slate-400">
            {lang === 'en' ? 'Damage Description' : 'ক্ষতির বিবরণ'}
          </label>
          <textarea 
            name="damageDescription"
            required
            className="w-full h-24 bg-slate-50 border-none rounded-2xl font-bold focus:ring-4 focus:ring-blue-500/10 px-5 py-4 resize-none"
            placeholder={lang === 'en' ? "Describe the damage found..." : "ক্ষতির বিবরণ লিখুন..."}
          />
        </motion.div>
      )}
    </div>
  );
}
