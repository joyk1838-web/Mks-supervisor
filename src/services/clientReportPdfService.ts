import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { ClientReportRecord, SystemConfig } from '../types';

export const generateClientOperationalReportPDF = (
  report: ClientReportRecord,
  config?: SystemConfig | null
): jsPDF => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width;
  const pageHeight = doc.internal.pageSize.height;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const primaryNavy: [number, number, number] = [11, 64, 104];
  const darkNavy: [number, number, number] = [15, 23, 42];
  const slateHeader: [number, number, number] = [51, 65, 85];
  const borderGray: [number, number, number] = [203, 213, 225];
  const lightBg: [number, number, number] = [248, 250, 252];
  const softBlue: [number, number, number] = [239, 246, 255];
  const textDark: [number, number, number] = [30, 41, 59];
  const textMuted: [number, number, number] = [100, 116, 139];

  const drawSubHeader = () => {
    doc.setFillColor(...primaryNavy);
    doc.rect(margin, 9, contentWidth, 6, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(`${BRAND.name} • CLIENT OPERATIONAL PERFORMANCE REPORT`, margin + 3, 13.2);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `REF: ${report.reportNumber} (v${report.version || 1}) | ${report.startDate} to ${report.endDate}`,
      margin + contentWidth - 3,
      13.2,
      { align: 'right' }
    );
  };

  const ensureSpace = (currentY: number, minHeight = 36): number => {
    if (currentY + minHeight > pageHeight - 16) {
      doc.addPage();
      drawSubHeader();
      return 20;
    }
    return currentY;
  };

  const drawSectionHeader = (y: number, num: string, title: string, badge?: string): number => {
    const safeY = ensureSpace(y, 26);
    doc.setFillColor(...primaryNavy);
    doc.roundedRect(margin, safeY, contentWidth, 6.8, 1.2, 1.2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(`${num}. ${title.toUpperCase()}`, margin + 3, safeY + 4.7);

    if (badge) {
      const bW = doc.getTextWidth(badge) + 6;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin + contentWidth - bW - 2.5, safeY + 1.1, bW, 4.6, 0.8, 0.8, 'F');
      doc.setTextColor(...primaryNavy);
      doc.setFontSize(6.6);
      doc.text(badge, margin + contentWidth - bW / 2 - 2.5, safeY + 4.2, { align: 'center' });
    }
    return safeY + 9;
  };

  const drawFillBar = (
    x: number,
    y: number,
    w: number,
    label: string,
    pct: number,
    barColor: [number, number, number]
  ) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...textDark);
    doc.text(label, x, y);
    doc.setTextColor(...barColor);
    doc.text(`${clamped}%`, x + w, y, { align: 'right' });

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(x, y + 1.6, w, 3.2, 0.8, 0.8, 'F');
    if (clamped > 0) {
      doc.setFillColor(...barColor);
      doc.roundedRect(x, y + 1.6, Math.max(2, (w * clamped) / 100), 3.2, 0.8, 0.8, 'F');
    }
  };

  // ==================== PAGE 1 HEADER ====================
  let y = 11;
  const logo = getNettoyageLogo();
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', margin, y - 1, 42, 12);
    } catch {
      doc.setTextColor(...primaryNavy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(BRAND.name, margin, y + 6);
    }
  } else {
    doc.setTextColor(...primaryNavy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(BRAND.name, margin, y + 6);
  }

  doc.setTextColor(...primaryNavy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('MKS CLEANING — CLIENT OPERATIONAL PERFORMANCE REPORT', margin + contentWidth, y + 3, { align: 'right' });
  doc.setFontSize(7.5);
  doc.setTextColor(...textMuted);
  doc.text(
    `${report.reportType.toUpperCase()} SERVICE REPORT • ${report.siteName || 'MKS Instrument'} • VERSION ${report.version || 1}`,
    margin + contentWidth,
    y + 7.5,
    { align: 'right' }
  );

  y += 13;
  doc.setDrawColor(...primaryNavy);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + contentWidth, y);
  y += 2.5;

  // Metadata Box
  doc.setFillColor(...lightBg);
  doc.rect(margin, y, contentWidth, 14, 'F');
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentWidth, 14, 'S');

  const metaCols = [
    { label: 'REPORT NUMBER & VERSION', val: `${report.reportNumber} (v${report.version || 1})` },
    { label: 'SITE / DEPARTMENT SCOPE', val: `${report.siteName || 'MKS Instrument'} (${report.departmentFilter || 'All'})` },
    { label: 'REPORTING PERIOD', val: `${report.startDate} to ${report.endDate}` },
    { label: 'PREPARED BY / STATUS', val: `${report.preparedBy || BRAND.supervisorName} • ${report.status}` }
  ];
  const colW = contentWidth / 4;
  metaCols.forEach((m, i) => {
    const cx = margin + i * colW;
    if (i > 0) doc.line(cx, y, cx, y + 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...textMuted);
    doc.text(m.label, cx + 2.5, y + 4.5);
    doc.setFontSize(7);
    doc.setTextColor(...darkNavy);
    doc.text(doc.splitTextToSize(m.val, colW - 5)[0] || m.val, cx + 2.5, y + 10);
  });

  y += 17;

  // Executive Summary & KPI Bars
  doc.setFillColor(...softBlue);
  doc.roundedRect(margin, y, contentWidth, 15, 1.2, 1.2, 'F');
  doc.setDrawColor(...borderGray);
  doc.roundedRect(margin, y, contentWidth, 15, 1.2, 1.2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...primaryNavy);
  doc.text('EXECUTIVE OPERATIONS SUMMARY', margin + 3, y + 4.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...textDark);
  const execLines = doc.splitTextToSize(report.executiveSummary || '', contentWidth - 6);
  doc.text(execLines.slice(0, 2), margin + 3, y + 8.5);
  y += 17.5;

  // KPI Bar Chart Strip (4 Visual Progress Bars)
  const attRate = report.sections.attendance.attendanceRate;
  const dailyRate = report.sections.dailyTasks.completionRate;
  const periodicTotal = report.sections.periodicTasks.total;
  const periodicRate = periodicTotal > 0 ? Math.round((report.sections.periodicTasks.completed / periodicTotal) * 100) : 100;
  const cmpTotal = report.sections.complaintsAndIssues.totalComplaints;
  const cmpRate = cmpTotal > 0 ? Math.round((report.sections.complaintsAndIssues.resolvedComplaints / cmpTotal) * 100) : 100;

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, contentWidth, 16, 1.2, 1.2, 'F');
  doc.setDrawColor(...borderGray);
  doc.roundedRect(margin, y, contentWidth, 16, 1.2, 1.2, 'S');
  const barW = (contentWidth - 18) / 4;
  drawFillBar(margin + 3, y + 5, barW, 'ATTENDANCE RATE', attRate, [4, 120, 87]);
  drawFillBar(margin + 3 + barW + 4, y + 5, barW, 'DAILY TASKS MET', dailyRate, [11, 64, 104]);
  drawFillBar(margin + 3 + (barW + 4) * 2, y + 5, barW, 'PERIODIC TASKS', periodicRate, [37, 99, 235]);
  drawFillBar(margin + 3 + (barW + 4) * 3, y + 5, barW, 'COMPLAINT CLOSURE', cmpRate, cmpRate >= 80 ? [4, 120, 87] : [217, 119, 6]);
  y += 19;

  // 1. Attendance & Manpower
  const att = report.sections.attendance;
  y = drawSectionHeader(
    y,
    '1',
    'Attendance & Manpower',
    `Rate: ${att.attendanceRate}% (${att.presentTotal}/${att.targetTotal || att.presentTotal})`
  );
  autoTable(doc, {
    startY: y,
    head: [['DATE', 'PRESENT', 'TARGET', 'MC / LEAVE', 'ABSENT', 'BUFFER / SUPPORT']],
    body: att.rows.length > 0
      ? att.rows.map(r => [r.date, `${r.present} Pax`, `${r.target} Pax`, `${r.mc}`, `${r.absent}`, `${r.support}`])
      : [['Period Total', `${att.presentTotal} Pax`, `${att.targetTotal} Pax`, `${att.mcCount}`, `${att.absentCount}`, `${att.bufferSupportCount}`]],
    theme: 'grid',
    headStyles: { fillColor: primaryNavy, fontSize: 6.6, halign: 'center' },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 2. Inventory & Consumables Requests
  const inv = report.sections.inventory;
  y = drawSectionHeader(
    y,
    '2',
    'Inventory & Consumables Requests',
    `${inv.requestsCount} Requests (${inv.fulfilledCount} Fulfilled)`
  );
  autoTable(doc, {
    startY: y,
    head: [['CONSUMABLE / MATERIAL', 'CATEGORY', 'QUANTITY', 'STATUS', 'REMARKS']],
    body: inv.rows.length > 0
      ? inv.rows.map(r => [r.item, r.category, r.quantity, r.status, r.remarks])
      : [['Routine Consumables & Chemicals', 'Stock Control', 'Sufficient', 'NORMAL', 'No supply shortage recorded']],
    theme: 'grid',
    headStyles: { fillColor: slateHeader, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 3. Visual Machine Inspection
  const mach = report.sections.visualMachineInspection;
  y = drawSectionHeader(
    y,
    '3',
    'Visual Machine Inspection & Equipment Audit',
    `Good: ${mach.goodCount} | Attention: ${mach.attentionCount} | Unsafe: ${mach.unsafeCount}`
  );
  autoTable(doc, {
    startY: y,
    head: [['DATE', 'MACHINE / ASSET', 'CONDITION', 'INSPECTOR', 'REMARKS']],
    body: mach.rows.length > 0
      ? mach.rows.map(r => [r.date, r.machine, r.condition, r.inspector, r.remarks])
      : [['Period', 'Site Equipment Fleet', 'GOOD / SAFE', report.preparedBy || BRAND.supervisorName, 'All operational machines passed inspection']],
    theme: 'grid',
    headStyles: { fillColor: primaryNavy, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 4. Daily Routine Tasks
  const daily = report.sections.dailyTasks;
  y = drawSectionHeader(
    y,
    '4',
    'Daily Routine Tasks Compliance',
    `${daily.completed}/${daily.totalScheduled} (${daily.completionRate}%)`
  );
  autoTable(doc, {
    startY: y,
    head: [['AREA / ZONE', 'SCHEDULED', 'COMPLETED', 'COMPLETION RATE']],
    body: daily.rows.length > 0
      ? daily.rows.map(r => [r.area, String(r.scheduled), String(r.completed), r.rate])
      : [['All Contracted Zones', String(daily.totalScheduled), String(daily.completed), `${daily.completionRate}%`]],
    theme: 'grid',
    headStyles: { fillColor: primaryNavy, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 5. Ad-Hoc Tasks
  const adhoc = report.sections.adHocTasks;
  y = drawSectionHeader(
    y,
    '5',
    'Ad-Hoc Tasks & Special Support',
    `Total: ${adhoc.total} | Completed: ${adhoc.completed} | Hours: ${adhoc.totalSupportHours}h`
  );
  autoTable(doc, {
    startY: y,
    head: [['AD-HOC ID', 'TASK TITLE / WORK', 'AREA', 'REQUESTOR', 'STATUS', 'COMPLETED DATE']],
    body: adhoc.rows.length > 0
      ? adhoc.rows.map(r => [r.id, r.title, r.area, r.requestor, r.status, r.completedDate || '-'])
      : [['-', 'No special ad-hoc requests logged in this period', '-', '-', 'N/A', '-']],
    theme: 'grid',
    headStyles: { fillColor: slateHeader, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 6. Periodic Tasks
  const per = report.sections.periodicTasks;
  y = drawSectionHeader(
    y,
    '6',
    'Periodic & Scheduled Deep Cleaning Tasks',
    `Completed: ${per.completed}/${per.total}`
  );
  autoTable(doc, {
    startY: y,
    head: [['TASK NAME', 'AREA', 'FREQUENCY', 'DUE DATE', 'STATUS']],
    body: per.rows.length > 0
      ? per.rows.map(r => [r.taskName, r.area, r.frequency, r.dueDate, r.status])
      : [['Scheduled Periodic Deep Cleaning', 'All Areas', 'PERIODIC', report.endDate, 'COMPLETED']],
    theme: 'grid',
    headStyles: { fillColor: primaryNavy, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 7. Next Week / Cycle Plan
  const nextPlan = report.sections.nextWeekPlan;
  y = drawSectionHeader(y, '7', 'Next Week / Next Cycle Operational Plan', `${nextPlan.rows.length} Planned Items`);
  autoTable(doc, {
    startY: y,
    head: [['PLANNED TASK', 'AREA / ZONE', 'FREQUENCY', 'PLANNED DATE', 'ASSIGNED PIC / TEAM']],
    body: nextPlan.rows.length > 0
      ? nextPlan.rows.map(r => [r.taskName, r.area, r.frequency, r.plannedDate, r.assignedTo])
      : [['Standard Daily & Periodic Cleaning Coverage', 'All Facility Zones', 'DAILY / WEEKLY', 'Next Cycle', 'MKS Cleaning Team']],
    theme: 'grid',
    headStyles: { fillColor: [27, 67, 109], fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 8. Complaints & Client Issues
  const cmp = report.sections.complaintsAndIssues;
  y = drawSectionHeader(
    y,
    '8',
    'Customer Complaints & Facility Issue Reports',
    `Complaints: ${cmp.resolvedComplaints}/${cmp.totalComplaints} Resolved | Facility Issues: ${cmp.totalClientIssues}`
  );
  autoTable(doc, {
    startY: y,
    head: [['REF ID', 'TYPE', 'AREA / LOCATION', 'DESCRIPTION / SUMMARY', 'SEVERITY / PRIORITY', 'STATUS']],
    body: cmp.rows.length > 0
      ? cmp.rows.map(r => [r.refId, r.type, r.area, r.description, r.severity, r.status])
      : [['-', 'Clean Record', 'All Areas', 'Zero open customer complaints or unresolved issues in this reporting period.', 'LOW', 'CLEAR']],
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9], fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 9. Request Management
  const reqs = report.sections.requestManagement;
  y = drawSectionHeader(
    y,
    '9',
    'Operational Request Management',
    `Total: ${reqs.total} | Completed: ${reqs.completed} | Pending: ${reqs.pending}`
  );
  autoTable(doc, {
    startY: y,
    head: [['REQ ID', 'REQUEST TITLE', 'ASSIGNED DEPT', 'PRIORITY', 'STATUS']],
    body: reqs.rows.length > 0
      ? reqs.rows.map(r => [r.reqId, r.title, r.department, r.priority, r.status])
      : [['-', 'No operational requests recorded in this period', '-', '-', 'CLEAR']],
    theme: 'grid',
    headStyles: { fillColor: slateHeader, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 10. Corrective Actions, Training & Kaizen
  const cap = report.sections.correctiveActionsAndTraining;
  y = drawSectionHeader(
    y,
    '10',
    'Corrective Actions, Cleaner Training & Kaizen Improvements',
    `Training: ${cap.trainingSessions} (${cap.cleanersTrained} Pax) | Kaizen: ${cap.kaizenImplemented}/${cap.kaizenIdeas}`
  );
  autoTable(doc, {
    startY: y,
    head: [['RECORD TYPE', 'DATE', 'TOPIC / IMPROVEMENT / CAPA', 'TRAINER / PIC', 'STATUS']],
    body: cap.rows.length > 0
      ? cap.rows.map(r => [r.type, r.date, r.topicOrProblem, r.picOrTrainer, r.status])
      : [['Routine Coaching', report.endDate, 'On-site hygiene & cleanroom SOP adherence refresher', report.preparedBy || BRAND.supervisorName, 'ACTIVE']],
    theme: 'grid',
    headStyles: { fillColor: primaryNavy, fontSize: 6.6 },
    styles: { fontSize: 6.4, cellPadding: 1.7, textColor: textDark, lineColor: borderGray },
    margin: { left: margin, right: margin }
  });
  y = (doc as any).lastAutoTable.finalY + 6;

  // Supervisor Remarks + Dual Sign-Off Block
  y = ensureSpace(y, 50);
  if (report.supervisorRemarks) {
    doc.setFillColor(...lightBg);
    doc.roundedRect(margin, y, contentWidth, 12, 1, 1, 'F');
    doc.setDrawColor(...borderGray);
    doc.roundedRect(margin, y, contentWidth, 12, 1, 1, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...primaryNavy);
    doc.text('SUPERVISOR REMARKS:', margin + 3, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...textDark);
    doc.text(doc.splitTextToSize(report.supervisorRemarks, contentWidth - 6).slice(0, 2), margin + 3, y + 8);
    y += 14.5;
  }

  const boxW = (contentWidth - 6) / 2;
  const boxH = 34;

  // Supervisor Box
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, y, boxW, boxH, 'FD');
  doc.setFillColor(...lightBg);
  doc.rect(margin, y, boxW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...primaryNavy);
  doc.text('PREPARED & VERIFIED BY (NETTOYAGE STATION)', margin + 3, y + 3.8);

  if (config?.signature?.image) {
    try {
      doc.addImage(config.signature.image, 'PNG', margin + 4, y + 7, 30, 10);
    } catch {
      // ignore invalid image
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...darkNavy);
  doc.text((report.preparedBy || BRAND.supervisorName).toUpperCase(), margin + 4, y + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...textMuted);
  doc.text(config?.supervisorDesignation || 'Site Supervisor, Nettoyage Station', margin + 4, y + 26.5);
  doc.text(`Status: ${report.status} • Date: ${report.finalizedAt || report.endDate}`, margin + 4, y + 30.5);

  // Customer Sign-Off Box
  const rx = margin + boxW + 6;
  doc.setFillColor(255, 255, 255);
  doc.rect(rx, y, boxW, boxH, 'FD');
  doc.setFillColor(...lightBg);
  doc.rect(rx, y, boxW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...primaryNavy);
  doc.text('CUSTOMER / CLIENT ACKNOWLEDGEMENT (MKS INSTRUMENT)', rx + 3, y + 3.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...textDark);
  doc.text(`Verified: ${report.customerVerified ? 'YES — CUSTOMER VERIFIED' : 'Pending Acknowledgement'}`, rx + 4, y + 12);
  doc.text(`PIC Name: ${report.customerSignOffName || '________________________________'}`, rx + 4, y + 18.5);
  doc.text('Signature: ________________________________', rx + 4, y + 25);
  doc.text(`Date: ${report.endDate}`, rx + 4, y + 30.5);

  // Page Numbers on Every Page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const fy = pageHeight - 7.5;
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.25);
    doc.line(margin, fy - 2.5, margin + contentWidth, fy - 2.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...textMuted);
    doc.text(
      `${BRAND.name} • ${report.siteName || 'MKS Instrument'} • Confidential Operational Performance Report`,
      margin,
      fy
    );
    doc.text(`Page ${p} of ${totalPages}`, margin + contentWidth, fy, { align: 'right' });
  }

  return doc;
};
