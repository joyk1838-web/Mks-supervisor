import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format, parseISO } from 'date-fns';
import { toDate } from './db';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { SystemConfig, ClientIssueReport, ActionRequiredType, WorkerNote } from '../types';
import { LeaveApplication, LeaveSettings } from '../types/leave';
export { generateCustomerWeeklyServiceReportPDF } from './customerWeeklyPdfService';

const drawSignatureBlock = (doc: jsPDF, currentY: number, config?: SystemConfig | null) => {
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;
  const signature = config?.signature;

  let y = currentY;
  if (y > pageHeight - 65) {
    doc.addPage();
    y = 25;
  } else {
    y = Math.max(y, pageHeight - 65);
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);

  // Left: Checked By
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Checked By:', margin, y);

  if (signature?.enabled && signature.image) {
    try {
      doc.addImage(signature.image, 'PNG', margin, y + 2, 40, 20);
    } catch (e) {
      console.warn('Could not add signature image', e);
    }
  }

  const name = signature?.name || config?.supervisorName || BRAND.supervisorName;
  const designation = signature?.designation || config?.supervisorDesignation || 'Site Supervisor';

  doc.setFontSize(8);
  doc.text(name.toUpperCase(), margin, y + 28);
  doc.setFont('helvetica', 'normal');
  doc.text(designation.toUpperCase(), margin, y + 32);

  // Right: Verified By Client
  const clientX = pageWidth - margin - 75;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Verified By (PIC):', clientX, y);
  
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('Name: ____________________________', clientX, y + 15);
  doc.text('Signature: ________________________', clientX, y + 25);
  doc.text('Date: ____________________________', clientX, y + 35);

  return y + 45;
};

export const generateNettoyageServiceCard = (cardOrTask: any, logs?: any[], config?: SystemConfig | null) => {
  let card: any;
  if (logs && Array.isArray(logs)) {
    const task = cardOrTask;
    const sortedLogs = [...logs].sort((a, b) => {
      const dateA = toDate(a.completedAt).getTime();
      const dateB = toDate(b.completedAt).getTime();
      return dateA - dateB;
    });

    card = {
      cardNo: task.id?.substring(0, 8).toUpperCase() || 'REF-LOG',
      jobsite: task.jobsite || config?.companyName || BRAND.name,
      supervisorName: config?.supervisorName || BRAND.supervisorName,
      supervisorSignature: config?.signature?.image || '',
      location: task.area || 'N/A',
      cleaningTask: task.name || 'Cleaning Task',
      frequency: task.frequency || 'Ad-Hoc',
      companyName: config?.companyName || BRAND.name,
      companyLogo: config?.logo || BRAND.logo,
      companyStamp: '',
      rows: sortedLogs.map(log => ({
        date: format(toDate(log.completedAt), 'yyyy-MM-dd'),
        job: log.taskName || task.name,
        clientRemark: log.notes || 'SATISFACTORY',
        clientSignature: ''
      })),
      createdAt: new Date()
    };
  } else {
    card = cardOrTask;
  }

  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // 210
  const pageHeight = doc.internal.pageSize.height; // 297
  const margin = 15;

  // 1. CENTERED LOGO AT THE TOP
  if (card.companyLogo) {
    try {
      // Nettoyage Station logo (typically landscape-oriented)
      // Center-align the logo: width 44mm, height 12mm
      const logoW = 44;
      const logoH = 12;
      const logoX = (pageWidth - logoW) / 2;
      doc.addImage(card.companyLogo, 'PNG', logoX, margin + 2, logoW, logoH);
    } catch (e) {
      console.warn('Failed to render company logo in PDF:', e);
    }
  }

  // 2. LOGO DIVIDER LINE
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(margin + 10, margin + 17, pageWidth - margin - 10, margin + 17);

  // 3. SERVICE CARD TITLES (Centered)
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('SERVICE CARD', pageWidth / 2, margin + 24, { align: 'center' });
  
  doc.setFontSize(10.5);
  doc.text('( KAD PERKHIDMATAN )', pageWidth / 2, margin + 29, { align: 'center' });

  // 4. BILINGUAL INSTRUCTION MESSAGE
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(50, 50, 50);
  doc.text('Please verify and acknowledge that the cleaning tasks have been satisfactorily completed : -', margin, margin + 37);
  
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text('Sila sahkan bahawa kerja pembersihan telah dilaksanakan dengan sempurna : -', margin, margin + 41);

  // 5. METADATA FIELDS GRID (Bilingual labels, Colons, Underlined values)
  const metaY = margin + 46;
  doc.setLineWidth(0.3);
  doc.setDrawColor(0, 0, 0);

  // Row 1: Jobsite (Left) vs Location (Right)
  const r1Y = metaY + 5;
  // Left: Jobsite
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Jobsite', margin, r1Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('Tapak Kerja', margin, r1Y + 4);
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(':', margin + 31, r1Y);
  doc.line(margin + 34, r1Y + 1, margin + 92, r1Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.jobsite || '').toUpperCase(), margin + 36, r1Y - 0.5);

  // Right: Location
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Location', pageWidth / 2 + 5, r1Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('Lokasi', pageWidth / 2 + 5, r1Y + 4);
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(':', pageWidth / 2 + 25, r1Y);
  doc.line(pageWidth / 2 + 28, r1Y + 1, pageWidth - margin, r1Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.location || '').toUpperCase(), pageWidth / 2 + 30, r1Y - 0.5);

  // Row 2: Cleaning Task (Left) vs Frequency (Right)
  const r2Y = metaY + 15;
  // Left: Cleaning Task
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Cleaning Task', margin, r2Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('Kerja Pembersihan', margin, r2Y + 4);
  doc.setFontSize(9);
  doc.text(':', margin + 31, r2Y);
  doc.line(margin + 34, r2Y + 1, margin + 92, r2Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.cleaningTask || '').toUpperCase(), margin + 36, r2Y - 0.5);

  // Right: Frequency
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Frequency', pageWidth / 2 + 5, r2Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('Kekerapan', pageWidth / 2 + 5, r2Y + 4);
  doc.setFontSize(9);
  doc.text(':', pageWidth / 2 + 25, r2Y);
  doc.line(pageWidth / 2 + 28, r2Y + 1, pageWidth - margin, r2Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.frequency || '').toUpperCase(), pageWidth / 2 + 30, r2Y - 0.5);

  // Row 3: Supervisor In Charge (Left) vs Service Card No (Right)
  const r3Y = metaY + 25;
  // Left: Supervisor In Charge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Supervisor In Charge', margin, r3Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('Penyelia Bertugas', margin, r3Y + 4);
  doc.setFontSize(9);
  doc.text(':', margin + 31, r3Y);
  doc.line(margin + 34, r3Y + 1, margin + 92, r3Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.supervisorName || '').toUpperCase(), margin + 36, r3Y - 0.5);

  // Right: Service Card No
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Service Card No :', pageWidth / 2 + 5, r3Y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 100, 100);
  doc.text('No Kad Perkhidmatan', pageWidth / 2 + 5, r3Y + 4);
  doc.setFontSize(9);
  doc.text(':', pageWidth / 2 + 33, r3Y);
  doc.line(pageWidth / 2 + 36, r3Y + 1, pageWidth - margin, r3Y + 1);
  doc.setFont('helvetica', 'bold');
  doc.text((card.cardNo || '').toUpperCase(), pageWidth / 2 + 38, r3Y - 0.5);

  // 6. GRID TABLE OF ENTRIES
  const tableStartY = metaY + 36;
  const filledRows = card.rows || [];
  const targetRowCount = 15; // Set exactly 15 rows to match the paper template beautifully
  const tableRows = [...filledRows];
  
  while (tableRows.length < targetRowCount) {
    tableRows.push({
      date: '',
      job: '',
      clientRemark: '',
      clientSignature: ''
    });
  }

  autoTable(doc, {
    startY: tableStartY,
    head: [[
      'Date\nTarikh', 
      'Job\nKerja', 
      "Client's Remark\nCatatan Pelanggan", 
      'Signature & Company Stamp\nTandatangan & Cop Syarikat'
    ]],
    body: tableRows.map((row: any) => [
      row.date || '',
      row.job || '',
      row.clientRemark || '',
      '' // Space for drawing signatures in didDrawCell
    ]),
    theme: 'grid',
    headStyles: {
      fillColor: [255, 255, 255], // White background as in the image
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      fontSize: 8,
      lineWidth: 0.4,
      lineColor: [0, 0, 0]
    },
    styles: {
      fontSize: 8,
      cellPadding: 2,
      lineColor: [0, 0, 0],
      lineWidth: 0.4,
      minCellHeight: 9.2, // Perfect height to fit exactly 15 rows in A4 cleanly
      valign: 'middle',
      textColor: [0, 0, 0]
    },
    columnStyles: {
      0: { cellWidth: 26, halign: 'center' },
      1: { cellWidth: 62 },
      2: { cellWidth: 46 },
      3: { cellWidth: 46, halign: 'center' }
    },
    margin: { left: margin, right: margin },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        const rowData = tableRows[data.row.index];
        if (rowData && rowData.clientSignature) {
          try {
            const imgWidth = 24;
            const imgHeight = 7.5;
            const x = data.cell.x + (data.cell.width - imgWidth) / 2;
            const y = data.cell.y + (data.cell.height - imgHeight) / 2;
            doc.addImage(rowData.clientSignature, 'PNG', x, y, imgWidth, imgHeight);
          } catch (e) {
            console.warn('Error rendering row client signature:', e);
          }
        }
      }
    }
  });

  // 7. EXACT PAPER TEMPLATE FOOTER CODE
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text('F-31(1)', margin, pageHeight - 10);
  doc.text('Eff. Date: 24.04.24', pageWidth - margin - 26, pageHeight - 10);

  // Save PDF
  doc.save(`${card.cardNo || 'ServiceCard'}_Nettoyage_Station.pdf`);
};
const getGroupedStatus = (
  rawChecks: Record<string, any> | any[] | undefined, 
  targetKeys: string[], 
  isNoneVerdict: boolean = false
): 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' | 'N/A' => {
  let hasUnsafe = false;
  let hasAttention = false;
  let hasAnyMatch = false;

  if (Array.isArray(rawChecks)) {
    // Array of VisualCheckItemResult { item, status, remarks }
    targetKeys.forEach(tKey => {
      const matched = rawChecks.find(c => {
        const itemName = (c.item || c.name || '').toLowerCase();
        const target = tKey.toLowerCase();
        return itemName === target || itemName.includes(target) || target.includes(itemName);
      });
      if (matched) {
        hasAnyMatch = true;
        const val = String(matched.status || '').toUpperCase();
        if (val === 'NOT OK' || val === 'UNSAFE' || val === 'FAIL' || val === 'UNSAFE/FAIL') {
          hasUnsafe = true;
        } else if (val === 'NEED ATTENTION' || val === 'ATTENTION' || val === 'NEED_ATTENTION') {
          hasAttention = true;
        }
      }
    });
  } else if (rawChecks && typeof rawChecks === 'object') {
    // Record<string, string | object>
    const checkKeys = Object.keys(rawChecks);
    targetKeys.forEach(tKey => {
      const matchedKey = checkKeys.find(k => 
        k.toLowerCase() === tKey.toLowerCase() || 
        k.toLowerCase().includes(tKey.toLowerCase()) || 
        tKey.toLowerCase().includes(k.toLowerCase())
      );
      if (matchedKey) {
        hasAnyMatch = true;
        const rawVal = rawChecks[matchedKey];
        const val = (typeof rawVal === 'object' && rawVal !== null ? String(rawVal.status || '') : String(rawVal || '')).toLowerCase();
        if (val === 'unsafe' || val === 'not ok' || val === 'fail' || val === 'isolated' || val === 'unsafe/fail') {
          hasUnsafe = true;
        } else if (val === 'need_attention' || val === 'attention') {
          hasAttention = true;
        }
      }
    });
  }
  
  if (hasUnsafe) return 'UNSAFE/FAIL';
  if (hasAttention) return 'NEED ATTENTION';
  if (!hasAnyMatch && isNoneVerdict) return 'N/A';
  return 'GOOD';
};

const getCleanMachineName = (name: string, idx?: number): string => {
  const n = (name || '').toLowerCase();
  if (n.includes('walk') || (n.includes('scrub') && n.includes('auto'))) {
    return 'WALK BEHIND (AUTO SCRUBBING)';
  }
  if (n.includes('water') && n.includes('jet')) {
    return 'WATER JET';
  }
  if (n.includes('hepa')) {
    return 'HEPA FILTER VACUUM';
  }
  if (n.includes('wet') && n.includes('dry')) {
    return 'WET & DRY VACUUM';
  }
  if (n.includes('single') || (n.includes('disk') && n.includes('scrub'))) {
    return 'SINGLE DISK (SCRUBBING MACHINE)';
  }
  if (n.includes('elcb') && (n.includes('1') || n.includes('one'))) {
    return 'ELCB';
  }
  if (n.includes('elcb') && (n.includes('2') || n.includes('two'))) {
    return 'ELCB';
  }
  if (n.includes('elcb')) {
    return 'ELCB';
  }
  if (n.includes('extension') || n.includes('wire')) {
    return 'EXTENSION WIRE';
  }
  if (n.includes('dry') && n.includes('vacuum')) {
    return 'DRY VACUUM';
  }
  if (n.includes('scrubbing')) {
    return 'SCRUBBING MACHINE';
  }
  return (name || '').toUpperCase();
};

