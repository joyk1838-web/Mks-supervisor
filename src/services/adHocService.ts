import { collection, getDocs, serverTimestamp } from 'firebase/firestore';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { db } from '../lib/firebase';
import { addDocumentVerified, saveDocumentVerified, toDate } from './db';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getSystemTime } from '../utils/timezone';
import {
  AdHocTask,
  AdHocStatusExtended,
  AdHocCategory,
  AdHocPriority,
  AdHocAssignedCleaner,
  AdHocTimelineEntry,
  SystemConfig
} from '../types';

export const AD_HOC_CATEGORIES: AdHocCategory[] = [
  'Customer Request',
  'Management Request',
  'Additional Cleaning',
  'Deep Cleaning',
  'Emergency Cleaning',
  'Maintenance Support',
  'Special Arrangement',
  'Event Support',
  'Inspection Finding',
  'Other'
];

export const AD_HOC_STATUSES: AdHocStatusExtended[] = [
  'NEW',
  'PENDING',
  'APPROVED',
  'ASSIGNED',
  'IN PROGRESS',
  'ON HOLD',
  'WAITING FOR CUSTOMER',
  'COMPLETED',
  'VERIFIED',
  'CANCELLED'
];

export const AD_HOC_PRIORITIES: AdHocPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

export const AD_HOC_TEAMS = [
  'MKS General Operations',
  'Washroom & Hygiene Team',
  'Production & Cleanroom Team',
  'Office & Common Area Team',
  'Floor Care & Scrubbing Crew',
  'Glass & High Dusting Team',
  'Rapid Response Buffer Squad'
];

export type AdHocReportType =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'CUSTOMER'
  | 'AREA'
  | 'EMPLOYEE'
  | 'PENDING'
  | 'COMPLETED';

export function normalizeAdHocStatus(status: string | undefined): AdHocStatusExtended {
  const s = (status || 'NEW').toUpperCase().trim();
  if (s === 'IN_PROGRESS' || s === 'IN PROGRESS') return 'IN PROGRESS';
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'VERIFIED') return 'VERIFIED';
  if (s === 'CANCELLED') return 'CANCELLED';
  if (s === 'PENDING') return 'PENDING';
  if (s === 'APPROVED') return 'APPROVED';
  if (s === 'ASSIGNED') return 'ASSIGNED';
  if (s === 'ON HOLD' || s === 'ON_HOLD') return 'ON HOLD';
  if (s === 'WAITING FOR CUSTOMER') return 'WAITING FOR CUSTOMER';
  if (s === 'NEW') return 'NEW';
  return 'PENDING';
}

export function isAdHocDone(status?: string): boolean {
  const norm = normalizeAdHocStatus(status);
  return norm === 'COMPLETED' || norm === 'VERIFIED' || norm === 'CANCELLED';
}

export function isAdHocOverdue(task: AdHocTask): boolean {
  if (isAdHocDone(task.status)) return false;
  const today = getSystemToday();
  const target = task.plannedStartDate || getTaskRequestDateStr(task);
  return Boolean(target && target < today);
}

export function getTaskRequestDateStr(task: AdHocTask): string {
  if (!task.dateRequested) return getSystemToday();
  if (typeof task.dateRequested === 'string' && /^\d{4}-\d{2}-\d{2}/.test(task.dateRequested)) {
    return task.dateRequested.slice(0, 10);
  }
  return format(toDate(task.dateRequested), 'yyyy-MM-dd');
}

export async function generateNextAdHocId(existingTasks?: AdHocTask[]): Promise<string> {
  const year = new Date().getFullYear();
  let maxSeq = 0;

  const inspectList = existingTasks && existingTasks.length > 0
    ? existingTasks
    : (await getDocs(collection(db, 'adHocTasks'))).docs.map(d => d.data() as AdHocTask);

  inspectList.forEach(t => {
    const code = t.adHocId || '';
    const match = code.match(/ADH-\d{4}-(\d+)/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
  });

  return `ADH-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function buildTimelineEntry(
  event: AdHocTimelineEntry['event'],
  note: string,
  performedBy: string = BRAND.supervisorName,
  status?: string
): AdHocTimelineEntry {
  return {
    id: `TL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: getSystemToday(),
    time: getSystemTime(),
    event,
    status,
    note,
    performedBy
  };
}

