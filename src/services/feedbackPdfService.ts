import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CustomerFeedback } from '../types';
import { BRAND } from '../constants/brand';
import { format } from 'date-fns';

export const generateFeedbackRecordPDF = (fb: CustomerFeedback): jsPDF => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(11, 64, 104);
  doc.rect(margin, 12, contentWidth, 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CUSTOMER FEEDBACK & COMPLAINT RECORD', margin + 6, 21);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${BRAND.name} • SUPERVISOR INVESTIGATION & CORRECTIVE ACTION`, margin + 6, 27);

  // Status Badge
  const statusColor: [number, number, number] = 
    fb.status === 'CLOSED' || fb.status === 'RESOLVED' ? [16, 185, 129] :
    fb.status === 'NEW' || fb.status === 'OPEN' ? [239, 68, 68] : [245, 158, 11];
  
  doc.setFillColor(...statusColor);
  doc.roundedRect(pageWidth - margin - 35, 17, 30, 8, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(fb.status, pageWidth - margin - 20, 22.5, { align: 'center' });

  let y = 38;

  // Metadata Table
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    body: [
      [
        { content: 'Feedback / Ticket ID:', styles: { fontStyle: 'bold' } },
        fb.feedbackId || '',
        { content: 'Date & Time:', styles: { fontStyle: 'bold' } },
        `${fb.date || ''} ${fb.time || ''}`
      ],
      [
        { content: 'Feedback Type:', styles: { fontStyle: 'bold' } },
        fb.feedbackType || '',
        { content: 'Severity Level:', styles: { fontStyle: 'bold' } },
        fb.severity || ''
      ],
      [
        { content: 'Customer / Dept:', styles: { fontStyle: 'bold' } },
        fb.customerDept || 'N/A',
        { content: 'Area / Location:', styles: { fontStyle: 'bold' } },
        fb.areaLocation || 'N/A'
      ],
      [
        { content: 'Source:', styles: { fontStyle: 'bold' } },
        fb.source || 'Direct',
        { content: 'Reported By:', styles: { fontStyle: 'bold' } },
        fb.reportedBy || 'Staff'
      ],
      [
        { content: 'Linked Cleaner:', styles: { fontStyle: 'bold' } },
        fb.assignedCleanerName || 'General Facility Team',
        { content: 'Investigation Status:', styles: { fontStyle: 'bold' } },
        fb.investigationStatus || 'Pending Investigation'
      ]
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  // Description & Problem Details
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['1. FEEDBACK / COMPLAINT DESCRIPTION']],
    body: [[fb.description || 'No detailed description provided.']]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Actions Matrix
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['2. INVESTIGATION & ACTIONS (CAPA)']],
    body: [
      [{ content: 'Immediate Action Taken:', styles: { fontStyle: 'bold' } }, fb.immediateAction || 'Immediate containment executed.'],
      [{ content: 'Root Cause Identified:', styles: { fontStyle: 'bold' } }, fb.rootCause || 'Under investigation.'],
      [{ content: 'Corrective Action (CA):', styles: { fontStyle: 'bold' } }, fb.correctiveAction || 'Re-cleaning and quality review performed.'],
      [{ content: 'Preventive Action (PA):', styles: { fontStyle: 'bold' } }, fb.preventiveAction || 'Refresher training & regular supervisor audits scheduled.']
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Follow-up, Notes & Closure
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['3. FOLLOW-UP, NOTES & CLOSURE']],
    body: [
      [
        { content: 'Follow-up Date:', styles: { fontStyle: 'bold' } },
        fb.followUpDate || 'N/A',
        { content: 'Closure Date:', styles: { fontStyle: 'bold' } },
        fb.closureDate || (fb.status === 'CLOSED' ? 'Closed' : 'Pending')
      ],
      [
        { content: 'Customer Confirmation:', styles: { fontStyle: 'bold' } },
        { content: fb.customerConfirmation || 'Awaiting final customer sign-off.', colSpan: 3 }
      ],
      [
        { content: 'Supervisor Notes:', styles: { fontStyle: 'bold' } },
        { content: fb.supervisorNotes || 'Standard corrective protocol adhered to.', colSpan: 3 }
      ]
    ]
  });

  // Footer / Sign-off block
  const footerY = 250;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY, pageWidth - margin, footerY);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('INVESTIGATED & VERIFIED BY:', margin, footerY + 7);
  doc.text('CLIENT ACKNOWLEDGEMENT:', margin + 110, footerY + 7);

  doc.setFont('helvetica', 'normal');
  doc.text(`${BRAND.supervisorName} (Site Supervisor)`, margin, footerY + 13);
  doc.text('Date: ' + format(new Date(), 'dd/MM/yyyy'), margin, footerY + 18);

  doc.text('Signature / Stamp: ______________________', margin + 110, footerY + 13);
  doc.text('Date: ______________________', margin + 110, footerY + 18);

  doc.setFontSize(7.5);
  doc.text(`Official Document • Generated by ${BRAND.name} Quality System • Record ID: ${fb.feedbackId}`, pageWidth / 2, 285, { align: 'center' });

  return doc;
};