const getGroupedChecklist = (cleanName: string, rawChecks: any): { label: string; value: 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' | 'N/A' }[] => {
  if (cleanName.includes('WALK BEHIND')) {
    return [
      { label: 'BODY CONDITION / SAFETY LABEL', value: getGroupedStatus(rawChecks, ['Body', 'Body condition', 'Safety label', 'Water tank', 'Pad holder']) },
      { label: 'MOVEMENT / NOISE', value: getGroupedStatus(rawChecks, ['Movement', 'Noise', 'Motor noise']) },
      { label: 'PLUG / CABLE / WATER FLOW', value: getGroupedStatus(rawChecks, ['Cable', 'Plug', 'Power cable', 'Water flow', 'Handle']) }
    ];
  }
  if (cleanName.includes('WATER JET')) {
    return [
      { label: 'PLUG / CABLE / MOVEMENT', value: getGroupedStatus(rawChecks, ['Plug', 'Cable', 'Power cable', 'Movement', 'Wheels']) },
      { label: 'NOISE / BODY CONDITION', value: getGroupedStatus(rawChecks, ['Noise', 'Body', 'Body condition', 'Housing']) },
      { label: 'PRESSURE HOSE / NOZZLE / LEAKAGE', value: getGroupedStatus(rawChecks, ['Pressure hose', 'Hose', 'Nozzle', 'Leakage', 'Damage / leakage']) }
    ];
  }
  if (cleanName.includes('HEPA FILTER')) {
    return [
      { label: 'CABLE / PLUG / MOVEMENT', value: getGroupedStatus(rawChecks, ['Cable', 'Power cable', 'Plug', 'Movement', 'Wheels']) },
      { label: 'NOISE / BODY CONDITION / FILTER', value: getGroupedStatus(rawChecks, ['Noise', 'Body', 'Body condition', 'Filter', 'HEPA filter']) },
      { label: 'SUCTION / SAFETY LABEL', value: getGroupedStatus(rawChecks, ['Suction', 'Safety label', 'Dust container', 'Hose']) }
    ];
  }
  if (cleanName.includes('WET & DRY')) {
    return [
      { label: 'HOSE / PLUG / NOISE / CABLE', value: getGroupedStatus(rawChecks, ['Hose', 'Plug', 'Noise', 'Cable', 'Power cable', 'Motor noise']) },
      { label: 'TANK CONDITION / SUCTION', value: getGroupedStatus(rawChecks, ['Tank condition', 'Suction', 'Float valve']) },
      { label: 'LEAKAGE / MOVEMENT / SWITCH', value: getGroupedStatus(rawChecks, ['Leakage', 'Movement', 'Damage / leakage', 'Switch', 'ON/OFF switch']) }
    ];
  }
  if (cleanName.includes('DRY VACUUM')) {
    return [
      { label: 'PLUG / CABLE / NOISE', value: getGroupedStatus(rawChecks, ['Plug', 'Cable', 'Power cable', 'Noise', 'Motor noise']) },
      { label: 'SUCTION / BODY CONDITION', value: getGroupedStatus(rawChecks, ['Suction', 'Body', 'Body condition', 'Filter', 'Dust container']) },
      { label: 'MOVEMENT / HOSE / SWITCH', value: getGroupedStatus(rawChecks, ['Movement', 'Wheels', 'Hose', 'Switch', 'ON/OFF switch']) }
    ];
  }
  if (cleanName.includes('SINGLE DISK') || cleanName.includes('SCRUBBING')) {
    return [
      { label: 'PLUG / CABLE / NOISE', value: getGroupedStatus(rawChecks, ['Plug', 'Cable', 'Power cable', 'Noise', 'Motor']) },
      { label: 'HANDLE & SWITCH CONTROL', value: getGroupedStatus(rawChecks, ['Handle', 'Water tank', 'Water flow', 'Switch', 'ON/OFF switch']) },
      { label: 'PAD HOLDER / BRUSH / MOVEMENT', value: getGroupedStatus(rawChecks, ['Pad holder', 'Brush', 'Movement', 'Squeegee', 'Wheels']) }
    ];
  }
  if (cleanName.includes('ELCB')) {
    return [
      { label: 'TEST BUTTON / CABLE CONNECTION', value: getGroupedStatus(rawChecks, ['Test button', 'Test function', 'Cable connection', 'Cable']) },
      { label: 'OVERHEATING / PHYSICAL CONDITION', value: getGroupedStatus(rawChecks, ['Overheating', 'Physical condition', 'Housing', 'Damage']) },
      { label: 'INDICATOR LIGHT / SWITCH WORKING', value: getGroupedStatus(rawChecks, ['Indicator light', 'Switch working', 'Switch condition', 'Trip function', 'Reset function']) }
    ];
  }
  if (cleanName.includes('EXTENSION')) {
    return [
      { label: 'PLUG TOP & SOCKET / CABLE INSULATION', value: getGroupedStatus(rawChecks, ['Plug', 'Socket', 'Cable damage', 'Cable insulation', 'Earth pin']) },
      { label: 'CONNECTIONS & WIRING QUALITY', value: getGroupedStatus(rawChecks, ['Loose connection', 'Wiring', 'Connector', 'Switch']) },
      { label: 'PHYSICAL DAMAGE / WEAR & TEAR', value: getGroupedStatus(rawChecks, ['Overheating signs', 'Damage', 'Cuts / damage', 'Burn marks']) }
    ];
  }
  
  if (Array.isArray(rawChecks)) {
    const items = rawChecks.map(it => it.item || it.name || 'Check');
    const group1 = items.slice(0, Math.ceil(items.length / 3));
    const group2 = items.slice(Math.ceil(items.length / 3), Math.ceil((2 * items.length) / 3));
    const group3 = items.slice(Math.ceil((2 * items.length) / 3));
    return [
      { label: (group1.slice(0, 3).join(' / ') || 'SAFETY & POWER').toUpperCase(), value: getGroupedStatus(rawChecks, group1) },
      { label: (group2.slice(0, 3).join(' / ') || 'BODY & MECHANICAL').toUpperCase(), value: getGroupedStatus(rawChecks, group2) },
      { label: (group3.slice(0, 3).join(' / ') || 'OPERATION & CONTROLS').toUpperCase(), value: getGroupedStatus(rawChecks, group3) }
    ];
  }

  const keys = Object.keys(rawChecks || {});
  if (keys.length === 0) {
    return [
      { label: 'PLUG / CABLE / NOISE', value: 'GOOD' },
      { label: 'HANDLE & SWITCH CONTROL', value: 'GOOD' },
      { label: 'PAD HOLDER / BRUSH / MOVEMENT', value: 'GOOD' }
    ];
  }
  if (keys.length <= 3) {
    return keys.map(k => {
      const v = String(rawChecks[k] || 'good').toLowerCase();
      const val: 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' | 'N/A' = 
        (v === 'unsafe' || v === 'not ok' || v === 'fail') ? 'UNSAFE/FAIL' :
        (v === 'need_attention' || v === 'attention') ? 'NEED ATTENTION' : 'GOOD';
      return {
        label: k.toUpperCase(),
        value: val
      };
    });
  }
  
  const split1 = Math.ceil(keys.length / 3);
  const split2 = Math.ceil((keys.length - split1) / 2) + split1;
  const group1 = keys.slice(0, split1);
  const group2 = keys.slice(split1, split2);
  const group3 = keys.slice(split2);
  
  return [
    { label: group1.map(k => k.toUpperCase()).slice(0, 3).join(' / '), value: getGroupedStatus(rawChecks, group1) },
    { label: group2.map(k => k.toUpperCase()).slice(0, 3).join(' / '), value: getGroupedStatus(rawChecks, group2) },
    { label: group3.map(k => k.toUpperCase()).slice(0, 3).join(' / '), value: getGroupedStatus(rawChecks, group3) }
  ];
};

/**
 * Builds the official 1-Page A4 jsPDF instance for Machine Visual Inspection & Verification
 * Strictly locked to PAGE 1 OF 1. Never splits onto multiple pages.
 */
export const buildVisualInspectionPdfDoc = (inspection: any, config?: SystemConfig | null): jsPDF => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const brandName = 'MKS CLEANING';
  const siteName = config?.siteName || 'MKS SITE OPERATIONS';
  const supervisorName = inspection.supervisorName || config?.supervisorName || BRAND.supervisorName || 'MD JOY HOSSEN';
  const supervisorDesignation = config?.supervisorDesignation || 'CLEANER SUPERVISOR';

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 9;

  let reportDate = format(new Date(), 'dd/MM/yyyy');
  if (inspection.inspectionDate || inspection.date) {
    try {
      reportDate = format(parseISO(inspection.inspectionDate || inspection.date), 'dd/MM/yyyy');
    } catch {
      reportDate = String(inspection.inspectionDate || inspection.date);
    }
  }

  const weekRef = inspection.weekEnding || inspection.week || `WEEK ${format(new Date(), 'ww')}`;

  // --- 1. HEADER (CENTERED BLUE TITLES) ---
  doc.setTextColor(27, 67, 109); // Dark Blue `#1B436D`
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MACHINE VISUAL INSPECTION & VERIFICATION', pageWidth / 2, 13.5, { align: 'center' });
  
  doc.setFontSize(8.5);
  doc.text(`${brandName} - OPERATIONAL SAFETY COMPLIANCE`, pageWidth / 2, 18.2, { align: 'center' });
  
  // Thin blue separator line
  doc.setDrawColor(27, 67, 109);
  doc.setLineWidth(0.4);
  doc.line(margin, 20.8, pageWidth - margin, 20.8);

  // --- 2. METADATA BAR (DATE | WEEK | SITE) ---
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, 22.5, pageWidth - (margin * 2), 5.5, 'FD');

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  
  const col1W = 55;
  const col2W = 55;
  const col3W = pageWidth - (margin * 2) - col1W - col2W;

  doc.text(`DATE: ${reportDate}`, margin + col1W / 2, 26.2, { align: 'center' });
  doc.line(margin + col1W, 22.5, margin + col1W, 28.0);
  
  doc.text(`WEEK: ${weekRef.toUpperCase()}`, margin + col1W + col2W / 2, 26.2, { align: 'center' });
  doc.line(margin + col1W + col2W, 22.5, margin + col1W + col2W, 28.0);
  
  doc.text(`SITE: ${siteName.toUpperCase()}`, margin + col1W + col2W + col3W / 2, 26.2, { align: 'center' });

  // Prepare machines array
  const rawMachines: any[] = inspection.machines || [];
  
  // Canonical sort order matching reference Section 8 diagram:
  // 1. Single Disk, 2. ELCB, 3. Water Jet, 4. HEPA Vacuum, 5. ELCB, 6. Wet & Dry, 7. Walk-Behind, 8. Dry Vacuum, 9. Extension Wire, 10. Scrubbing Machine
  const preferredOrder = [
    'single disk',
    'elcb (1)',
    'elcb 1',
    'water jet',
    'hepa filter',
    'hepa',
    'elcb (2)',
    'elcb 2',
    'wet & dry',
    'walk-behind',
    'walk behind',
    'dry vacuum',
    'extension wire',
    'scrubbing machine'
  ];

  const sortedMachines = [...rawMachines].sort((a, b) => {
    const aName = (a.machineName || a.name || '').toLowerCase();
    const bName = (b.machineName || b.name || '').toLowerCase();
    const idxA = preferredOrder.findIndex(k => aName.includes(k));
    const idxB = preferredOrder.findIndex(k => bName.includes(k));
    const orderA = idxA === -1 ? 99 : idxA;
    const orderB = idxB === -1 ? 99 : idxB;
    return orderA - orderB;
  });

  // Calculate machine statuses & checklist rows
  const evaluatedMachines = sortedMachines.map((m, idx) => {
    const cleanName = getCleanMachineName(m.machineName || m.name, idx);
    const rows = getGroupedChecklist(cleanName, m.visualChecks || m.items);
    
    // Auto status calculation
    let autoStatus: 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' = 'GOOD';
    if (rows.some(r => r.value === 'UNSAFE/FAIL')) {
      autoStatus = 'UNSAFE/FAIL';
    } else if (rows.some(r => r.value === 'NEED ATTENTION')) {
      autoStatus = 'NEED ATTENTION';
    }

    return {
      raw: m,
      cleanName,
      rows,
      overallStatus: autoStatus
    };
  });

  // --- 3. SUMMARY DASHBOARD (4 EQUAL BOXES) ---
  const total = evaluatedMachines.length;
  const good = evaluatedMachines.filter(m => m.overallStatus === 'GOOD').length;
  const attention = evaluatedMachines.filter(m => m.overallStatus === 'NEED ATTENTION').length;
  const unsafe = evaluatedMachines.filter(m => m.overallStatus === 'UNSAFE/FAIL').length;

  const boxW = (pageWidth - (margin * 2)) / 4;
  const summaryY = 30.0;
  const summaryH = 8.5;

  const drawSummaryBox = (label: string, val: number, x: number, txtColor: [number, number, number]) => {
    doc.setFillColor(240, 249, 255); // `#F0F9FF`
    doc.rect(x, summaryY, boxW, summaryH, 'F');
    doc.setDrawColor(186, 230, 253); // `#BAE6FD`
    doc.setLineWidth(0.3);
    doc.rect(x, summaryY, boxW, summaryH, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);
    doc.text(label, x + boxW / 2, summaryY + 3.0, { align: 'center' });

    doc.setFontSize(9.5);
    doc.setTextColor(...txtColor);
    doc.text(val.toString(), x + boxW / 2, summaryY + 7.2, { align: 'center' });
  };

  drawSummaryBox('MACHINES CHECKED', total, margin, [27, 67, 109]);
  drawSummaryBox('GOOD CONDITION', good, margin + boxW, [4, 120, 87]);
  drawSummaryBox('NEED ATTENTION', attention, margin + boxW * 2, [217, 119, 6]);
  drawSummaryBox('UNSAFE/FAIL', unsafe, margin + boxW * 3, [225, 29, 72]);

  // --- 4. COMPACT 2-COLUMN GRID OF MACHINE CARDS (STRICT 1-PAGE BUDGET) ---
  const startY = 40.5;
  const colWidth = 93;
  const colGap = 6;
  const numRows = Math.max(1, Math.ceil(evaluatedMachines.length / 2));

  // Dynamic sizing based on row count to ensure perfect vertical proportions
  let cardHeight = 23.5;
  let cardGap = 3.2;
  let cardHeaderHeight = 6.0;
  let cardRowHeight = 5.8;

  if (numRows <= 4) {
    cardHeight = 26.5;
    cardGap = 4.0;
    cardHeaderHeight = 6.4;
    cardRowHeight = 6.7;
  } else if (numRows === 5) {
    cardHeight = 23.0;
    cardGap = 3.2;
    cardHeaderHeight = 5.8;
    cardRowHeight = 5.73;
  } else if (numRows === 6) {
    cardHeight = 20.0;
    cardGap = 2.5;
    cardHeaderHeight = 5.2;
    cardRowHeight = 4.93;
  } else {
    // 7 or more rows
    cardGap = 1.8;
    cardHeight = Math.floor((185 - (numRows - 1) * cardGap) / numRows);
    cardHeaderHeight = 4.8;
    cardRowHeight = (cardHeight - cardHeaderHeight) / 3;
  }

  evaluatedMachines.forEach((m, idx) => {
    // Row-major 2-column layout matching the user prompt:
    // Left: 1, 3, 5, 7, 9 | Right: 2, 4, 6, 8, 10
    const col = idx % 2;
    const rowIndex = Math.floor(idx / 2);

    const cardX = margin + col * (colWidth + colGap);
    const cardY = startY + rowIndex * (cardHeight + cardGap);

    // Card outer border
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(cardX, cardY, colWidth, cardHeight, 'S');

    // Card header bar
    doc.setFillColor(27, 67, 109);
    doc.rect(cardX, cardY, colWidth, cardHeaderHeight, 'F');

    // Header text
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.text(`${idx + 1}. ${m.cleanName}`, cardX + 3, cardY + cardHeaderHeight * 0.68);

    // Status Pill in card header
    let headerPillColor = [16, 185, 129]; // emerald
    if (m.overallStatus === 'NEED ATTENTION') headerPillColor = [245, 158, 11];
    if (m.overallStatus === 'UNSAFE/FAIL') headerPillColor = [239, 68, 68];
    doc.setTextColor(headerPillColor[0], headerPillColor[1], headerPillColor[2]);
    doc.setFontSize(6.0);
    doc.text(m.overallStatus, cardX + colWidth - 3, cardY + cardHeaderHeight * 0.68, { align: 'right' });

    // 3 Checklist rows
    m.rows.forEach((r, rowIdx) => {
      const rowY = cardY + cardHeaderHeight + rowIdx * cardRowHeight;

      // Row separator line
      if (rowIdx < 2) {
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(cardX, rowY + cardRowHeight, cardX + colWidth, rowY + cardRowHeight);
      }

      // Checklist item label
      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.text(r.label, cardX + 3, rowY + cardRowHeight * 0.65);

      // Status text
      let verdictColor = [5, 150, 105]; // Green
      if (r.value === 'NEED ATTENTION') verdictColor = [217, 119, 6];
      if (r.value === 'UNSAFE/FAIL') verdictColor = [225, 29, 72];
      if (r.value === 'N/A') verdictColor = [100, 116, 139];

      doc.setTextColor(verdictColor[0], verdictColor[1], verdictColor[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text(r.value, cardX + colWidth - 3, rowY + cardRowHeight * 0.65, { align: 'right' });
    });
  });

  // --- 5. SUPERVISOR DECLARATION (YELLOW/ORANGE BANNER) ---
  const cardsTotalHeight = numRows * cardHeight + (numRows - 1) * cardGap;
  const declY = Math.min(252, startY + cardsTotalHeight + 4.5);
  const declH = 7.2;

  doc.setFillColor(254, 243, 199); // light orange `#FEF3C7`
  doc.rect(margin, declY, pageWidth - (margin * 2), declH, 'F');
  doc.setDrawColor(253, 230, 138); // `#FDE68A`
  doc.setLineWidth(0.3);
  doc.rect(margin, declY, pageWidth - (margin * 2), declH, 'S');

  doc.setTextColor(180, 83, 9); // dark amber
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(6.8);
  doc.text('SUPERVISOR DECLARATION: ', margin + 3, declY + 4.6);
  
  const declPrefixW = doc.getTextWidth('SUPERVISOR DECLARATION: ');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.6);

  const declarationText = unsafe > 0
    ? '“Machine inspection completed. One or more machines require corrective action before safe operational use.”'
    : '“All machines have been visually inspected and found to be in safe working condition for operational use.”';

  doc.text(declarationText, margin + 3 + declPrefixW, declY + 4.6);

  // Divider line
  const divY = declY + declH + 2.5;
  doc.setDrawColor(27, 67, 109);
  doc.setLineWidth(0.35);
  doc.line(margin, divY, pageWidth - margin, divY);

  // --- 6. SIGNATURE SECTION (CHECKED BY & VERIFIED BY) ---
  const sigY = divY + 3.2;
  
  // Left: Checked By
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Checked By:', margin, sigY);

  const signatureImage = inspection.signature || config?.signature?.image;
  if (signatureImage) {
    try {
      doc.addImage(signatureImage, 'PNG', margin, sigY + 1.2, 32, 9);
    } catch (e) {
      console.warn('Could not add signature image', e);
    }
  }

  const nameUpper = supervisorName.toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(nameUpper, margin, sigY + 13.5);
  
  // Draw name underline
  const nameW = doc.getTextWidth(nameUpper);
  doc.setLineWidth(0.3);
  doc.setDrawColor(15, 23, 42);
  doc.line(margin, sigY + 14.5, margin + nameW, sigY + 14.5);

  // Supervisor designation
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text(supervisorDesignation.toUpperCase(), margin, sigY + 18.2);

  // Right: Verified By PIC
  const clientX = pageWidth - margin - 75;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Verified By (PIC):', clientX, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('Name: ____________________________', clientX, sigY + 8);
  doc.text('Signature: ________________________', clientX, sigY + 14);
  doc.text('Date: ____________________________', clientX, sigY + 20);

  // --- 7. FOOTER (MKS CLEANING • Page 1 of 1) ---
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`${brandName} • Operational Safety & Inspection Record • Page 1 of 1`, pageWidth / 2, pageHeight - 6.5, { align: 'center' });

  // STRICT GUARANTEE: Never allow more than 1 page
  if (doc.getNumberOfPages() > 1) {
    while (doc.getNumberOfPages() > 1) {
      doc.deletePage(doc.getNumberOfPages());
    }
  }

  return doc;
};