export function inferTimelineEventForStatus(prevStatus: string | undefined, nextStatus: AdHocStatusExtended): AdHocTimelineEntry['event'] {
  const prev = normalizeAdHocStatus(prevStatus);
  if (nextStatus === 'APPROVED') return 'Task Approved';
  if (nextStatus === 'ASSIGNED') return 'Task Assigned';
  if (nextStatus === 'IN PROGRESS') {
    return prev === 'ON HOLD' ? 'Work Resumed' : 'Work Started';
  }
  if (nextStatus === 'ON HOLD') return 'Work Paused';
  if (nextStatus === 'COMPLETED') return 'Work Completed';
  if (nextStatus === 'VERIFIED') return 'Customer Verified';
  return 'Status Updated';
}

export async function saveAdHocTaskVerified(
  formData: Partial<AdHocTask>,
  existingTask: AdHocTask | null,
  existingList: AdHocTask[],
  userName: string = BRAND.supervisorName
): Promise<AdHocTask> {
  const isNew = !existingTask;
  const adHocId = formData.adHocId || existingTask?.adHocId || (await generateNextAdHocId(existingList));
  const nextStatus = normalizeAdHocStatus(formData.status as string);
  const previousTimeline = Array.isArray(existingTask?.timeline) ? [...existingTask!.timeline!] : [];

  const appendedEntries: AdHocTimelineEntry[] = [];
  if (isNew) {
    appendedEntries.push(
      buildTimelineEntry(
        'Task Created',
        `Ad-Hoc task "${formData.taskTitle || formData.description?.slice(0, 60)}" logged for ${formData.area || 'Site'}`,
        userName,
        nextStatus
      )
    );
    if ((formData.assignedCleaners && formData.assignedCleaners.length > 0) || formData.assignedTeam) {
      appendedEntries.push(
        buildTimelineEntry(
          'Task Assigned',
          `Assigned to ${(formData.assignedCleaners || []).map(c => c.name).join(', ') || formData.assignedTeam}`,
          userName,
          nextStatus
        )
      );
    }
  } else {
    const prevStatus = normalizeAdHocStatus(existingTask?.status as string);
    if (prevStatus !== nextStatus) {
      appendedEntries.push(
        buildTimelineEntry(
          inferTimelineEventForStatus(prevStatus, nextStatus),
          `Status updated from ${prevStatus} to ${nextStatus}`,
          userName,
          nextStatus
        )
      );
    } else {
      appendedEntries.push(
        buildTimelineEntry(
          'Assignment Updated',
          `Task details / assignment updated by ${userName}`,
          userName,
          nextStatus
        )
      );
    }
  }

  const combinedTimeline = [...previousTimeline, ...appendedEntries];

  const payload: Partial<AdHocTask> = {
    ...formData,
    adHocId,
    status: nextStatus,
    timeline: combinedTimeline,
    updatedBy: userName,
    updatedAt: serverTimestamp()
  };

  if (nextStatus === 'COMPLETED' && !payload.dateCompleted) {
    payload.dateCompleted = getSystemToday();
    payload.actualCompletionTime = payload.actualCompletionTime || getSystemTime();
  }

  if (nextStatus === 'VERIFIED' && payload.customerVerification) {
    payload.customerVerification = {
      ...payload.customerVerification,
      verified: true,
      verifiedDate: payload.customerVerification.verifiedDate || getSystemToday(),
      verifiedTime: payload.customerVerification.verifiedTime || getSystemTime()
    };
  }

  if (isNew) {
    const res = await addDocumentVerified<AdHocTask>(
      'adHocTasks',
      {
        ...payload,
        createdBy: userName,
        createdAt: serverTimestamp()
      },
      {
        customId: adHocId,
        module: 'AdHoc',
        user: userName,
        details: `Created ${adHocId}: ${payload.taskTitle || payload.description}`
      }
    );
    return res.data;
  } else {
    const res = await saveDocumentVerified<AdHocTask>(
      'adHocTasks',
      existingTask!.id,
      payload,
      {
        module: 'AdHoc',
        action: 'UPDATE',
        user: userName,
        details: `Updated ${adHocId}: ${payload.taskTitle || payload.description}`
      }
    );
    return res.data;
  }
}

