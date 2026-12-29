import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { OperationalRequest } from '../types';
import { BRAND } from '../constants/brand';
import { format } from 'date-fns';

/**
 * Generates an official Operational Request Slip / Voucher PDF
 */
export const generateOperationalRequestPDF = (
  req: OperationalRequest,
  siteName: string = 'MKS Instrument Nettoyage Station'
): jsPDF => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(11, 64, 104);
  doc.rect(margin, 12, contentWidth, 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('OPERATIONAL REQUEST & WORK SLIP', margin + 6, 20);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${BRAND.name} • SITE FACILITY & MAINTENANCE REQUEST RECORD`, margin + 6, 26.5);

  // Status & Priority Badges
  const isCompleted = req.status === 'COMPLETED';
  const isUrgent = req.priority === 'URGENT' || req.priority === 'HIGH';

  // Priority Pill
  doc.setFillColor(isUrgent ? 225 : 100, isUrgent ? 29 : 116, isUrgent ? 72 : 139);
  doc.roundedRect(pageWidth - margin - 60, 16.5, 24, 7, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(req.priority, pageWidth - margin - 48, 21, { align: 'center' });

  // Status Pill
  const statusColor: [number, number, number] = isCompleted
    ? [16, 185, 129]
    : req.status === 'IN PROGRESS'
    ? [37, 99, 235]
    : req.status.includes('WAITING')
    ? [217, 119, 6]
    : [100, 116, 139];
  doc.setFillColor(...statusColor);
  doc.roundedRect(pageWidth - margin - 33, 16.5, 30, 7, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  const truncatedStatus = req.status.length > 14 ? req.status.substring(0, 13) + '..' : req.status;
  doc.text(truncatedStatus, pageWidth - margin - 18, 21, { align: 'center' });

  let y = 37;

  // Metadata Table
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.8, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    body: [
      [
        { content: 'Request ID:', styles: { fontStyle: 'bold' } },
        req.requestId || 'N/A',
        { content: 'Request Date:', styles: { fontStyle: 'bold' } },
        req.requestDate || 'N/A'
      ],
      [
        { content: 'Requestor Name:', styles: { fontStyle: 'bold' } },
        req.requestorName || BRAND.supervisorName,
        { content: 'Requestor Dept:', styles: { fontStyle: 'bold' } },
        req.requestorDepartment || 'Operations / Cleaning'
      ],
      [
        { content: 'Request Type:', styles: { fontStyle: 'bold' } },
        req.requestType || 'OTHER',
        { content: 'Responsible Dept:', styles: { fontStyle: 'bold', textColor: [11, 64, 104] } },
        req.assignedDepartment || 'FACILITIES'
      ],
      [
        { content: 'Area / Location:', styles: { fontStyle: 'bold' } },
        req.location || 'Site Facility',
        { content: 'Required By Date:', styles: { fontStyle: 'bold', textColor: [194, 65, 12] } },
        req.requiredByDate || 'Immediate / Normal'
      ],
      [
        { content: 'Item / Scope of Work:', styles: { fontStyle: 'bold' } },
        req.itemOrWork || req.title,
        { content: 'Quantity & Unit:', styles: { fontStyle: 'bold' } },
        req.quantity ? `${req.quantity} ${req.unit || ''}` : 'As required'
      ],
      [
        { content: 'Estimated Cost:', styles: { fontStyle: 'bold' } },
        req.estimatedCost ? `RM ${req.estimatedCost}` : 'N/A (Routine Operational)',
        { content: 'Latest Follow-up:', styles: { fontStyle: 'bold' } },
        req.latestFollowUpDate ? `${req.latestFollowUpDate} ${req.latestFollowUpTime || ''}` : 'No follow-up yet'
      ]
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Title & Full Description Box
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 3.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [[`1. REQUEST TITLE: ${req.title.toUpperCase()}`]],
    body: [
      [
        `DESCRIPTION & JUSTIFICATION:\n${req.description || 'No detailed description provided.'}${
          req.remarks ? `\n\nREMARKS & SPECIFICATIONS:\n${req.remarks}` : ''
        }`
      ]
    ]
  });

  y = (doc as any).lastAutoTable.finalY + 5;

  // Follow-up History Log
  const followUpRows = (req.followUps && req.followUps.length > 0)
    ? req.followUps.map((fu, idx) => [
        `#${idx + 1}`,
        fu.date,
        fu.time || '-',
        fu.recordedBy || 'Supervisor',
        fu.note || '',
        fu.nextFollowUpDate ? `${fu.nextFollowUpDate} ${fu.nextFollowUpTime || ''}` : '-'
      ])
    : [
        ['-', req.requestDate, '-', req.requestorName, 'Initial request submitted. Awaiting acknowledgement.', req.nextFollowUpDate || '-']
      ];

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Log', 'Date', 'Time', 'Recorded By', 'Follow-up Details & Communications', 'Next Action/Due']],
    body: followUpRows,
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 22 },
      2: { cellWidth: 15 },
      3: { cellWidth: 28 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 30 }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 6;

  // Completion Block if completed
  if (isCompleted) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 3, textColor: [15, 23, 42] },
      headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['3. REQUEST CLOSURE & RESOLUTION DETAILS']],
      body: [
        [
          `Resolution Date: ${req.completedDate || req.updatedAt || 'Recorded'}\nClosed By: ${
            req.completedBy || BRAND.supervisorName
          }\nNotes / Evidence: ${req.completionNotes || 'Request completed and verified operational.'}`
        ]
      ]
    });
    y = (doc as any).lastAutoTable.finalY + 6;
  }

  // Ensure signatures fit on the page
  if (y > 240) {
    doc.addPage();
    y = 20;
  }

  // Signatures Section
  autoTable(doc, {
    startY: y,
    theme: 'plain',
    styles: { fontSize: 8, cellPadding: 2, textColor: [51, 65, 85] },
    body: [
      [
        {
          content: `REQUESTED & VERIFIED BY:\n\n\n____________________________________\n${req.requestorName || BRAND.supervisorName}\nSite Cleaning Supervisor\nDate: ${req.requestDate}`,
          styles: { halign: 'left' }
        },
        {
          content: `RECEIVED / ACKNOWLEDGED BY (${req.assignedDepartment}):\n\n\n____________________________________\nName: _____________________________\nDesignation: ______________________\nDate: _____________________________`,
          styles: { halign: 'right' }
        }
      ]
    ]
  });

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${BRAND.name} • Operational Safety & Request Management • ${siteName} • Page ${i} of ${totalPages}`,
      pageWidth / 2,
      290,
      { align: 'center' }
    );
  }

  return doc;
};

/**
 * Generates an operational request summary register report PDF
 */
export const generateRequestSummaryReportPDF = (
  requests: OperationalRequest[],
  filterTitle: string = 'ALL REQUESTS',
  siteName: string = 'MKS Instrument Nettoyage Station'
): jsPDF => {
  const doc = new jsPDF('l', 'mm', 'a4'); // Landscape for tabular overview
  const pageWidth = doc.internal.pageSize.width;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header
  doc.setFillColor(11, 64, 104);
  doc.rect(margin, 12, contentWidth, 18, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('OPERATIONAL REQUESTS SUMMARY REGISTER', margin + 6, 20);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${BRAND.name} • ${siteName} • Scope: ${filterTitle} • Generated: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, margin + 6, 26);

  // Quick stats
  const total = requests.length;
  const pending = requests.filter(r => ['PENDING', 'SUBMITTED', 'DRAFT', 'ACKNOWLEDGED'].includes(r.status)).length;
  const inProgress = requests.filter(r => r.status === 'IN PROGRESS').length;
  const waiting = requests.filter(r => r.status.includes('WAITING')).length;
  const completed = requests.filter(r => r.status === 'COMPLETED').length;
  const overdue = requests.filter(r => r.status === 'OVERDUE').length;

  autoTable(doc, {
    startY: 34,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, halign: 'center', textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
    head: [['TOTAL REQUESTS', 'PENDING / SUBMITTED', 'IN PROGRESS', 'WAITING', 'COMPLETED', 'OVERDUE']],
    body: [[total, pending, inProgress, waiting, completed, overdue]]
  });

  const tableData = requests.map(r => [
    r.requestId || '-',
    r.requestDate || '-',
    r.requestType || '-',
    r.title || '-',
    r.location || '-',
    r.assignedDepartment || '-',
    r.priority || '-',
    r.status || '-',
    r.requiredByDate || '-',
    r.latestFollowUpDate ? `${r.latestFollowUpDate}` : '-',
    r.nextFollowUpDate ? `${r.nextFollowUpDate}` : '-'
  ]);

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 4,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['ID', 'Date', 'Type', 'Title / Item', 'Location', 'Dept', 'Priority', 'Status', 'Required By', 'Last F/Up', 'Next F/Up']],
    body: tableData,
    columnStyles: {
      0: { cellWidth: 26, fontStyle: 'bold' },
      1: { cellWidth: 20 },
      2: { cellWidth: 26 },
      3: { cellWidth: 50 },
      4: { cellWidth: 26 },
      5: { cellWidth: 24 },
      6: { cellWidth: 18, halign: 'center' },
      7: { cellWidth: 26, halign: 'center' },
      8: { cellWidth: 22 },
      9: { cellWidth: 20 },
      10: { cellWidth: 20 }
    }
  });

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${BRAND.name} • Request Summary Report • ${siteName} • Page ${i} of ${totalPages}`,
      pageWidth / 2,
      200,
      { align: 'center' }
    );
  }

  return doc;
};