export const generateVisualInspectionReport = (inspection: any, config?: SystemConfig | null, customFilename?: string) => {
  const doc = buildVisualInspectionPdfDoc(inspection, config);
  const siteName = config?.siteName || 'MKS';
  const weekRef = inspection.weekEnding || inspection.week || 'WEEKLY';
  const filename = customFilename || `Machine_Visual_Inspection_${siteName}_${weekRef}.pdf`;
  doc.save(filename);
  return doc;
};

export const generateMachineWeeklyReport = (inspection: any, config?: SystemConfig | null) => {
  // Redirect to new visual report if data structure matches
  if (inspection.machines?.[0]?.visualChecks) {
    return generateVisualInspectionReport(inspection, config);
  }
  // ... rest of legacy code ...
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;
  
  // 1. Header Section - Highly Professional
  // Logo (Top Left)
  try {
    doc.addImage(BRAND.logo, 'PNG', margin, 10, 18, 18);
  } catch (e) {
    doc.setDrawColor(200);
    doc.rect(margin, 10, 18, 18);
  }

  // Report Title (Right Aligned)
  doc.setTextColor(15, 23, 42); // slate-900
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('WEEKLY MACHINE INSPECTION & VERIFICATION', pageWidth - margin, 18, { align: 'right' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100);
  doc.text('CLIENT VERIFICATION DOCUMENT • MKS SITE', pageWidth - margin, 24, { align: 'right' });

  // Divider Line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.5);
  doc.line(margin, 32, pageWidth - margin, 32);

  // Metadata Grid
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  
  // Left side info
  doc.setFont('helvetica', 'bold');
  doc.text('SITE LOCATION:', margin, 42);
  doc.setFont('helvetica', 'normal');
  doc.text('MKS CLEANING OPERATION', margin + 35, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('INSPECTION DATE:', margin, 48);
  doc.setFont('helvetica', 'normal');
  doc.text(format(parseISO(inspection.inspectionDate), 'dd MMMM yyyy'), margin + 35, 48);

  // Right side info
  doc.setFont('helvetica', 'bold');
  doc.text('REPORT REFERENCE:', pageWidth / 2 + 10, 42);
  doc.setFont('helvetica', 'normal');
  doc.text(`MWI-${inspection.weekEnding}-${inspection.id?.substring(0, 4).toUpperCase() || 'REF'}`, pageWidth / 2 + 50, 42);

  doc.setFont('helvetica', 'bold');
  doc.text('CHECKED BY:', pageWidth / 2 + 10, 48);
  doc.setFont('helvetica', 'normal');
  doc.text(inspection.supervisorName, pageWidth / 2 + 50, 48);

  // 2. Summary Section - Professional Dashboard Style
  const summaryY = 58;
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(margin, summaryY, pageWidth - (margin * 2), 25, 'F');
  
  const total = inspection.machines.length;
  const good = inspection.machines.filter((m: any) => m.status === 'good').length;
  const repair = inspection.machines.filter((m: any) => m.status === 'repair_needed').length;
  const urgent = inspection.machines.filter((m: any) => m.status === 'replace_immediately').length;

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text('EXECUTIVE SAFETY & COMPLIANCE SUMMARY', margin + 5, summaryY + 8);
  
  const drawStat = (label: string, value: number, x: number) => {
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(label, x, summaryY + 14);
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(value.toString(), x, summaryY + 21);
  };

  const statWidth = (pageWidth - (margin * 2)) / 4;
  drawStat('TOTAL ASSETS', total, margin + 10);
  drawStat('GOOD CONDITION', good, margin + 10 + statWidth);
  drawStat('NEED REPAIR', repair, margin + 10 + statWidth * 2);
  drawStat('URGENT REPLACE', urgent, margin + 10 + statWidth * 3);

  // 3. Detailed Inspection Table
  // We need to flatten the checkpoints for the table
  const tableData: any[] = [];
  inspection.machines.forEach((m: any) => {
    if (m.checkpoints && Array.isArray(m.checkpoints) && m.checkpoints.length > 0) {
      m.checkpoints.forEach((cp: any, cpIdx: number) => {
        tableData.push([
          cpIdx === 0 ? m.machineName : '', // Show name only once per machine
          cp.name,
          cp.status.toUpperCase().replace('_', ' '),
          cp.status !== 'good' ? 'ISSUE DETECTED' : 'NONE',
          cp.status === 'repair_needed' ? 'REPAIR' : cp.status === 'replace_immediately' ? 'REPLACE' : 'MONITOR',
          cpIdx === 0 ? (m.remarks || '-') : ''
        ]);
      });
    } else {
      // Fallback for legacy records without checkpoints or different structure
      tableData.push([
        m.machineName,
        'General Assessment',
        (m.status || 'N/A').toUpperCase().replace('_', ' '),
        (m.status && m.status !== 'good') ? 'ISSUE DETECTED' : 'NONE',
        (m.status === 'repair_needed' || m.status === 'repair') ? 'REPAIR' : 
        (m.status === 'replace_immediately' || m.status === 'broken' || m.status === 'not_functional') ? 'REPLACE' : 'MONITOR',
        m.remarks || '-'
      ]);
    }
  });

  autoTable(doc, {
    startY: 90,
    head: [['MACHINE NAME', 'INSPECTION POINT', 'STATUS', 'REMARKS/FINDINGS', 'ACTION REQUIRED']],
    body: tableData,
    theme: 'grid',
    headStyles: { 
      fillColor: [15, 23, 42], 
      textColor: [255, 255, 255], 
      fontSize: 8, 
      fontStyle: 'bold',
      cellPadding: 4,
      valign: 'middle'
    },
    styles: { 
      fontSize: 7.5, 
      cellPadding: 3,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.1
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 35 },
      1: { cellWidth: 40 },
      2: { halign: 'center', cellWidth: 25 },
      3: { cellWidth: 'auto' },
      4: { halign: 'center', cellWidth: 30 }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 2) {
          if (data.cell.raw === 'GOOD') data.cell.styles.textColor = [5, 150, 105];
          if (data.cell.raw === 'REPAIR NEEDED') data.cell.styles.textColor = [217, 119, 6];
          if (data.cell.raw === 'REPLACE IMMEDIATELY') data.cell.styles.textColor = [220, 38, 38];
        }
      }
    }
  });

  let finalY = (doc as any).lastAutoTable.finalY + 15;

  // New Page check
  if (finalY > pageHeight - 80) {
    doc.addPage();
    finalY = 20;
  }

  // 4. Client Advisory Section
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, finalY, pageWidth - (margin * 2), 25, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, finalY, pageWidth - (margin * 2), 25, 'S');
  
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('CLIENT MAINTENANCE ADVISORY:', margin + 5, finalY + 8);
  
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const splitRecs = doc.splitTextToSize(inspection.maintenanceRecommendations || 'Systematic inspection completed. All equipment verified for safe operation at MKS site premises.', pageWidth - (margin * 2) - 10);
  doc.text(splitRecs, margin + 5, finalY + 15);

  finalY += 45;

  // 5. Professional Signature Section
  drawSignatureBlock(doc, finalY, config);

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  const footerText = `${BRAND.name} • Engineering & Facilities Management Record • ${format(new Date(), 'yyyy-MM-dd HH:mm')}`;
  doc.text(footerText, pageWidth / 2, pageHeight - 10, { align: 'center' });

  doc.save(`MWI_Report_${inspection.weekEnding}_MKS.pdf`);
};