export async function transitionAdHocTaskStatus(
  task: AdHocTask,
  nextStatus: AdHocStatusExtended,
  note?: string,
  userName: string = BRAND.supervisorName,
  extraFields: Partial<AdHocTask> = {}
): Promise<void> {
  const prev = normalizeAdHocStatus(task.status as string);
  const event = inferTimelineEventForStatus(prev, nextStatus);
  const timeline = [
    ...(Array.isArray(task.timeline) ? task.timeline : []),
    buildTimelineEntry(event, note || `Status moved from ${prev} -> ${nextStatus}`, userName, nextStatus)
  ];

  const updates: Partial<AdHocTask> = {
    ...extraFields,
    status: nextStatus,
    timeline,
    updatedBy: userName,
    updatedAt: serverTimestamp()
  };

  if (nextStatus === 'IN PROGRESS' && !task.actualStartTime) {
    updates.actualStartTime = getSystemTime();
  }
  if (nextStatus === 'COMPLETED') {
    updates.dateCompleted = extraFields.dateCompleted || getSystemToday();
    updates.actualCompletionTime = extraFields.actualCompletionTime || getSystemTime();
  }
  if (nextStatus === 'VERIFIED') {
    updates.customerVerification = {
      verified: true,
      verifiedBy: extraFields.customerVerification?.verifiedBy || 'Customer PIC',
      verifiedDate: getSystemToday(),
      verifiedTime: getSystemTime(),
      remarks: extraFields.customerVerification?.remarks || note || 'Verified satisfactory by Customer.'
    };
  }

  await saveDocumentVerified('adHocTasks', task.id, updates, {
    module: 'AdHoc',
    action: 'STATUS_CHANGE',
    user: userName,
    details: `${task.adHocId || task.id} ${prev} -> ${nextStatus}`
  });
}

export async function assignAdHocResources(
  task: AdHocTask,
  params: {
    assignedCleaners: AdHocAssignedCleaner[];
    assignedTeam: string;
    supportHC: number;
    plannedStartDate: string;
    plannedStartTime: string;
    supportTime: string;
    assignedSupervisor: string;
  },
  userName: string = BRAND.supervisorName
): Promise<void> {
  const names = params.assignedCleaners.map(c => c.name).join(', ') || params.assignedTeam;
  const currentStatus = normalizeAdHocStatus(task.status as string);
  const nextStatus: AdHocStatusExtended =
    currentStatus === 'NEW' || currentStatus === 'PENDING' || currentStatus === 'APPROVED'
      ? 'ASSIGNED'
      : currentStatus;

  const timeline = [
    ...(Array.isArray(task.timeline) ? task.timeline : []),
    buildTimelineEntry(
      task.assignedCleaners && task.assignedCleaners.length > 0 ? 'Assignment Updated' : 'Task Assigned',
      `Assigned to [${names}] (${params.supportHC} Pax, Team: ${params.assignedTeam}, Schedule: ${params.plannedStartDate} ${params.plannedStartTime || params.supportTime})`,
      userName,
      nextStatus
    )
  ];

  await saveDocumentVerified(
    'adHocTasks',
    task.id,
    {
      ...params,
      status: nextStatus,
      timeline,
      updatedBy: userName,
      updatedAt: serverTimestamp()
    },
    {
      module: 'AdHoc',
      action: 'UPDATE',
      user: userName,
      details: `Assigned resources to ${task.adHocId || task.id}: ${names}`
    }
  );
}

