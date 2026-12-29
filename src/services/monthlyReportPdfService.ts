import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND } from '../constants/brand';
import { format } from 'date-fns';

export interface MonthlyReportData {
  reportNumber: string;
  monthString: string; // e.g. "October 2026"
  siteName: string;
  preparedBy: string;
  companyName: string;
  attendance: {
    avgManpower: number;
    targetManpower: number;
    attendanceRate: number;
    totalMC: number;
    totalAbsent: number;
    totalSupportIn: number;
  };
  tasks: {
    totalCompleted: number;
    periodicCompletionRate: number;
    adHocTasksCompleted: number;
  };
  machines: {
    totalInspected: number;
    fullyOperational: number;
    maintenanceCompleted: number;
  };
  issues: {
    totalReported: number;
    totalResolved: number;
    openIssues: number;
  };
  feedback: {
    totalReceived: number;
    positiveCount: number;
    complaintsCount: number;
    resolvedCount: number;
  };
  training: {
    sessionsConducted: number;
    totalAttendees: number;
    topTopics: string[];
  };
  improvements: {
    ideasLogged: number;
    implementedCount: number;
  };
  executiveSummary: string;
  nextMonthPlan: string[];
}

export const generateMonthlyManagementReportPDF = (data: MonthlyReportData): jsPDF => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Primary Header
  doc.setFillColor(11, 64, 104);
  doc.rect(margin, 12, contentWidth, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MONTHLY MANAGEMENT SERVICE REPORT', margin + 6, 21);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${data.companyName} • ${data.siteName} • ${data.monthString.toUpperCase()}`, margin + 6, 27);

  // Metadata Table
  autoTable(doc, {
    startY: 38,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    body: [
      [
        { content: 'Report Number:', styles: { fontStyle: 'bold' } },
        data.reportNumber,
        { content: 'Reporting Period:', styles: { fontStyle: 'bold' } },
        data.monthString
      ],
      [
        { content: 'Site Location:', styles: { fontStyle: 'bold' } },
        data.siteName,
        { content: 'Prepared By:', styles: { fontStyle: 'bold' } },
        `${data.preparedBy} (Site Supervisor)`
      ]
    ]
  });

  let y = (doc as any).lastAutoTable.finalY + 5;

  // Executive Summary
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['1. EXECUTIVE OPERATIONS SUMMARY']],
    body: [[data.executiveSummary || 'Operations were executed in compliance with client hygiene and safety specifications.']]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Key KPI Matrix
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Operational KPI', 'Target', 'Actual / Achieved', 'Compliance Status']],
    body: [
      ['Manpower Attendance Rate', '≥ 95%', `${data.attendance.attendanceRate}%`, data.attendance.attendanceRate >= 95 ? 'Compliant' : 'Shortage Managed'],
      ['Periodic Cleaning Completion', '≥ 95%', `${data.tasks.periodicCompletionRate}%`, 'Completed'],
      ['Total Routine Tasks Executed', 'Scheduled', `${data.tasks.totalCompleted} Tasks`, 'Verified'],
      ['Ad-Hoc / Special Client Requests', 'As Required', `${data.tasks.adHocTasksCompleted} Tasks`, 'Fulfilled'],
      ['Machine Safety & Inspections', '100%', `${data.machines.fullyOperational}/${data.machines.totalInspected} Operational`, 'Certified Safe'],
      ['Customer Feedback Tickets', 'Zero Open', `${data.feedback.positiveCount} Positive / ${data.feedback.complaintsCount} Complaints`, `${data.feedback.resolvedCount} Resolved`],
      ['Cleaner Training Sessions', 'Monthly', `${data.training.sessionsConducted} Sessions (${data.training.totalAttendees} Attendees)`, 'Conducted'],
      ['Continuous Improvements (Kaizen)', 'Ongoing', `${data.improvements.implementedCount} Implemented`, 'Active']
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Training & Kaizen
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['2. PEOPLE COMPETENCY & SYSTEM IMPROVEMENTS']],
    body: [
      [{ content: 'Key Training Topics Covered:', styles: { fontStyle: 'bold' } }, data.training.topTopics.join(', ') || 'General Cleaning, PPE, Machine Safety'],
      [{ content: 'Continuous Improvements:', styles: { fontStyle: 'bold' } }, `${data.improvements.ideasLogged} proposed, ${data.improvements.implementedCount} fully implemented on site.`]
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Next Month Priorities
  const planRows = data.nextMonthPlan.map((item, idx) => [`${idx + 1}.`, item]);
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['#', '3. FOCUS & ACTION PLAN FOR NEXT MONTH']],
    body: planRows.length > 0 ? planRows : [['1.', 'Sustain 100% routine cleaning across production block and cleanrooms.']]
  });

  // Footer / Sign-off
  const footerY = 250;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY, pageWidth - margin, footerY);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('PREPARED & VERIFIED BY:', margin, footerY + 6);
  doc.text('CLIENT MANAGEMENT REVIEW:', margin + 110, footerY + 6);

  doc.setFont('helvetica', 'normal');
  doc.text(`${data.preparedBy} (Site Supervisor)`, margin, footerY + 12);
  doc.text(`Date: ${format(new Date(), 'dd/MM/yyyy')}`, margin, footerY + 17);

  doc.text('Client Representative: ______________________', margin + 110, footerY + 12);
  doc.text('Date: ______________________', margin + 110, footerY + 17);

  doc.setFontSize(7.5);
  doc.text(`Official Document • Generated by ${BRAND.name} Operations Management System`, pageWidth / 2, 285, { align: 'center' });

  return doc;
};