export const generateClientReport = (data: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;
  const supervisorDesignation = config?.supervisorDesignation || 'Site Supervisor';

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  // --- POLISHED HEADER ---
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 30, 30);
  } catch (e) {
    doc.setDrawColor(255);
    doc.rect(margin, 5, 30, 30);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(data.title.toUpperCase(), pageWidth - margin, 18, { align: 'right' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName.toUpperCase()} SERVICE OPERATIONS`, pageWidth - margin, 26, { align: 'right' });
  
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225); // slate-300
  const displayDate = data.date ? format(parseISO(data.date), 'EEEE, dd MMMM yyyy') : format(new Date(), 'EEEE, dd MMMM yyyy');
  doc.text(`REPORTING DATE: ${displayDate.toUpperCase()}   |   SITE: ${data.siteName.toUpperCase()}`, pageWidth - margin, 34, { align: 'right' });

  let currentY = 55;

  // --- 1. EXECUTIVE REMARKS ---
  if (data.sections.remarks && data.remarks) {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('EXECUTIVE SUMMARY & OBSERVATIONS', margin, currentY);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const splitRemarks = doc.splitTextToSize(data.remarks, pageWidth - (margin * 2));
    doc.text(splitRemarks, margin, currentY + 8);
    currentY += (splitRemarks.length * 5) + 15;
  }

  // --- 2. MANPOWER SUMMARY ---
  if (data.sections.manpowerSummary && data.attendance) {
    if (currentY > pageHeight - 60) { doc.addPage(); currentY = 20; }
    
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('MANPOWER ATTENDANCE OVERVIEW', margin, currentY);

    const att = data.attendance;
    const body = [
      ['PRESENT STAFF', att.present || 0, 'MEDICAL LEAVE (MC)', att.mc || 0],
      ['SUPPORT (INBOUND)', att.supportIn || 0, 'ABSENT (A)', att.absent || 0],
      ['EMERGENCY DEPLOY', att.emergency || 0, 'UNPAID LEAVE (UPL)', att.upl || 0],
      ['SUPPORT (OUTBOUND)', att.supportOut || 0, 'OFF DAY', att.offDay || 0],
    ];

    autoTable(doc, {
      startY: currentY + 6,
      head: [['ONSITE DEPLOYMENT', 'QTY', 'EXCEPTIONS', 'QTY']],
      body: body,
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], fontSize: 8, halign: 'center' },
      styles: { fontSize: 8.5, cellPadding: 3 },
      columnStyles: {
        0: { fontStyle: 'bold', fillColor: [248, 250, 252] },
        1: { halign: 'center' },
        2: { fontStyle: 'bold', fillColor: [248, 250, 252] },
        3: { halign: 'center' }
      },
      margin: { left: margin, right: margin }
    });

    currentY = (doc as any).lastAutoTable.finalY + 15;

    // Optional detailed names toggle (sensitive)
    if (!data.hideSensitive.attendanceDetails && att.workers) {
      const activeWorkers = att.workers.filter((w: any) => ['present', 'support_in', 'emergency'].includes(w.status));
      autoTable(doc, {
        startY: currentY,
        head: [['#', 'STAFF NAME', 'ASSIGNED AREA', 'STATUS']],
        body: activeWorkers.map((w: any, i: number) => [i + 1, w.name.toUpperCase(), w.areas?.join(', ') || 'GENERAL', w.status.toUpperCase()]),
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], fontSize: 7 },
        styles: { fontSize: 7.5, cellPadding: 2.5 },
        margin: { left: margin, right: margin }
      });
      currentY = (doc as any).lastAutoTable.finalY + 15;
    }
  }

  // --- 3. AREA COVERAGE (SUPERVISOR CHECKS) ---
  if (data.sections.areaCoverage && data.checks && data.checks.length > 0) {
    if (currentY > pageHeight - 60) { doc.addPage(); currentY = 20; }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('AREA INSPECTION & HYGIENE STATUS', margin, currentY);

    autoTable(doc, {
      startY: currentY + 6,
      head: [['LOCATION', 'AREA TYPE', 'STATUS', 'OBSERVATION']],
      body: data.checks.map((c: any) => [
        c.location.toUpperCase(),
        c.areaType.toUpperCase(),
        c.status.toUpperCase().replace('_', ' '),
        data.hideSensitive.complaints ? 'SATISFACTORY' : (c.complaint || c.notes || 'CLEAN')
      ]),
      theme: 'striped',
      headStyles: { fillColor: [15, 23, 42], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 3 },
      columnStyles: {
        2: { halign: 'center', fontStyle: 'bold' }
      },
      margin: { left: margin, right: margin }
    });
    currentY = (doc as any).lastAutoTable.finalY + 15;
  }

  // --- 4. WORK STATUS LOG (TASK LOGS) ---
  if (data.sections.workStatus && data.tasks && data.tasks.length > 0) {
    if (currentY > pageHeight - 60) { doc.addPage(); currentY = 20; }

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('COMPLETED SERVICE ACTIVITIES', margin, currentY);

    autoTable(doc, {
      startY: currentY + 6,
      head: [['TIME', 'ACTIVITY / TASK DESCRIPTION', 'LOCATION', 'FREQUENCY']],
      body: data.tasks.map((t: any) => [
        format(toDate(t.completedAt), 'HH:mm'),
        t.taskName,
        t.area,
        t.frequency?.toUpperCase()
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 3 },
      margin: { left: margin, right: margin }
    });
    currentY = (doc as any).lastAutoTable.finalY + 25;
  }

  // --- SIGNATURES ---
  drawSignatureBlock(doc, currentY, config);

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(`${brandName} • Professional Operational Report • Generated ${format(new Date(), 'dd-MM-yyyy HH:mm')}`, pageWidth / 2, pageHeight - 10, { align: 'center' });

  doc.save(`${data.title.replace(/\s+/g, '_')}_${data.date}.pdf`);
};

export const generateCustomerAttendancePDF = (data: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;
  const supervisorDesignation = config?.supervisorDesignation || 'Site Supervisor';

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  // Header 
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 45, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 7, 30, 30);
  } catch (e) {}

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.text(data.title.toUpperCase(), pageWidth - margin, 20, { align: 'right' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName.toUpperCase()} - OPERATIONAL LOG`, pageWidth - margin, 28, { align: 'right' });
  
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`REPORT FOR: ${format(parseISO(data.date), 'EEEE, dd MMMM yyyy').toUpperCase()}`, pageWidth - margin, 36, { align: 'right' });

  // Summary Bar
  let currentY = 55;
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 20, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 20, 'S');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('TOTAL MANPOWER COUNT:', margin + 5, currentY + 12);
  doc.setFontSize(14);
  doc.text(data.manpowerCount, margin + 55, currentY + 13);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(`Target: ${data.summary.target} | Actual: ${data.summary.present + data.summary.support} | Shortage: ${data.summary.shortage}`, pageWidth - margin - 5, currentY + 12, { align: 'right' });

  currentY += 30;

  // Staff Table
  autoTable(doc, {
    startY: currentY,
    head: [['#', 'STAFF NAME / IDENTIFICATION', 'ASSIGNED OPERATION AREA', 'STATUS TYPE']],
    body: data.workers.map((w: any, i: number) => [i + 1, w.name.toUpperCase(), w.area.toUpperCase(), w.status.toUpperCase()]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8 },
    styles: { fontSize: 8.5, cellPadding: 3.5 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { fontStyle: 'bold' }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 15;

  // Remarks
  if (data.remarks) {
    if (currentY > pageHeight - 40) { doc.addPage(); currentY = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('SUPERVISOR REMARKS & OBSERVATIONS', margin, currentY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const splitRemarks = doc.splitTextToSize(data.remarks, pageWidth - (margin * 2));
    doc.text(splitRemarks, margin, currentY + 8);
    currentY += (splitRemarks.length * 5) + 20;
  }

  // Signatures
  drawSignatureBlock(doc, currentY, config);

  doc.save(`Customer_Attendance_${data.date}.pdf`);
};

export const generateMonthlyAttendancePDF = (staff: any[], attendance: any[], month: Date, config?: SystemConfig | null) => {
  const doc = new jsPDF({ orientation: 'landscape' });
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const monthName = format(month, 'MMMM yyyy');

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 30, 30);
  } catch (e) {}

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.text('MONTHLY ATTENDANCE PERFORMANCE REPORT', pageWidth - margin, 18, { align: 'right' });
  
  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName.toUpperCase()} - PERIOD: ${monthName.toUpperCase()}`, pageWidth - margin, 28, { align: 'right' });

  // Stats Dashboard
  const activeAttendance = attendance.filter(a => format(parseISO(a.date), 'MM-yyyy') === format(month, 'MM-yyyy'));
  const avgManpower = activeAttendance.reduce((acc, curr) => acc + (curr.present || 0) + (curr.supportIn || 0), 0) / (activeAttendance.length || 1);
  const totalMC = activeAttendance.reduce((acc, curr) => acc + (curr.mc || 0), 0);
  const totalAbsent = activeAttendance.reduce((acc, curr) => acc + (curr.absent || 0), 0);

  let currentY = 55;
  const boxWidth = (pageWidth - (margin * 2)) / 4;
  
  const drawStat = (label: string, value: string, x: number) => {
    doc.setFillColor(248, 250, 252);
    doc.rect(x, currentY, boxWidth - 5, 20, 'F');
    doc.setTextColor(100);
    doc.setFontSize(8);
    doc.text(label, x + 5, currentY + 7);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.text(value, x + 5, currentY + 16);
  };

  drawStat('AVERAGE MANPOWER', avgManpower.toFixed(1), margin);
  drawStat('TOTAL MEDICAL LEAVE (MC)', totalMC.toString(), margin + boxWidth);
  drawStat('TOTAL ABSENTEEISM', totalAbsent.toString(), margin + boxWidth * 2);
  drawStat('WORKING DAYS RECORDED', activeAttendance.length.toString(), margin + boxWidth * 3);

  // Staff Table
  currentY += 30;
  
  const body = staff.map(s => {
    let p = 0, m = 0, a = 0, sup = 0;
    activeAttendance.forEach(att => {
      const w = att.workers?.find((w: any) => w.staffId === s.id);
      if (w) {
        if (['present', 'emergency'].includes(w.status)) p++;
        if (w.status === 'mc') m++;
        if (w.status === 'absent') a++;
        if (['support_in', 'support_out'].includes(w.status)) sup++;
      }
    });
    return [s.name.toUpperCase(), p, m, a, sup, p + m + a + sup];
  });

  autoTable(doc, {
    startY: currentY,
    head: [['STAFF NAME', 'PRESENT', 'MC', 'ABSENT', 'SUPPORT', 'TOTAL DAYS']],
    body: body,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], fontSize: 9 },
    styles: { fontSize: 8.5 },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center', fontStyle: 'bold' }
    }
  });

  doc.save(`Monthly_Attendance_${format(month, 'yyyy_MM')}.pdf`);
};

export const generateDailySupervisorReport = (checks: any[], config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const siteName = config?.siteName || 'MKS';
  const brandLogo = config?.logo || BRAND.logo;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;
  const supervisorDesignation = config?.supervisorDesignation || 'Site Supervisor';

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  const sortedChecks = [...checks].sort((a, b) => {
    return toDate(a.createdAt).getTime() - toDate(b.createdAt).getTime();
  });

  const reportDate = checks.length > 0 ? format(toDate(checks[0].createdAt), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy');

  // --- 1. PROFESSIONAL HEADER ---
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 30, 30);
  } catch (e) {}

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('DAILY AREA INSPECTION REPORT', pageWidth - margin, 18, { align: 'right' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName.toUpperCase()} - OPERATIONAL COMPLIANCE`, pageWidth - margin, 26, { align: 'right' });
  
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`DATE: ${reportDate}   |   SITE: ${siteName.toUpperCase()}   |   SUPERVISOR: ${supervisorName.toUpperCase()}`, pageWidth - margin, 34, { align: 'right' });

  let currentY = 55;

  // --- 2. INSPECTION SUMMARY DASHBOARD ---
  const total = checks.length;
  const clean = checks.filter(c => c.status === 'clean').length;
  const attention = checks.filter(c => c.status === 'needs_attention').length;
  const notClean = checks.filter(c => c.status === 'not_clean').length;
  const inProgress = checks.filter(c => c.status === 'in_progress').length;
  const issueFixed = checks.filter(c => c.status === 'issue_fixed').length;

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 22, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 22, 'S');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('INSPECTION SUMMARY', margin + 5, currentY + 8);

  const drawSmallStat = (label: string, value: number, x: number, color: [number, number, number]) => {
    doc.setFontSize(7);
    doc.setTextColor(100);
    doc.text(label, x, currentY + 14);
    doc.setFontSize(11);
    doc.setTextColor(...color);
    doc.text(value.toString(), x, currentY + 19);
  };

  const statStep = (pageWidth - (margin * 2)) / 5;
  drawSmallStat('TOTAL AREAS CHECKED', total, margin + 45, [15, 23, 42]);
  drawSmallStat('CLEAN', clean, margin + 45 + statStep, [5, 150, 105]);
  drawSmallStat('NEED ATTENTION', attention, margin + 45 + statStep * 2, [217, 119, 6]); // amber
  drawSmallStat('NOT CLEAN', notClean, margin + 45 + statStep * 3, [225, 29, 72]); // rose
  drawSmallStat('FIXED / PROGRESS', issueFixed + inProgress, margin + 45 + statStep * 4, [16, 185, 129]);

  currentY += 35;

  // --- 3. AREA INSPECTION DETAILS TABLE ---
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('AREA INSPECTION DETAILS', margin, currentY);

  autoTable(doc, {
    startY: currentY + 5,
    head: [['TIME', 'ZONE / AREA', 'STATUS', 'OBSERVATION / ACTION']],
    body: sortedChecks.map(c => [
      format(toDate(c.createdAt), 'hh:mm a'),
      `${(c.location || '').toUpperCase()}${c.zone || c.areaType ? `\n(${String(c.zone || c.areaType).toUpperCase()})` : ''}`,
      c.status === 'clean' ? 'CLEAN' : 
      c.status === 'needs_attention' ? 'NEED ATTENTION' : 
      c.status === 'not_clean' ? 'NOT CLEAN' : 
      c.status.toUpperCase().replace('_', ' '),
      [c.remarks || c.notes || '', c.actionTaken ? `Action: ${c.actionTaken}` : '', c.cleanerInCharge ? `Cleaner: ${c.cleanerInCharge}` : '']
        .filter(Boolean)
        .join(' | ') || c.complaint || 'Verified Clean'
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 25, halign: 'center' },
      1: { fontStyle: 'bold', cellWidth: 50 },
      2: { halign: 'center', fontStyle: 'bold', cellWidth: 35 }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2) {
        const status = data.cell.raw as string;
        if (status === 'CLEAN') data.cell.styles.textColor = [5, 150, 105];
        if (status === 'NEED ATTENTION') data.cell.styles.textColor = [217, 119, 6];
        if (status === 'NOT CLEAN') data.cell.styles.textColor = [225, 29, 72];
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 15;

  // --- 4. COMPLAINT / NON-COMPLIANCE TABLE ---
  const complaints = sortedChecks.filter(c => c.status !== 'clean');
  if (complaints.length > 0) {
    if (currentY > pageHeight - 50) { doc.addPage(); currentY = 20; }
    
    doc.setTextColor(225, 29, 72);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('COMPLAINT / NON-COMPLIANCE', margin, currentY);

    autoTable(doc, {
      startY: currentY + 5,
      head: [['TIME', 'AREA', 'REPORTED ISSUE']],
      body: complaints.map(c => [
        format(toDate(c.createdAt), 'hh:mm a'),
        c.location.toUpperCase(),
        c.complaint || c.remarks || 'UNSPECIFIED ISSUE'
      ]),
      theme: 'grid',
      headStyles: { fillColor: [225, 29, 72], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 3 },
      columnStyles: {
        0: { cellWidth: 25, halign: 'center' },
        1: { cellWidth: 50 }
      }
    });
    currentY = (doc as any).lastAutoTable.finalY + 15;
  }

  // --- 5. ACTION TAKEN ---
  if (currentY > pageHeight - 70) { doc.addPage(); currentY = 20; }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('ACTION TAKEN', margin, currentY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  
  const relevantActions: string[] = [];
  sortedChecks
    .filter(c => (c.status === 'issue_fixed' || c.status === 'in_progress' || c.status === 'not_clean' || c.status === 'needs_attention'))
    .forEach(c => {
      if (c.remarks) {
        c.remarks.split('\n').forEach((line: string) => {
          const trimmed = line.trim();
          if (trimmed) {
            relevantActions.push(trimmed.startsWith('-') ? trimmed : `- ${trimmed}`);
          }
        });
      }
    });

  const defaultActions = sortedChecks.filter(c => c.status !== 'clean').length > 0
    ? ["- Personnel instructed to rectify identified issues immediately", "- Work site monitoring frequency increased for compliance"]
    : ["- Routine maintenance of cleaning standards maintained"];

  const actionText = relevantActions.length > 0 ? relevantActions.join('\n') : defaultActions.join('\n');
  const splitActions = doc.splitTextToSize(actionText, pageWidth - (margin * 2));
  doc.text(splitActions, margin, currentY + 8);
  
  currentY += (splitActions.length * 5) + 15;

  // --- 6. SUPERVISOR REMARKS ---
  if (currentY > pageHeight - 40) { doc.addPage(); currentY = 20; }
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('SUPERVISOR REMARKS', margin, currentY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  
  const issuesFound = complaints.length > 0;
  const remarksText = issuesFound 
    ? `Overall site cleaning is satisfactory. ${complaints.length} minor issues were identified and addressed during the cycle.`
    : "The site was found to be in well-maintained condition. All areas inspected met the required cleanliness standards.";
  
  const splitRemarks = doc.splitTextToSize(remarksText, pageWidth - (margin * 2));
  doc.text(splitRemarks, margin, currentY + 8);

  currentY += 25;

  // --- 6. SIGNATURES ---
  drawSignatureBlock(doc, currentY, config);

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(`${brandName} • Operational Inspection Record • ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth / 2, pageHeight - 10, { align: 'center' });

  doc.save(`Supervisor_Inpection_Report_${siteName}_${reportDate.replace(/\//g, '-')}.pdf`);
};

export const generateAttendanceReport = (attendance: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;
  const brandLogo = config?.logo || BRAND.logo;
  const targetPax = config?.targetPax || 12;

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 12;

  // --- CORPORATE HEADER ---
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 35, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 25, 25);
  } catch (e) {
    doc.setDrawColor(255);
    doc.rect(margin, 5, 25, 25);
  }
  
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(`${brandName} ATTENDANCE`, pageWidth - margin, 15, { align: 'right' });
  
  doc.setFontSize(10);
  doc.text('CLEANING TASKS MANAGER', pageWidth - margin, 22, { align: 'right' });
  
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  const displayDate = attendance.date ? format(parseISO(attendance.date), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy');
  doc.text(`REPORTING DATE: ${displayDate}   |   ID: ${attendance.id?.substring(0, 8).toUpperCase() || 'DAILY'}`, pageWidth - margin, 29, { align: 'right' });

  // --- 1. QUANTITATIVE ANALYSIS ---
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. MANPOWER QUANTITATIVE ANALYSIS', margin, 45);
  
  const present = attendance.present || 0;
  const supportIn = attendance.supportIn || 0;
  const emergency = attendance.emergency || 0;
  const mc = attendance.mc || 0;
  const absent = attendance.absent || 0;
  const upl = attendance.upl || 0;
  const off = attendance.offDay || 0;
  const supportOut = attendance.supportOut || 0;
  
  const totalBuffer = attendance.totalBuffer || 0;
  const bufferRemaining = attendance.bufferRemaining || 0;
  const availableBuffer = bufferRemaining; // This is (Total - Used - Unavailable)
  
  const onsitePax = present + supportIn + emergency;
  // If Onsite >= Target: No shortage (shortage = 0)
  const shortage = onsitePax < targetPax ? targetPax - onsitePax : 0;

  autoTable(doc, {
    startY: 50,
    head: [['CATEGORY', 'HC', 'EXCEPTIONS', 'HC', 'MANAGEMENT KPI', 'RESULT']],
    body: [
      ['ONSITE STAFF', present, 'ABSENT (A)', absent, 'TARGET MANPOWER', `${targetPax} PAX`],
      ['SUPPORT IN', supportIn, 'MEDICAL LEAVE (MC)', mc, 'TOTAL ONSITE', { content: onsitePax.toString(), styles: { fontStyle: 'bold', fillColor: [15, 23, 42], textColor: [255, 255, 255] } }],
      ['EMERGENCY', emergency, 'UNPAID LEAVE (UPL)', upl, 'MANPOWER GAP', { content: (onsitePax < targetPax ? 'SHORTAGE' : onsitePax > targetPax ? 'OVERSTAFF' : 'TARGET MET'), styles: { fontStyle: 'bold', textColor: onsitePax < targetPax ? [225, 29, 72] : [5, 150, 105] } }],
      ['SUPPORT OUT', supportOut, 'OFF DAY / OTHER', off, 'SHORTAGE COUNT', shortage]
    ],
    theme: 'grid',
    headStyles: { fillColor: [51, 65, 85], fontSize: 7.5, halign: 'center' },
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { halign: 'center' },
      2: { fontStyle: 'bold', fillColor: [248, 250, 252] },
      3: { halign: 'center' },
      4: { fontStyle: 'bold', fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      5: { halign: 'center' }
    }
  });

  let currentY = (doc as any).lastAutoTable.finalY + 12;

  // --- 2. ONSITE TEAM DEPLOYMENT ---
  if (currentY > pageHeight - 60) { doc.addPage(); currentY = 20; }
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('2. ONSITE REGULAR TEAM DEPLOYMENT', margin, currentY);

  const regularOnsite = (attendance.workers || [])
    .filter((w: any) => ['present', 'emergency'].includes(w.status));

  autoTable(doc, {
    startY: currentY + 5,
    head: [['#', 'STAFF NAME', 'TYPE', 'AREA ASSIGNMENT', 'STATUS']],
    body: regularOnsite.map((w: any, i: number) => [
      i + 1,
      w.name.toUpperCase(), 
      w.isFemale ? 'FEMALE WORKER' : 'MALE WORKER',
      w.areas?.join(', ').toUpperCase() || 'GENERAL / FLOATER', 
      w.status.toUpperCase().replace('_', ' ')
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], fontSize: 7, cellPadding: 2 },
    styles: { fontSize: 7.5, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { fontStyle: 'bold', cellWidth: 45 },
      2: { cellWidth: 35 },
      3: { cellWidth: 'auto' },
      4: { halign: 'center', textColor: [5, 150, 105], fontStyle: 'bold' }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 10;

  // --- 3. SUPPORT MOVEMENTS (IN & OUT) ---
  const movingIn = (attendance.workers || []).filter((w: any) => w.status === 'support_in');
  const movingOut = (attendance.workers || []).filter((w: any) => w.status === 'support_out');

  if (movingIn.length > 0 || movingOut.length > 0) {
    if (currentY > pageHeight - 40) { doc.addPage(); currentY = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('3. SUPPORT MOVEMENT (INBOUND & OUTBOUND)', margin, currentY);

    const supportBody = [
      ...movingIn.map(w => [w.name.toUpperCase(), 'INBOUND (SUPPORT IN)', w.areas?.join(', ').toUpperCase() || 'GENERAL OPS', '']),
      ...movingOut.map(w => [w.name.toUpperCase(), 'OUTBOUND (SUPPORT OUT)', w.destinationSite?.toUpperCase() || 'EXTERNAL SITE', 'TRANSFERRED'])
    ];

    autoTable(doc, {
      startY: currentY + 5,
      head: [['STAFF NAME', 'MOVEMENT TYPE', 'ASSIGNMENT / DESTINATION', '']],
      body: supportBody,
      theme: 'grid',
      headStyles: { fillColor: [37, 99, 235], fontSize: 7, cellPadding: 2 },
      styles: { fontSize: 7.5, cellPadding: 3 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 50 },
        1: { cellWidth: 40 },
        2: { cellWidth: 60 }
      }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;
  }

  // --- 4. BUFFER TEAM STATUS ---
  if (currentY > pageHeight - 50) { doc.addPage(); currentY = 20; }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('4. BUFFER TEAM & MANPOWER RESERVE STATUS', margin, currentY);

  autoTable(doc, {
    startY: currentY + 5,
    head: [['TOTAL BUFFER HC', 'SUPPORT IN (USED)', 'UNAVAILABLE / OFF', 'AVAILABLE NOW', 'UTILIZATION']],
    body: [[
      totalBuffer,
      supportIn,
      totalBuffer - supportIn - bufferRemaining,
      bufferRemaining,
      totalBuffer > 0 ? `${Math.round((supportIn / totalBuffer) * 100)}%` : '0%'
    ]],
    theme: 'grid',
    headStyles: { fillColor: [71, 85, 105], fontSize: 7.5, halign: 'center' },
    styles: { fontSize: 8, cellPadding: 4, halign: 'center' },
    columnStyles: {
      0: { fontStyle: 'bold' },
      3: { textColor: [5, 150, 105], fontStyle: 'bold' }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 2;

  // List Unavailable Buffer Staff if any
  const unavailableBuffer = (attendance.workers || []).filter((w: any) => w.assignmentType === 'Buffer' && ['mc', 'upl', 'absent'].includes(w.status));
  if (unavailableBuffer.length > 0) {
    autoTable(doc, {
      startY: currentY,
      head: [['UNAVAILABLE BUFFER STAFF', 'REASON / STATUS']],
      body: unavailableBuffer.map((w: any) => [w.name.toUpperCase(), w.destinationSite?.toUpperCase() || 'NOT SPECIFIED']),
      theme: 'grid',
      headStyles: { fillColor: [190, 18, 60], fontSize: 6.5, halign: 'left' },
      styles: { fontSize: 7, cellPadding: 2 },
      margin: { left: margin + 40 } // Indent to show it's sub-info
    });
    currentY = (doc as any).lastAutoTable.finalY + 12;
  } else {
    currentY += 10;
  }

  // --- 5. EXCEPTION LOG ---
  const exceptions = (attendance.workers || [])
    .filter((w: any) => ['mc', 'absent', 'upl', 'off'].includes(w.status) && w.assignmentType !== 'Buffer');

  if (exceptions.length > 0) {
    if (currentY > pageHeight - 40) { doc.addPage(); currentY = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('5. NON-ONSITE STAFF & LEAVE LOG', margin, currentY);

    autoTable(doc, {
      startY: currentY + 5,
      head: [['STAFF NAME', 'STATUS / EXCEPTION', 'MANAGEMENT NOTE']],
      body: exceptions.map((w: any) => [w.name.toUpperCase(), w.status.toUpperCase().replace('_', ' '), 'RECORDS UPDATED']),
      theme: 'grid',
      headStyles: { fillColor: [190, 18, 60], fontSize: 7, cellPadding: 2 },
      styles: { fontSize: 7.5, cellPadding: 3 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 70 },
        1: { halign: 'center', textColor: [190, 18, 60], fontStyle: 'bold' }
      }
    });
    currentY = (doc as any).lastAutoTable.finalY + 10;
  }

  // --- 5. SUPERVISOR REMARKS ---
  if (currentY > pageHeight - 40) { doc.addPage(); currentY = 20; }

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 25, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, currentY, pageWidth - (margin * 2), 25, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('DIRECTOR / PIC OBSERVATIONS:', margin + 5, currentY + 7);
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  // Intelligent Auto Remark Logic
  let remarkText = attendance.remarks;
  const absents = (attendance.workers || []).filter((w: any) => w.status === 'absent' && w.assignmentType !== 'Buffer');
  const supportInsList = (attendance.workers || []).filter((w: any) => w.status === 'support_in');
  
  const isDefaultOrEmpty = !remarkText || 
                          remarkText.includes('Daily operations conducted') || 
                          remarkText.includes('manpower deployed as planned');
  
  if (isDefaultOrEmpty) {
    let autoRemarks = [];
    if (absents.length > 0) {
      const names = absents.map((w: any) => w.name.toUpperCase()).join(', ');
      autoRemarks.push(`Due to absence of ${names}, manpower adjustment was required.`);
    }
    if (supportInsList.length > 0) {
      const names = supportInsList.map((w: any) => w.name.toUpperCase()).join(', ');
      autoRemarks.push(`${names} was deployed from buffer team to maintain full operational coverage.`);
    }
    
    // Add unavailable buffer info to auto remarks
    const unavailableBufferList = (attendance.workers || []).filter((w: any) => w.assignmentType === 'Buffer' && ['mc', 'upl', 'absent'].includes(w.status));
    if (unavailableBufferList.length > 0) {
      const info = unavailableBufferList.map((w: any) => `${w.name.toUpperCase()} (${w.destinationSite || 'NA'})`).join(', ');
      autoRemarks.push(`Buffer resources unavailable: ${info}.`);
    }

    if (autoRemarks.length === 0) {
      autoRemarks.push("All manpower deployed as planned. No shortage reported.");
    }
    remarkText = autoRemarks.join(' ');
  }

  const splitRemarks = doc.splitTextToSize(remarkText, pageWidth - (margin * 2) - 10);
  doc.text(splitRemarks, margin + 5, currentY + 13);

  currentY += 40;

  // --- 6. AUTHORIZATION ---
  drawSignatureBlock(doc, currentY, config);
  
  // Footer
  doc.setFontSize(7);
  doc.setTextColor(150);
  doc.text(`${brandName} | Official Attendance Record`, pageWidth / 2, pageHeight - 6, { align: 'center' });

  doc.save(`${brandName}_Attendance_Matrix_${attendance.date}.pdf`);
};

export const generateServiceCard = (task: any, logs: any[], config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;
  
  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  // Company Logo
  try {
    doc.addImage(brandLogo, 'PNG', 10, 5, 30, 30);
  } catch (e) {
    // Skip
  }
  
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text(brandName, pageWidth / 2, 18, { align: 'center' });
  
  doc.setFontSize(14);
  doc.text('TASK PERFORMANCE LOG', pageWidth / 2, 26, { align: 'center' });
  
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Area: ${task.area} | Supervisor: ${supervisorName}`, pageWidth / 2, 33, { align: 'center' });

  // Task Summary Box
  doc.setTextColor(0, 0, 0);
  doc.setFillColor(248, 250, 252);
  doc.rect(14, 50, pageWidth - 28, 25, 'F');
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Task Name:', 20, 60);
  doc.setFont('helvetica', 'normal');
  doc.text(task.name, 45, 60);
  
  doc.setFont('helvetica', 'bold');
  doc.text('Frequency:', 20, 68);
  doc.setFont('helvetica', 'normal');
  doc.text(task.frequency.toUpperCase(), 45, 68);

  // Table
  autoTable(doc, {
    startY: 85,
    head: [['Date', 'Time', 'Completed By', 'Frequency', 'Status']],
    body: logs.map(log => [
      format(toDate(log.completedAt), 'dd/MM/yyyy'),
      format(toDate(log.completedAt), 'HH:mm'),
      log.supervisorName,
      log.frequency || task.frequency,
      'VERIFIED'
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 }
  });

  const finalY = (doc as any).lastAutoTable.cursor.y + 20;
  drawSignatureBlock(doc, finalY, config);

  doc.save(`PerformanceLog_${task.name.replace(/\s+/g, '_')}_${format(new Date(), 'yyyyMMdd')}.pdf`);
};

export const generateServiceCardPDF = (log: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;

  // Add Page Border
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1);
  doc.rect(5, 5, pageWidth - 10, pageHeight - 10);

  // Header Box
  doc.setFillColor(15, 23, 42);
  doc.rect(10, 10, pageWidth - 20, 30, 'F');
  
  // Company Logo
  try {
    doc.addImage(brandLogo, 'PNG', 15, 12, 25, 25);
  } catch (e) {
    // Skip
  }
  
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(24);
  doc.setFont('helvetica', 'bold');
  doc.text('SERVICE COMPLETION CARD', pageWidth / 2, 25, { align: 'center' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName} MANAGEMENT SYSTEM - OFFICIAL RECORD`, pageWidth / 2, 35, { align: 'center' });

  // Record Details Section
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('1. TASK INFORMATION', 15, 55);
  
  autoTable(doc, {
    startY: 60,
    margin: { left: 15, right: 15 },
    body: [
      ['Task Name', log.taskName],
      ['Location / Area', log.area],
      ['Frequency', log.frequency?.toUpperCase() || 'N/A'],
      ['Reference ID', log.id || 'N/A']
    ],
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 4 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [240, 240, 240], cellWidth: 50 } }
  });

  const nextY = (doc as any).lastAutoTable.finalY + 15;
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('2. EXECUTION DETAILS', 15, nextY);

  autoTable(doc, {
    startY: nextY + 5,
    margin: { left: 15, right: 15 },
    body: [
      ['Completed On', format(toDate(log.completedAt), 'dd MMMM yyyy, hh:mm a')],
      ['Verified By', log.supervisorName],
      ['Status', 'COMPLETED & VERIFIED'],
      ['Notes', log.notes || 'No additional remarks']
    ],
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 4 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [240, 240, 240], cellWidth: 50 } }
  });

  // Verification Stamp
  const stampX = pageWidth / 2 - 20;
  const stampY = (doc as any).lastAutoTable.finalY + 10;
  doc.setDrawColor(16, 185, 129); // emerald-500
  doc.setLineWidth(0.5);
  doc.rect(stampX, stampY, 30, 30);
  
  doc.setTextColor(16, 185, 129);
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.text('VERIFIED', pageWidth / 2, stampY + 8, { align: 'center' });
  
  // Draw mini QR-like squares
  doc.setFillColor(16, 185, 129);
  for(let i=0; i<3; i++) {
    for(let j=0; j<3; j++) {
      if((i+j) % 2 === 0) {
        doc.rect(stampX + 8 + (i*5), stampY + 12 + (j*5), 4, 4, 'F');
      }
    }
  }

  doc.setFontSize(5);
  doc.text(log.id?.toUpperCase() || 'REF-ID', pageWidth / 2, stampY + 28, { align: 'center' });

  const finalY = stampY + 40;
  drawSignatureBlock(doc, finalY, config);

  const safeName = (log.taskName || 'ServiceCard').replace(/[^a-z0-9]/gi, '_');
  doc.save(`ServiceCard_${safeName}_${format(toDate(log.completedAt), 'yyyyMMdd')}.pdf`);
};

export const generateDailyReport = (data: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  const brandName = config?.companyName || BRAND.name;
  const supervisorName = config?.supervisorName || BRAND.supervisorName;

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  // Company Logo
  try {
    const logo = config?.logo || BRAND.logo;
    doc.addImage(logo, 'PNG', 10, 5, 30, 30);
  } catch (e) {
    // Skip
  }
  
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text(brandName, pageWidth / 2, 18, { align: 'center' });
  
  doc.setFontSize(14);
  doc.text(config?.reportHeader || 'DAILY OPERATIONS REPORT', pageWidth / 2, 26, { align: 'center' });
  
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${data.date} | Supervisor: ${supervisorName}`, pageWidth / 2, 33, { align: 'center' });
  
  // Attendance Section
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('Staff Attendance Summary', 14, 55);
  autoTable(doc, {
    startY: 60,
    head: [['Present', 'MC', 'Absent', 'Off Day', 'Ext. Support']],
    body: [[
      data.attendance.present, 
      data.attendance.mc, 
      data.attendance.absent, 
      data.attendance.offDay,
      (data.attendance.externalSupport || 0) + (data.attendance.emergencySupport || 0)
    ]],
    headStyles: { fillColor: [15, 23, 42] }
  });

  // Tasks Section
  const lastY = (doc as any).lastAutoTable.finalY + 15;
  doc.text('Tasks Completed', 14, lastY);
  autoTable(doc, {
    startY: lastY + 5,
    head: [['Task', 'Area', 'Time']],
    body: data.tasks.map((t: any) => [t.name, t.area, t.time]),
  });

  const finalY = (doc as any).lastAutoTable.finalY + 20;
  drawSignatureBlock(doc, finalY, config);

  doc.save(`DailyReport_${data.date}.pdf`);
};

export const generateMachineLogReport = (logs: any[], title: string, config?: SystemConfig | null) => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  const drawHeader = (d: jsPDF, reportTitle: string) => {
    d.setFillColor(15, 23, 42);
    d.rect(0, 0, pageWidth, 40, 'F');
    
    try {
      d.addImage(brandLogo, 'PNG', margin, 5, 30, 30);
    } catch (e) {}

    d.setTextColor(255, 255, 255);
    d.setFont('helvetica', 'bold');
    d.setFontSize(18);
    d.text(reportTitle.toUpperCase(), pageWidth - margin, 18, { align: 'right' });
    
    d.setFontSize(10);
    d.setFont('helvetica', 'normal');
    d.text(`${brandName.toUpperCase()} - EQUIPMENT MAINTENANCE & AUDIT`, pageWidth - margin, 26, { align: 'right' });
    
    d.setFontSize(8);
    d.setTextColor(203, 213, 225);
    d.text(`GENERATED: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth - margin, 34, { align: 'right' });
  };

  drawHeader(doc, title);

  let currentY = 50;

  // Machine History Timeline Intro
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('MACHINE USAGE HISTORY TIMELINE', margin, currentY);
  currentY += 10;

  logs.forEach((log, index) => {
    if (currentY > pageHeight - 80) {
      doc.addPage();
      drawHeader(doc, title);
      currentY = 50;
    }

    // Date Indicator
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, currentY, 25, 6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(format(toDate(log.timeOut), 'dd/MM/yyyy'), margin + 12.5, currentY + 4, { align: 'center' });
    
    // Timeline connector line
    if (index < logs.length - 1) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(margin + 12.5, currentY + 6, margin + 12.5, currentY + 60); // approximate length
    }

    // Detailed Log Card
    const cardX = margin + 30;
    const cardWidth = pageWidth - margin * 2 - 30;
    
    doc.setFillColor(252, 252, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(cardX, currentY, cardWidth, 50, 'F');
    doc.rect(cardX, currentY, cardWidth, 50, 'S');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`WORKER: ${log.workerName.toUpperCase()}`, cardX + 5, currentY + 7);
    doc.setFont('helvetica', 'normal');
    doc.text(`Machine: ${log.machineName}`, cardX + 5, currentY + 12);
    doc.text(`S/N: ${log.machineSerialNumber || 'N/A'}`, cardX + 5, currentY + 17);

    // Time Details
    doc.setFontSize(8);
    doc.text(`Time Out: ${format(toDate(log.timeOut), 'HH:mm')}`, cardX + 5, currentY + 25);
    doc.text(`Time Return: ${log.timeIn ? format(toDate(log.timeIn), 'HH:mm') : 'STILL IN USE'}`, cardX + 5, currentY + 30);

    // Damage Tracking
    if (log.checkoutNewDamage || log.returnNewDamage) {
      doc.setTextColor(225, 29, 72); // Rose-600
      doc.setFont('helvetica', 'bold');
      doc.text('ISSUE FOUND:', cardX + 5, currentY + 38);
      doc.setFont('helvetica', 'normal');
      const damageDesc = log.checkoutNewDamage ? log.checkoutDamageDescription : log.returnDamageDescription;
      const splitDamage = doc.splitTextToSize(damageDesc || 'Unspecified damage found.', cardWidth - 40);
      doc.text(splitDamage, cardX + 30, currentY + 38);
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setTextColor(16, 185, 129); // Emerald-600
      doc.setFont('helvetica', 'bold');
      doc.text('CONDITION: MACHINE CLEAN & WORKING WELL', cardX + 5, currentY + 38);
      doc.setTextColor(15, 23, 42);
    }

    // Inspection Items Summary
    doc.setFontSize(7);
    doc.setTextColor(100);
    const allChecks = Object.entries(log.checkoutChecklist || {});
    const failedOnes = allChecks.filter(([_, v]) => !v).map(([k]) => k.replace(/visual_|func_|spec_/g, '').replace(/_/g, ' '));
    if (failedOnes.length > 0) {
      doc.text(`Pre-check Alerts: ${failedOnes.join(', ')}`, cardX + 5, currentY + 46);
    }

    currentY += 60;
  });

  // Footer for Supervisor
  currentY = drawSignatureBlock(doc, currentY, config);

  doc.save(`MachineHistory_${title.replace(/\s+/g, '_')}_${format(new Date(), 'yyyyMMdd')}.pdf`);
};

export const generateAdHocReport = (task: any, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const siteName = config?.siteName || 'MKS';

  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 15;

  // Header
  doc.setFillColor(245, 158, 11); // amber-500
  doc.rect(0, 0, pageWidth, 35, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 25, 25);
  } catch (e) {}

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('AD-HOQ TASK REPORT', pageWidth - margin, 15, { align: 'right' });
  
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${brandName.toUpperCase()} - ${siteName.toUpperCase()}`, pageWidth - margin, 24, { align: 'right' });
  
  doc.setFontSize(8);
  const reqDate = task.dateRequested ? format(toDate(task.dateRequested), 'dd/MM/yyyy') : 'N/A';
  doc.text(`REQUESTED ON: ${reqDate} | STATUS: ${task.status.toUpperCase()}`, pageWidth - margin, 30, { align: 'right' });

  let currentY = 50;

  // Task Details Table
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('TASK SPECIFICATIONS', margin, currentY);

  autoTable(doc, {
    startY: currentY + 5,
    body: [
      ['REQUESTOR', task.requestorName],
      ['DEPARTMENT', task.requestorDepartment],
      ['AREA / LOCATION', task.area],
      ['DESCRIPTION', task.description],
      ['ARRANGEMENT', task.arrangementDetails || 'N/A'],
      ['SUPPORT HC', `${task.supportHC} PAX`],
      ['SUPPORT TIME', task.supportTime],
      ['COMPLETED ON', task.dateCompleted ? format(toDate(task.dateCompleted), 'dd/MM/yyyy HH:mm') : 'PENDING'],
      ['FINAL STATUS', task.status.toUpperCase()]
    ],
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 5 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 50 } }
  });

  currentY = (doc as any).lastAutoTable.finalY + 20;

  // Verification
  drawSignatureBlock(doc, currentY, config);

  doc.save(`AdHoc_Report_${task.requestorName.replace(/\s+/g, '_')}_${reqDate.replace(/\//g, '-')}.pdf`);
};

export const generateAdHocMonthlySummary = (tasks: any[], month: Date, config?: SystemConfig | null) => {
  const doc = new jsPDF();
  const brandName = config?.companyName || BRAND.name;
  const brandLogo = config?.logo || BRAND.logo;
  const monthName = format(month, 'MMMM yyyy');

  const pageWidth = doc.internal.pageSize.width;
  const margin = 15;

  // Header
  doc.setFillColor(245, 158, 11);
  doc.rect(0, 0, pageWidth, 40, 'F');
  
  try {
    doc.addImage(brandLogo, 'PNG', margin, 5, 30, 30);
  } catch (e) {}

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('AD-HOQ TASKS MONTHLY SUMMARY', pageWidth - margin, 18, { align: 'right' });
  
  doc.setFontSize(12);
  doc.text(`PERIOD: ${monthName.toUpperCase()}`, pageWidth - margin, 28, { align: 'right' });

  // Summary Grid
  const total = tasks.length;
  const completed = tasks.filter(t => t.status === 'completed').length;
  const pending = tasks.filter(t => t.status === 'pending' || t.status === 'in_progress').length;
  const cancelled = tasks.filter(t => t.status === 'cancelled').length;

  const deptCounts: Record<string, number> = {};
  tasks.forEach(t => {
    deptCounts[t.requestorDepartment] = (deptCounts[t.requestorDepartment] || 0) + 1;
  });
  const mostRequestedDept = Object.entries(deptCounts).sort((a,b) => b[1] - a[1])[0]?.[0] || 'N/A';

  let currentY = 55;
  
  autoTable(doc, {
    startY: currentY,
    head: [['TOTAL REQUESTS', 'COMPLETED', 'PENDING', 'CANCELLED', 'MOST REQUESTED DEPT']],
    body: [[total, completed, pending, cancelled, mostRequestedDept]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], halign: 'center' },
    styles: { halign: 'center', fontSize: 10, fontStyle: 'bold' }
  });

  currentY = (doc as any).lastAutoTable.finalY + 15;

  // Task List
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('DETAILED REQUEST LOG', margin, currentY);

  autoTable(doc, {
    startY: currentY + 5,
    head: [['DATE', 'REQUESTOR', 'DEPT', 'TASK', 'HC', 'STATUS']],
    body: tasks.map(t => [
      format(toDate(t.dateRequested), 'dd/MM'),
      t.requestorName,
      t.requestorDepartment,
      t.description,
      t.supportHC,
      t.status.toUpperCase()
    ]),
    theme: 'striped',
    headStyles: { fillColor: [51, 65, 85], fontSize: 8 },
    styles: { fontSize: 8 }
  });

  doc.save(`AdHoc_MonthlySummary_${format(month, 'yyyy_MM')}.pdf`);
};

const normalizeLogoUrl = (url?: string): string => {
  if (!url) return '';
  const driveMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
  if (driveMatch && driveMatch[1]) {
    return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
  }
  return url;
};

const loadImageAsDataUrl = async (rawUrl?: string): Promise<string | null> => {
  if (!rawUrl) return null;
  if (rawUrl.startsWith('data:image')) return rawUrl;

  const url = normalizeLogoUrl(rawUrl);

  // 1. Try fetch & blob conversion
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }
  } catch (e) {
    // ignore fetch error
  }

  // 2. Try HTMLImageElement canvas rendering
  const fromCanvas = await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 600;
        canvas.height = img.naturalHeight || img.height || 180;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
          return;
        }
      } catch (err) {
        // canvas tainted
      }
      resolve(null);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  if (fromCanvas) return fromCanvas;

  // 3. Fallback to generated high-res Nettoyage Station Data URL
  return getNettoyageLogo();
};

const drawFallbackBrandLogo = (doc: jsPDF, x: number, y: number) => {
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(x, y - 2, 42, 14, 2, 2, 'F');
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('NETTOYAGE', x + 3, y + 7);

  doc.setFillColor(56, 189, 248); // sky-400
  doc.roundedRect(x + 27, y + 1, 13, 8, 1, 1, 'F');

  doc.setFontSize(6.5);
  doc.setTextColor(15, 23, 42);
  doc.text('STATION', x + 28, y + 6.5);
};

export const generateLeaveApplicationPDF = async (app: Partial<LeaveApplication>, settings?: Partial<LeaveSettings>) => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // 210
  const margin = 15;
  const contentWidth = pageWidth - (margin * 2); // 180

  let y = 15;

  // Header Logo
  const companyLogo = settings?.companyLogo || getNettoyageLogo();
  let logoDataUrl = await loadImageAsDataUrl(companyLogo);

  if (!logoDataUrl) {
    logoDataUrl = getNettoyageLogo();
  }

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, y - 2, 45, 16);
    } catch (e) {
      const fallbackNet = getNettoyageLogo();
      if (fallbackNet) {
        try {
          doc.addImage(fallbackNet, 'PNG', margin, y - 2, 45, 16);
        } catch (err) {
          drawFallbackBrandLogo(doc, margin, y);
        }
      } else {
        drawFallbackBrandLogo(doc, margin, y);
      }
    }
  } else {
    drawFallbackBrandLogo(doc, margin, y);
  }

  // Header Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text('LEAVE APPLICATION FORM', pageWidth - margin, y + 10, { align: 'right' });

  y += 22;

  // Top Employee Grid (2 columns)
  doc.setFontSize(9);
  const col1X = margin;
  const col2X = margin + 95;

  const drawField = (x: number, currentY: number, label: string, val: string = '', lineW: number = 55) => {
    doc.setFont('helvetica', 'bold');
    doc.text(label, x, currentY);
    const labelW = doc.getTextWidth(label);
    const lineX = x + labelW + 2;
    doc.setFont('helvetica', 'normal');
    doc.text(val || '', lineX + 2, currentY);
    doc.setLineWidth(0.3);
    doc.setDrawColor(0, 0, 0);
    doc.line(lineX, currentY + 1, lineX + lineW, currentY + 1);
  };

  // Row 1
  drawField(col1X, y, 'Date:', app.date || '', 55);
  drawField(col2X, y, 'Contact Number:', app.contactNumber || '', 45);
  y += 8;

  // Row 2
  drawField(col1X, y, 'Employee Name:', app.employeeName || '', 45);
  drawField(col2X, y, 'Department/ Site:', app.departmentSite || '', 45);
  y += 8;

  // Row 3
  drawField(col1X, y, 'Employee Number:', app.employeeNumber || '', 42);
  drawField(col2X, y, 'NRIC/ Passport No.:', app.nricPassport || '', 42);
  y += 8;

  // Row 4
  drawField(col1X, y, 'Designation:', app.designation || '', 50);
  drawField(col2X, y, 'Date Joined:', app.dateJoined || '', 52);
  y += 12;

  // BOX 1 (Outer border)
  const box1StartY = y;
  doc.setLineWidth(0.5);
  doc.setDrawColor(0, 0, 0);

  // Leave dates & reason in Box 1 upper part
  let box1Y = y + 6;
  doc.setFont('helvetica', 'bold');
  doc.text('Leave Applied from', margin + 4, box1Y);
  let w = doc.getTextWidth('Leave Applied from');
  doc.setFont('helvetica', 'normal');
  doc.text(app.leaveAppliedFrom || '', margin + 6 + w, box1Y);
  doc.line(margin + 4 + w, box1Y + 1, margin + 4 + w + 40, box1Y + 1);

  const toX = margin + 4 + w + 45;
  doc.setFont('helvetica', 'bold');
  doc.text('to', toX, box1Y);
  doc.setFont('helvetica', 'normal');
  doc.text(app.leaveAppliedTo || '', toX + 8, box1Y);
  doc.line(toX + 6, box1Y + 1, toX + 6 + 40, box1Y + 1);

  box1Y += 8;
  doc.setFont('helvetica', 'bold');
  doc.text('Number of Days:', margin + 4, box1Y);
  w = doc.getTextWidth('Number of Days:');
  doc.setFont('helvetica', 'normal');
  doc.text(app.numberOfDays || '', margin + 6 + w, box1Y);
  doc.line(margin + 4 + w, box1Y + 1, margin + 4 + w + 95, box1Y + 1);

  box1Y += 8;
  doc.setFont('helvetica', 'bold');
  doc.text('Reason of Leave Application:', margin + 4, box1Y);
  w = doc.getTextWidth('Reason of Leave Application:');
  doc.setFont('helvetica', 'normal');
  doc.text(app.reasonOfLeave || '', margin + 6 + w, box1Y);
  doc.line(margin + 4 + w, box1Y + 1, margin + 4 + w + 105, box1Y + 1);

  box1Y += 6;
  // Divider line inside Box 1
  doc.line(margin, box1Y, margin + contentWidth, box1Y);

  // Split Box 1 lower part into 2 columns
  const midX = margin + (contentWidth / 2);
  const lowerStartY = box1Y;

  // Left Column: Leave Types
  let leftY = lowerStartY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text("Please ' \u2713 ' whichever suitable:-", margin + 4, leftY);
  leftY += 6;

  const leaveTypesList = [
    'Annual Leave',
    'Emergency Leave',
    'Compassionate Leave',
    'Special Leave',
    'Unpaid Leave',
    'Medical Leave'
  ];

  leaveTypesList.forEach(type => {
    const isSel = app.leaveType === type;
    doc.setFont('helvetica', isSel ? 'bold' : 'normal');
    const checkText = isSel ? '(  v  )' : '(     )';
    doc.text(`${checkText}  ${type}`, margin + 6, leftY);
    leftY += 6;
  });

  // Right Column: Leave Balances
  let rightY = lowerStartY + 6;
  const balanceRows = [
    { label: 'Balance B/F', val: app.balanceBF || '' },
    { label: 'Leave Entitlement', val: app.leaveEntitlement || '' },
    { label: 'Total Leave', val: app.totalLeave || '' },
    { label: 'Cummulative Leave Taken', val: app.cumulativeLeaveTaken || '' },
    { label: 'Current Leave Applied', val: app.currentLeaveApplied || '' },
    { label: 'Balance of Leave', val: app.balanceOfLeave || '' }
  ];

  balanceRows.forEach(row => {
    doc.setFont('helvetica', 'bold');
    doc.text(row.label, midX + 4, rightY);
    doc.setFont('helvetica', 'normal');
    doc.text(row.val, midX + 65, rightY, { align: 'center' });
    doc.line(midX + 50, rightY + 1, midX + 80, rightY + 1);
    rightY += 6.5;
  });

  const box1EndY = Math.max(leftY, rightY) + 2;

  // Draw Box 1 rectangle & vertical center dividing line
  doc.rect(margin, box1StartY, contentWidth, box1EndY - box1StartY);
  doc.line(midX, lowerStartY, midX, box1EndY);

  y = box1EndY + 10;

  // Applicant Signature
  if (app.applicantSignature) {
    const applicantSigData = await loadImageAsDataUrl(app.applicantSignature);
    if (applicantSigData) {
      try {
        doc.addImage(applicantSigData, 'PNG', margin, y, 40, 16);
      } catch (e) {}
    }
  }
  y += 18;
  doc.line(margin, y, margin + 60, y);
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Signature of Applicant', margin, y);

  y += 10;

  // BOX 2: FOR INTERNAL USE ONLY
  const box2StartY = y;
  doc.setFillColor(241, 245, 249); // slate-100
  doc.rect(margin, box2StartY, contentWidth, 7, 'F');
  doc.rect(margin, box2StartY, contentWidth, 7, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text('FOR INTERNAL USE ONLY', margin + (contentWidth / 2), box2StartY + 5, { align: 'center' });

  let tableY = box2StartY + 7;
  const col1W = 45;

  // Row 1: Approved By
  doc.rect(margin, tableY, contentWidth, 14, 'S');
  doc.line(margin + col1W, tableY, margin + col1W, tableY + 14);
  doc.setFont('helvetica', 'bold');
  doc.text('Approved By', margin + 3, tableY + 6);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.text('signature', margin + 3, tableY + 10);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  if (app.supervisorSignature) {
    const superSigData = await loadImageAsDataUrl(app.supervisorSignature);
    if (superSigData) {
      try {
        doc.addImage(superSigData, 'PNG', margin + col1W + 4, tableY + 1, 35, 12);
      } catch (e) {}
    } else if (app.status === 'Approved') {
      doc.setTextColor(4, 120, 87);
      doc.text('[ Approved Electronically ]', margin + col1W + 4, tableY + 8);
    } else if (app.status === 'Rejected') {
      doc.setTextColor(190, 18, 60);
      doc.text('[ Rejected ]', margin + col1W + 4, tableY + 8);
    } else {
      doc.setTextColor(100, 116, 139);
      doc.text('Pending Approval', margin + col1W + 4, tableY + 8);
    }
  } else if (app.status === 'Approved') {
    doc.setTextColor(4, 120, 87);
    doc.text('[ Approved Electronically ]', margin + col1W + 4, tableY + 8);
  } else if (app.status === 'Rejected') {
    doc.setTextColor(190, 18, 60);
    doc.text('[ Rejected ]', margin + col1W + 4, tableY + 8);
  } else {
    doc.setTextColor(100, 116, 139);
    doc.text('Pending Approval', margin + col1W + 4, tableY + 8);
  }

  // Status Badge on Right
  doc.setTextColor(0, 0, 0);
  if (app.status) {
    const statusText = app.status.toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.text(`Status: ${statusText}`, margin + contentWidth - 4, tableY + 8, { align: 'right' });
  }

  tableY += 14;

  // Row 2: Name
  doc.rect(margin, tableY, contentWidth, 7, 'S');
  doc.line(margin + col1W, tableY, margin + col1W, tableY + 7);
  doc.setFont('helvetica', 'bold');
  doc.text('Name', margin + 3, tableY + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(app.supervisorName || settings?.supervisorName || '', margin + col1W + 4, tableY + 5);

  tableY += 7;

  // Row 3: Designation
  doc.rect(margin, tableY, contentWidth, 7, 'S');
  doc.line(margin + col1W, tableY, margin + col1W, tableY + 7);
  doc.setFont('helvetica', 'bold');
  doc.text('Designation', margin + 3, tableY + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(app.supervisorDesignation || settings?.supervisorDesignation || '', margin + col1W + 4, tableY + 5);

  tableY += 7;

  // Row 4: Date
  doc.rect(margin, tableY, contentWidth, 7, 'S');
  doc.line(margin + col1W, tableY, margin + col1W, tableY + 7);
  doc.setFont('helvetica', 'bold');
  doc.text('Date', margin + 3, tableY + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(app.approvalDate || '', margin + col1W + 4, tableY + 5);

  // Footer Version Text
  const versionText = settings?.versionText || 'Version 8/Jul/22';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(versionText, margin + contentWidth, 287, { align: 'right' });

  const safeFilename = `Leave_Application_${(app.employeeName || 'Employee').replace(/\s+/g, '_')}_${app.date || 'Form'}.pdf`;
  doc.save(safeFilename);
};

const getImageAspectRatio = (dataUrlOrUrl: string): Promise<number> => {
  return new Promise((resolve) => {
    if (!dataUrlOrUrl || typeof window === 'undefined') {
      return resolve(3.333); // default 10:3 ratio for Nettoyage Station logo
    }
    const img = new Image();
    const timer = setTimeout(() => resolve(3.333), 3000);
    img.onload = () => {
      clearTimeout(timer);
      if (img.naturalWidth && img.naturalHeight) {
        resolve(img.naturalWidth / img.naturalHeight);
      } else {
        resolve(3.333);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(3.333);
    };
    img.src = dataUrlOrUrl;
  });
};

export const generateClientIssuePDF = async (
  report: ClientIssueReport,
  config?: SystemConfig | null
) => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // 210mm
  const pageHeight = doc.internal.pageSize.height; // 297mm
  const margin = 15;
  const contentWidth = pageWidth - margin * 2; // 180mm
  const maxUsableY = pageHeight - margin - 12; // 270mm (reserve 12mm for footer)

  let y = margin;

  // Helper for safe page breaking
  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > maxUsableY) {
      doc.addPage();
      y = margin + 5;
    }
  };

  // Helper for Section Titles
  const renderSectionHeader = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(11, 64, 104);
    doc.rect(margin, y, 3.5, 5.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(11, 64, 104);
    doc.text(title.toUpperCase(), margin + 6, y + 4.2);

    y += 8;
  };

  // 1. HEADER & BRANDING
  const targetLogoUrl = BRAND.logo || BRAND.driveLogo;
  let logoDataUrl = (await loadImageAsDataUrl(targetLogoUrl)) || getNettoyageLogo();
  const logoAspect = await getImageAspectRatio(logoDataUrl);

  // Logo constrained to max height 16mm, max width 60mm while preserving exact aspect ratio
  let logoWidth = 55;
  let logoHeight = logoWidth / logoAspect;
  if (logoHeight > 16) {
    logoHeight = 16;
    logoWidth = logoHeight * logoAspect;
  }
  if (logoWidth > 60) {
    logoWidth = 60;
    logoHeight = logoWidth / logoAspect;
  }

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, y, logoWidth, logoHeight);
    } catch (e) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(11, 64, 104);
      doc.text('NETTOYAGE STATION', margin, y + 6);
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(11, 64, 104);
    doc.text('NETTOYAGE STATION', margin, y + 6);
  }

  // Right Aligned Header Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(11, 64, 104);
  doc.text('CLIENT ISSUE REPORT', pageWidth - margin, y + 4, { align: 'right' });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Ref: ${report.reportId || 'CIR-2026-0001'}`, pageWidth - margin, y + 9.5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Site: ${report.site || config?.siteName || 'MKS Instrument'} | Date: ${report.date || '-'} ${report.time || ''}`,
    pageWidth - margin,
    y + 14,
    { align: 'right' }
  );

  y = Math.max(y + logoHeight + 4, y + 17);

  // Header Divider Line (Corporate Navy accent line)
  doc.setDrawColor(11, 64, 104);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // 2. METADATA GRID CARD
  const col1X = margin + 4;
  const col2X = margin + 65;
  const col3X = margin + 124;

  const cardPadding = 4;
  const rowHeight = 6;
  const cardHeight = 3 * rowHeight + cardPadding * 2; // 26mm

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentWidth, cardHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.rect(margin, y, contentWidth, cardHeight, 'S');

  let gridY = y + cardPadding + 4;

  // Row 1
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('REPORT ID:', col1X, gridY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(report.reportId || '-', col1X + 22, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('DATE & TIME:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${report.date || '-'} ${report.time || ''}`, col2X + 24, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('PRIORITY:', col3X, gridY);
  doc.setFont('helvetica', 'bold');
  if (report.priority === 'High') doc.setTextColor(225, 29, 72);
  else if (report.priority === 'Medium') doc.setTextColor(217, 119, 6);
  else doc.setTextColor(22, 163, 74);
  doc.text((report.priority || 'LOW').toUpperCase(), col3X + 18, gridY);

  // Row 2
  gridY += rowHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('REPORTED BY:', col1X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  const repByStr = `${report.reportedBy || 'MD JOY HOSSEN'} (${report.company || 'Nettoyage Station'})`;
  doc.text(doc.splitTextToSize(repByStr, 38)[0], col1X + 25, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('LOCATION/AREA:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(report.area || '-', 32)[0], col2X + 28, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STATUS:', col3X, gridY);
  doc.setFont('helvetica', 'bold');
  if (report.status === 'Completed') doc.setTextColor(22, 163, 74);
  else if (report.status === 'Under Review') doc.setTextColor(37, 99, 235);
  else if (report.status === 'Acknowledged') doc.setTextColor(147, 51, 234);
  else doc.setTextColor(217, 119, 6);
  doc.text((report.status || 'REPORTED').toUpperCase(), col3X + 18, gridY);

  // Row 3
  gridY += rowHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CATEGORY:', col1X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(report.category || 'General', col1X + 20, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('REPORTED TO:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  const repToText = report.reportedToPIC
    ? `${report.reportedToPIC} (${report.reportedToDept || 'Facilities'})`
    : 'Facilities Team';
  doc.text(doc.splitTextToSize(repToText, 32)[0], col2X + 26, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('REMINDER:', col3X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(report.reminderFrequency || '1 Day', col3X + 18, gridY);

  y += cardHeight + 7;

  // 3. SECTION 1: ISSUE DETAILS
  renderSectionHeader('1. ISSUE DETAILS');

  if (report.issueTitle) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const titleLines = doc.splitTextToSize(`Subject: ${report.issueTitle}`, contentWidth);
    doc.text(titleLines, margin, y);
    y += titleLines.length * 4.5 + 2;
  }

  const descText = report.issueDescription || 'No description provided.';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const descLines = doc.splitTextToSize(descText, contentWidth - 8);
  const descBoxHeight = descLines.length * 4.5 + 6;

  ensureSpace(descBoxHeight + 4);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, y, contentWidth, descBoxHeight, 'DF');

  doc.setTextColor(51, 65, 85);
  doc.text(descLines, margin + 4, y + 5);

  y += descBoxHeight + 7;

  // 4. SECTION 2: PHOTO EVIDENCE & ATTACHMENTS
  const activeDriveLink = report.driveLink || 'https://drive.google.com/file/d/1iPHZVe697SusOHyYzxtr5lmNiKFrgz7N/view?usp=drivesdk';

  if ((report.photos && report.photos.length > 0) || activeDriveLink) {
    ensureSpace(52);
    renderSectionHeader('2. PHOTO EVIDENCE & ATTACHMENTS');

    if (report.photos && report.photos.length > 0) {
      const photosCount = Math.min(report.photos.length, 3);
      const photoWidth = 54;
      const photoHeight = 38;
      const spacing = 6;

      for (let i = 0; i < photosCount; i++) {
        const photo = report.photos[i];
        const photoX = margin + i * (photoWidth + spacing);

        try {
          if (photo.url && photo.url.startsWith('data:image')) {
            doc.addImage(photo.url, 'JPEG', photoX, y, photoWidth, photoHeight);
          } else if (photo.url) {
            doc.setFillColor(241, 245, 249);
            doc.rect(photoX, y, photoWidth, photoHeight, 'F');
            doc.setFontSize(7.5);
            doc.setTextColor(100, 116, 139);
            doc.text(`[Photo: ${photo.type}]`, photoX + 6, y + 18);
          }
        } catch (e) {
          doc.setFillColor(241, 245, 249);
          doc.rect(photoX, y, photoWidth, photoHeight, 'F');
        }

        doc.setDrawColor(203, 213, 225);
        doc.rect(photoX, y, photoWidth, photoHeight, 'S');

        // Tag Label below image
        doc.setFillColor(11, 64, 104);
        doc.rect(photoX, y + photoHeight, photoWidth, 5.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(255, 255, 255);
        const tagLabel = `${photo.type || 'EVIDENCE'} PHOTO`.toUpperCase();
        doc.text(tagLabel, photoX + photoWidth / 2, y + photoHeight + 3.8, { align: 'center' });
      }

      y += photoHeight + 11;
    }

    if (activeDriveLink) {
      ensureSpace(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentWidth, 9, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, contentWidth, 9, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(37, 99, 235);
      doc.text('Google Drive Folder / Video Link:', margin + 4, y + 5.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const truncatedLink = activeDriveLink.length > 60 ? activeDriveLink.substring(0, 58) + '...' : activeDriveLink;
      doc.textWithLink(truncatedLink, margin + 58, y + 5.8, { url: activeDriveLink });

      y += 14;
    }
  }

  // 5. SECTION 3: ACTION REQUIRED BY FACILITIES TEAM
  ensureSpace(35);
  renderSectionHeader('3. ACTION REQUIRED BY FACILITIES TEAM');

  const allActions: ActionRequiredType[] = [
    'Facilities Inspection Required',
    'Repair Required',
    'Replacement Required',
    'Vendor Support Required',
    'Monitoring Required'
  ];

  const colA_X = margin + 2;
  const colB_X = margin + 94;

  let actY = y;
  doc.setFontSize(8.5);

  allActions.forEach((action, idx) => {
    const isChecked = report.actionsRequired?.includes(action);
    const boxX = idx % 2 === 0 ? colA_X : colB_X;
    const currentBoxY = actY;

    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.4);
    doc.rect(boxX, currentBoxY, 4, 4);

    if (isChecked) {
      doc.setFillColor(22, 163, 74);
      doc.rect(boxX, currentBoxY, 4, 4, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text('✓', boxX + 0.7, currentBoxY + 3.1);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
    }

    doc.setFontSize(8.5);
    doc.text(action, boxX + 6, currentBoxY + 3.2);

    if (idx % 2 === 1 || idx === allActions.length - 1) {
      actY += 6.5;
    }
  });

  y = actY + 4;

  // 6. SECTION 4: FACILITIES TEAM REMARKS
  ensureSpace(32);
  renderSectionHeader('4. FACILITIES TEAM REMARKS');

  const remarkBoxHeight = 22;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, contentWidth, remarkBoxHeight, 'DF');

  if (report.facilitiesRemarks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const remarkLines = doc.splitTextToSize(report.facilitiesRemarks, contentWidth - 6);
    doc.text(remarkLines, margin + 3, y + 5);
  } else {
    // Ruled lines for handwriting
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 4, y + 7, margin + contentWidth - 4, y + 7);
    doc.line(margin + 4, y + 13, margin + contentWidth - 4, y + 13);
    doc.line(margin + 4, y + 19, margin + contentWidth - 4, y + 19);
  }

  y += remarkBoxHeight + 7;

  // 7. SUPERVISOR DECLARATION
  ensureSpace(20);

  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 14, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentWidth, 14, 'S');

  // Navy accent strip
  doc.setFillColor(11, 64, 104);
  doc.rect(margin, y, 2.5, 14, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('SUPERVISOR DECLARATION:', margin + 5, y + 4.8);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const declText =
    'This issue was identified during routine cleaning inspection and has been officially reported to the Facilities Team for their necessary action.';
  doc.text(declText, margin + 5, y + 9.8);

  y += 20;

  // 8. DUAL SIGNATURE BLOCKS
  ensureSpace(40);

  const sigColWidth = (contentWidth - 8) / 2; // 86mm
  const sigBoxHeight = 35;

  // Left Box - Supervisor
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, sigColWidth, sigBoxHeight, 'DF');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 64, 104);
  doc.text('REPORTED BY (NETTOYAGE STATION)', margin + 3.5, y + 5.5);

  const supName = report.supervisorName || config?.supervisorName || 'MD JOY HOSSEN';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(supName.toUpperCase(), margin + 3.5, y + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Site Supervisor - Nettoyage Station', margin + 3.5, y + 17);

  const sigImg = report.supervisorSignature || config?.signature?.image;
  if (sigImg) {
    try {
      doc.addImage(sigImg, 'PNG', margin + sigColWidth - 38, y + 8, 34, 16);
    } catch (e) {}
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(22, 163, 74);
    doc.text('[ VERIFIED ELECTRONICALLY ]', margin + 3.5, y + 24);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Date: ${report.date || '-'}`, margin + 3.5, y + 30.5);

  // Right Box - Client Acknowledgement
  const rightX = margin + sigColWidth + 8;
  doc.rect(rightX, y, sigColWidth, sigBoxHeight, 'DF');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 64, 104);
  doc.text('CLIENT ACKNOWLEDGEMENT (FACILITIES)', rightX + 3.5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Name: ${report.clientAckName || '__________________________'}`, rightX + 3.5, y + 12.5);
  doc.text(`Department: ${report.clientAckDept || 'Facilities / Management'}`, rightX + 3.5, y + 17.5);
  doc.text(`Signature: ${report.clientAckSignature ? '[ Signed ]' : '_______________________'}`, rightX + 3.5, y + 22.5);
  doc.text(`Date: ${report.clientAckDate || '____ / ____ / ________'}`, rightX + 3.5, y + 27.5);

  // 9. GLOBAL MULTI-PAGE FOOTER PASS
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Multi-page top header bar for page > 1
    if (i > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`NETTOYAGE STATION — CLIENT ISSUE REPORT (${report.reportId || 'CIR'})`, margin, 10);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, 10, { align: 'right' });

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(margin, 12, pageWidth - margin, 12);
    }

    // Bottom Footer on ALL pages
    const footerY = pageHeight - 8;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Generated by MKS OPS ENTERPRISE • Nettoyage Station', margin, footerY);

    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
  }

  doc.save(`Client_Issue_Report_${report.reportId || 'CIR'}.pdf`);
};

export const generateWorkerNotePDF = async (
  note: WorkerNote,
  config?: SystemConfig | null
) => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // 210mm
  const pageHeight = doc.internal.pageSize.height; // 297mm
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  const maxUsableY = pageHeight - margin - 12;

  let y = margin;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > maxUsableY) {
      doc.addPage();
      y = margin + 5;
    }
  };

  const renderSectionHeader = (title: string) => {
    ensureSpace(12);
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, 3.5, 5.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(title.toUpperCase(), margin + 6, y + 4.2);

    y += 8;
  };

  // Header & Logo
  const targetLogoUrl = BRAND.logo || BRAND.driveLogo;
  let logoDataUrl = (await loadImageAsDataUrl(targetLogoUrl)) || getNettoyageLogo();
  const logoAspect = await getImageAspectRatio(logoDataUrl);

  let logoWidth = 55;
  let logoHeight = logoWidth / logoAspect;
  if (logoHeight > 16) {
    logoHeight = 16;
    logoWidth = logoHeight * logoAspect;
  }

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, y, logoWidth, logoHeight);
    } catch (e) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text('NETTOYAGE STATION', margin, y + 6);
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('WORKER NOTE & RECORD', pageWidth - margin, y + 4, { align: 'right' });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Ref: ${note.noteId || 'WN-2026-0001'}`, pageWidth - margin, y + 9.5, { align: 'right' });

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(`Date: ${note.date || '-'} ${note.time || ''}`, pageWidth - margin, y + 14, { align: 'right' });

  y = Math.max(y + logoHeight + 4, y + 17);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Metadata Card
  const col1X = margin + 4;
  const col2X = margin + 65;
  const col3X = margin + 124;

  const cardPadding = 4;
  const rowHeight = 6;
  const cardHeight = 3 * rowHeight + cardPadding * 2;

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentWidth, cardHeight, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.rect(margin, y, contentWidth, cardHeight, 'S');

  let gridY = y + cardPadding + 4;

  // Row 1
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('WORKER NAME:', col1X, gridY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text((note.workerName || '-').toUpperCase(), col1X + 26, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('EMPLOYEE ID:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.employeeId || 'N/A', col2X + 24, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('PRIORITY:', col3X, gridY);
  doc.setFont('helvetica', 'bold');
  if (note.priority === 'High') doc.setTextColor(225, 29, 72);
  else if (note.priority === 'Medium') doc.setTextColor(217, 119, 6);
  else doc.setTextColor(22, 163, 74);
  doc.text((note.priority || 'LOW').toUpperCase(), col3X + 18, gridY);

  // Row 2
  gridY += rowHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('DEPARTMENT:', col1X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.department || 'Operations', col1X + 25, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CATEGORY:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.category || 'General', col2X + 22, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STATUS:', col3X, gridY);
  doc.setFont('helvetica', 'bold');
  if (note.status === 'Closed' || note.status === 'Worker Acknowledged') doc.setTextColor(22, 163, 74);
  else doc.setTextColor(217, 119, 6);
  doc.text((note.status || 'OPEN').toUpperCase(), col3X + 18, gridY);

  // Row 3
  gridY += rowHeight;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('SUPERVISOR:', col1X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(note.supervisorName || config?.supervisorName || BRAND.supervisorName, col1X + 24, gridY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('RECORDED ON:', col2X, gridY);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${note.date || '-'} ${note.time || ''}`, col2X + 25, gridY);

  y += cardHeight + 7;

  // Section 1: Note Details
  renderSectionHeader('1. SUPERVISOR NOTES & REMARKS');

  const notesText = note.notes || 'No specific notes recorded.';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const notesLines = doc.splitTextToSize(notesText, contentWidth - 8);
  const notesBoxHeight = Math.max(25, notesLines.length * 4.5 + 6);

  ensureSpace(notesBoxHeight + 4);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, y, contentWidth, notesBoxHeight, 'DF');

  doc.setTextColor(51, 65, 85);
  doc.text(notesLines, margin + 4, y + 5);

  y += notesBoxHeight + 7;

  // Section 2: Photos if available
  if (note.photos && note.photos.length > 0) {
    ensureSpace(50);
    renderSectionHeader('2. ATTACHED PHOTOS & EVIDENCE');

    const photosCount = Math.min(note.photos.length, 3);
    const photoWidth = 54;
    const photoHeight = 38;
    const spacing = 6;

    for (let i = 0; i < photosCount; i++) {
      const photoUrl = note.photos[i];
      const photoX = margin + i * (photoWidth + spacing);

      try {
        if (photoUrl && photoUrl.startsWith('data:image')) {
          doc.addImage(photoUrl, 'JPEG', photoX, y, photoWidth, photoHeight);
        } else {
          doc.setFillColor(241, 245, 249);
          doc.rect(photoX, y, photoWidth, photoHeight, 'F');
        }
      } catch (e) {
        doc.setFillColor(241, 245, 249);
        doc.rect(photoX, y, photoWidth, photoHeight, 'F');
      }

      doc.setDrawColor(203, 213, 225);
      doc.rect(photoX, y, photoWidth, photoHeight, 'S');
    }

    y += photoHeight + 7;
  }

  // Section 3: Signatures & Declarations
  ensureSpace(40);
  renderSectionHeader('3. ACKNOWLEDGEMENT & DECLARATIONS');

  const sigColWidth = (contentWidth - 8) / 2;
  const sigBoxHeight = 35;

  // Left: Supervisor Signature
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, sigColWidth, sigBoxHeight, 'DF');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('ISSUED BY (SUPERVISOR)', margin + 3.5, y + 5.5);

  const supName = note.supervisorName || config?.supervisorName || BRAND.supervisorName;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(supName.toUpperCase(), margin + 3.5, y + 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Site Supervisor - Nettoyage Station', margin + 3.5, y + 17);

  if (note.supervisorSignature) {
    try {
      doc.addImage(note.supervisorSignature, 'PNG', margin + sigColWidth - 38, y + 8, 34, 16);
    } catch (e) {}
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(22, 163, 74);
    doc.text('[ ISSUED ELECTRONICALLY ]', margin + 3.5, y + 24);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Date: ${note.date || '-'}`, margin + 3.5, y + 30.5);

  // Right: Worker Acknowledgement
  const rightX = margin + sigColWidth + 8;
  doc.rect(rightX, y, sigColWidth, sigBoxHeight, 'DF');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('WORKER ACKNOWLEDGEMENT', rightX + 3.5, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Worker Name: ${(note.workerName || '').toUpperCase()}`, rightX + 3.5, y + 12.5);
  doc.text(`Employee ID: ${note.employeeId || 'N/A'}`, rightX + 3.5, y + 17.5);
  doc.text(`Status: ${note.status}`, rightX + 3.5, y + 22.5);

  if (note.workerSignature) {
    try {
      doc.addImage(note.workerSignature, 'PNG', rightX + sigColWidth - 38, y + 8, 34, 16);
    } catch (e) {}
  }

  doc.text(`Ack Date: ${note.workerAckDate || '____ / ____ / ________'}`, rightX + 3.5, y + 27.5);

  // Footer pass
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    const footerY = pageHeight - 8;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Generated by MKS OPS ENTERPRISE • Nettoyage Station', margin, footerY);

    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, footerY, { align: 'right' });
  }

  doc.save(`Worker_Note_${note.noteId || 'WN'}.pdf`);
};