export function filterTasksForReportType(
  tasks: AdHocTask[],
  reportType: AdHocReportType,
  options: { customerDept?: string; area?: string; cleanerName?: string; refDate?: string } = {}
): AdHocTask[] {
  const refDate = options.refDate || getSystemToday();
  const baseList = tasks.filter(t => !t.isArchived);

  switch (reportType) {
    case 'DAILY':
      return baseList.filter(t => getTaskRequestDateStr(t) === refDate || t.plannedStartDate === refDate);
    case 'WEEKLY': {
      const d = parseISO(refDate);
      const start = format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      const end = format(endOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      return baseList.filter(t => {
        const dt = getTaskRequestDateStr(t);
        return dt >= start && dt <= end;
      });
    }
    case 'MONTHLY': {
      const monthPrefix = refDate.slice(0, 7);
      return baseList.filter(t => getTaskRequestDateStr(t).startsWith(monthPrefix));
    }
    case 'CUSTOMER':
      if (!options.customerDept || options.customerDept === 'ALL') return baseList;
      return baseList.filter(t => (t.customerDepartment || t.requestorDepartment) === options.customerDept);
    case 'AREA':
      if (!options.area || options.area === 'ALL') return baseList;
      return baseList.filter(t => t.area === options.area);
    case 'EMPLOYEE':
      if (!options.cleanerName || options.cleanerName === 'ALL') return baseList;
      return baseList.filter(t =>
        (t.assignedCleaners || []).some(c => c.name === options.cleanerName) ||
        t.assignedSupervisor === options.cleanerName
      );
    case 'PENDING':
      return baseList.filter(t => !isAdHocDone(t.status));
    case 'COMPLETED':
      return baseList.filter(t => {
        const s = normalizeAdHocStatus(t.status as string);
        return s === 'COMPLETED' || s === 'VERIFIED';
      });
    default:
      return baseList;
  }
}

export function exportAdHocReportPDF(
  tasks: AdHocTask[],
  reportType: AdHocReportType,
  config?: SystemConfig | null,
  subtitleDetail = ''
): void {
  const doc = new jsPDF('l', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const margin = 12;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 24, 'F');

  const logo = getNettoyageLogo();
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', margin, 5, 36, 11);
    } catch {
      // ignore
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`MKS CLEANING — AD-HOC TASK REPORT (${reportType})`, 54, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `${config?.companyName || BRAND.name} · Site: ${config?.siteName || 'MKS Instrument'} · Generated: ${getSystemToday()} ${getSystemTime()} MYT ${subtitleDetail ? `· ${subtitleDetail}` : ''}`,
    54,
    18
  );

  const completed = tasks.filter(t => ['COMPLETED', 'VERIFIED'].includes(normalizeAdHocStatus(t.status))).length;
  const verified = tasks.filter(t => normalizeAdHocStatus(t.status) === 'VERIFIED').length;
  const open = tasks.filter(t => !isAdHocDone(t.status)).length;
  const overdue = tasks.filter(isAdHocOverdue).length;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total: ${tasks.length}   |   Open/Active: ${open}   |   Completed: ${completed}   |   Customer Verified: ${verified}   |   Overdue: ${overdue}`,
    margin,
    31
  );

  const rows = tasks.map((t, idx) => [
    idx + 1,
    t.adHocId || t.id.slice(0, 10),
    getTaskRequestDateStr(t),
    t.taskTitle || t.description?.slice(0, 48) || '-',
    t.category || 'Other',
    t.area || '-',
    t.customerDepartment || t.requestorDepartment || '-',
    t.priority || 'NORMAL',
    (t.assignedCleaners || []).map(c => c.name).join(', ') || t.assignedTeam || 'Unassigned',
    `${t.supportHC || 1} Pax / ${t.actualWorkingHours || t.supportTime || '-'}`,
    normalizeAdHocStatus(t.status),
    t.customerVerification?.verified ? `Yes (${t.customerVerification.verifiedBy || 'PIC'})` : 'Pending'
  ]);

  autoTable(doc, {
    startY: 35,
    head: [['#', 'ID', 'Req Date', 'Title / Work Scope', 'Category', 'Area', 'Customer / Dept', 'Priority', 'Assigned Cleaner(s)', 'HC / Hours', 'Status', 'Verified']],
    body: rows.length > 0 ? rows : [['-', '-', '-', 'No Ad-Hoc records matching selected filter.', '-', '-', '-', '-', '-', '-', '-', '-']],
    styles: { fontSize: 7.2, cellPadding: 2 },
    headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });

  doc.save(`MKS_AdHoc_${reportType}_Report_${getSystemToday()}.pdf`);
}

export function exportAdHocReportExcel(tasks: AdHocTask[], reportType: AdHocReportType): void {
  const rows = tasks.map(t => ({
    'AD-HOC ID': t.adHocId || t.id,
    'Request Date': getTaskRequestDateStr(t),
    'Request Time': t.requestTime || '',
    'Requestor Name': t.requestorName,
    'Requestor Dept': t.requestorDepartment,
    'Customer / Dept': t.customerDepartment || t.requestorDepartment,
    'Task Title': t.taskTitle || t.description?.slice(0, 60),
    'Description': t.description,
    'Area / Location': t.area,
    'Category': t.category || 'Other',
    'Priority': t.priority || 'NORMAL',
    'Supervisor': t.assignedSupervisor || BRAND.supervisorName,
    'Assigned Cleaner(s)': (t.assignedCleaners || []).map(c => c.name).join(', '),
    'Assigned Team': t.assignedTeam || '',
    'Support HC': t.supportHC,
    'Support Time': t.supportTime,
    'Planned Start': `${t.plannedStartDate || ''} ${t.plannedStartTime || ''}`.trim(),
    'Actual Start Time': t.actualStartTime || '',
    'Date Completed': t.dateCompleted ? String(t.dateCompleted).slice(0, 10) : '',
    'Actual Completion Time': t.actualCompletionTime || '',
    'Working Hours': t.actualWorkingHours || '',
    'Status': normalizeAdHocStatus(t.status),
    'Customer Verified': t.customerVerification?.verified ? 'YES' : 'NO',
    'Verified By': t.customerVerification?.verifiedBy || '',
    'Remarks': t.remarks || t.arrangementDetails || ''
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `AdHoc_${reportType}`);
  XLSX.writeFile(wb, `MKS_AdHoc_${reportType}_${getSystemToday()}.xlsx`);
}

export function formatAdHocWhatsAppSummary(tasks: AdHocTask[], reportType: AdHocReportType): string {
  const completed = tasks.filter(t => ['COMPLETED', 'VERIFIED'].includes(normalizeAdHocStatus(t.status))).length;
  const open = tasks.filter(t => !isAdHocDone(t.status)).length;
  let msg = `*MKS CLEANING — AD-HOC REPORT (${reportType})*\n`;
  msg += `Date: ${getSystemToday()} | Total: ${tasks.length} | Open: ${open} | Completed: ${completed}\n`;
  msg += `--------------------------------\n`;
  tasks.slice(0, 10).forEach((t, i) => {
    msg += `${i + 1}. [${t.adHocId || 'ADH'}] *${t.taskTitle || t.description?.slice(0, 40)}*\n`;
    msg += `   Area: ${t.area} | Status: ${normalizeAdHocStatus(t.status)}\n`;
    const cleaners = (t.assignedCleaners || []).map(c => c.name).join(', ');
    if (cleaners) msg += `   Cleaners: ${cleaners}\n`;
  });
  return msg;
}
