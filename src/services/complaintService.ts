import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CustomerComplaint,
  ComplaintStatus,
  ComplaintSeverity,
  ComplaintTimelineEntry
} from '../types';
import {
  saveDocumentVerified,
  addDocumentVerified,
  serverTimestamp
} from './db';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getSystemTime } from '../utils/timezone';

export const COMPLAINT_CATEGORIES = [
  'Cleaning Quality',
  'Missed Area / Schedule',
  'Restroom Hygiene / Consumables',
  'Spill / Safety Hazard',
  'Odour / Waste Management',
  'Staff Conduct / Attendance',
  'Equipment / Chemical Issue',
  'Cleanroom Compliance',
  'Other'
];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'NEW',
  'INVESTIGATING',
  'ACTION REQUIRED',
  'IN PROGRESS',
  'WAITING FOR VERIFICATION',
  'RESOLVED',
  'CLOSED',
  'ESCALATED'
];

export async function generateNextComplaintId(): Promise<string> {
  const year = new Date().getFullYear();
  const suffix = String(Date.now()).slice(-4);
  return `CMP-${year}-${suffix}`;
}

export async function saveComplaintVerified(
  input: Partial<CustomerComplaint>,
  options: {
    isNew?: boolean;
    userName?: string;
    timelineAction?: string;
    timelineDetails?: string;
  } = {}
): Promise<CustomerComplaint> {
  const userName = options.userName || BRAND.supervisorName;
  const complaintId = input.complaintId || (await generateNextComplaintId());
  const id = input.id || complaintId;
  const existingTimeline: ComplaintTimelineEntry[] = Array.isArray(input.timeline) ? [...input.timeline] : [];

  const nowIso = `${getSystemToday()} ${getSystemTime()} MYT`;
  const entry: ComplaintTimelineEntry = {
    id: `TL-${Date.now()}`,
    action: options.timelineAction || (options.isNew ? 'Complaint Logged' : 'Complaint Updated'),
    details: options.timelineDetails || `Status: ${input.status || 'NEW'} · Severity: ${input.severity || 'MEDIUM'}`,
    performedBy: userName,
    timestamp: nowIso
  };

  const payload: Partial<CustomerComplaint> = {
    ...input,
    id,
    complaintId,
    date: input.date || getSystemToday(),
    time: input.time || getSystemTime(),
    status: input.status || 'NEW',
    severity: input.severity || 'MEDIUM',
    assignedSupervisor: input.assignedSupervisor || BRAND.supervisorName,
    timeline: [...existingTimeline, entry],
    isArchived: Boolean(input.isArchived),
    updatedBy: userName,
    updatedAt: serverTimestamp()
  };

  if (options.isNew) {
    const res = await addDocumentVerified<CustomerComplaint>('customerComplaints', payload, {
      customId: id,
      module: 'Complaints',
      user: userName,
      details: `Logged complaint ${complaintId}: ${payload.title} (${payload.areaLocation})`
    });
    return res.data;
  }

  const res = await saveDocumentVerified<CustomerComplaint>('customerComplaints', id, payload, {
    module: 'Complaints',
    action: 'UPDATE',
    user: userName,
    details: `Updated complaint ${complaintId} -> ${payload.status}`
  });
  return res.data;
}

export function generateComplaintSummaryPDF(
  complaints: CustomerComplaint[],
  title = 'CUSTOMER COMPLAINT & CAPA TRACKING REPORT'
) {
  const doc = new jsPDF('l', 'mm', 'a4');
  const logo = getNettoyageLogo();
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', 14, 10, 38, 11);
    } catch {
      // Fallback text only
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 60, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`MKS Facility Operations · Generated ${getSystemToday()} ${getSystemTime()} MYT · Total Records: ${complaints.length}`, 60, 22);

  const rows = complaints.map(c => [
    c.complaintId,
    c.date,
    c.customerDepartment,
    c.areaLocation,
    c.title,
    c.relatedEmployeeName || '-',
    c.severity,
    c.status,
    c.correctiveAction || c.immediateAction || '-'
  ]);

  autoTable(doc, {
    startY: 28,
    head: [['Ref ID', 'Date', 'Department', 'Area', 'Issue / Title', 'Related Cleaner', 'Severity', 'Status', 'CAPA Action']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });

  doc.save(`MKS_Customer_Complaints_${getSystemToday()}.pdf`);
}
