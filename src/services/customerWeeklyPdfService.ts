import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CustomerWeeklyReport } from '../types/customerWeeklyReport';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { SystemConfig } from '../types';

export const generateCustomerWeeklyServiceReportPDF = (
  report: CustomerWeeklyReport,
  config?: SystemConfig | null
): jsPDF => {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.width; // 210mm
  const pageHeight = doc.internal.pageSize.height; // 297mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Colors
  const primaryNavy: [number, number, number] = [11, 64, 104]; // #0B4068 Nettoyage Blue
  const darkNavy: [number, number, number] = [15, 23, 42]; // #0F172A Slate 900
  const brandBlue: [number, number, number] = [27, 67, 109];
  const borderGray: [number, number, number] = [203, 213, 225];
  const lightBg: [number, number, number] = [248, 250, 252];
  const softBlueBg: [number, number, number] = [240, 249, 255];
  const textDark: [number, number, number] = [30, 41, 59];
  const textMuted: [number, number, number] = [100, 116, 139];

  // Helper for Section Headers
  const drawSectionHeader = (y: number, numberStr: string, title: string, badge?: string): number => {
    doc.setFillColor(...primaryNavy);
    doc.roundedRect(margin, y, contentWidth, 7, 1.5, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${numberStr}. ${title.toUpperCase()}`, margin + 3.5, y + 4.8);

    if (badge) {
      const badgeW = doc.getTextWidth(badge) + 6;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin + contentWidth - badgeW - 3, y + 1.2, badgeW, 4.6, 1, 1, 'F');
      doc.setTextColor(...primaryNavy);
      doc.setFontSize(7);
      doc.text(badge, margin + contentWidth - badgeW / 2 - 3, y + 4.4, { align: 'center' });
    }

    return y + 9.5;
  };

  // Helper to add Running Header on sub-pages
  const drawSubPageHeader = (pageNum: number, title: string) => {
    // Top banner strip
    doc.setFillColor(...primaryNavy);
    doc.rect(margin, 10, contentWidth, 6.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(`${BRAND.name} • CUSTOMER WEEKLY SERVICE PERFORMANCE REPORT`, margin + 3, 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`REF: ${report.reportNumber} | ${report.weekNumber}`, margin + contentWidth - 3, 14.5, { align: 'right' });

    // Thin separator line
    doc.setDrawColor(...primaryNavy);
    doc.setLineWidth(0.3);
    doc.line(margin, 17.5, margin + contentWidth, 17.5);
  };

  // Helper for Page Footers
  const drawFooter = (pageNum: number, totalPages: number) => {
    const footY = pageHeight - 8;
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.3);
    doc.line(margin, footY - 2.5, margin + contentWidth, footY - 2.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...textMuted);
    doc.text(
      `${BRAND.name} • MKS Instrument Onsite Facilities Operations • Confidential Customer Document`,
      margin,
      footY
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, margin + contentWidth, footY, { align: 'right' });
  };

  // ==========================================
  // PAGE 1: HEADER, METADATA, EXEC SUMMARY, ATTENDANCE, INVENTORY, MACHINES
  // ==========================================
  let currentY = 12;

  // 1. Official Logo & Main Title Banner
  const logoDataUrl = getNettoyageLogo();
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, currentY - 2, 45, 13);
    } catch (e) {
      doc.setTextColor(...primaryNavy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text(BRAND.name, margin, currentY + 6);
    }
  } else {
    doc.setTextColor(...primaryNavy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(BRAND.name, margin, currentY + 6);
  }

  // Right Title Text
  doc.setTextColor(...primaryNavy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text('CUSTOMER WEEKLY SERVICE PERFORMANCE REPORT', margin + contentWidth, currentY + 3, { align: 'right' });
  
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...textMuted);
  doc.text('EXECUTIVE OPERATIONS & CLIENT ASSURANCE REPORT', margin + contentWidth, currentY + 7.5, { align: 'right' });

  // Divider Line
  currentY += 14;
  doc.setDrawColor(...primaryNavy);
  doc.setLineWidth(0.6);
  doc.line(margin, currentY, margin + contentWidth, currentY);
  currentY += 2.5;

  // Metadata Grid Box (Corporate Strip)
  doc.setFillColor(...lightBg);
  doc.rect(margin, currentY, contentWidth, 14, 'F');
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.rect(margin, currentY, contentWidth, 14, 'S');

  const colW = contentWidth / 4;
  const metaItems = [
    { label: 'CUSTOMER / SITE', value: report.siteName || 'MKS Instrument' },
    { label: 'REPORTING PERIOD', value: `${report.startDate} - ${report.endDate}` },
    { label: 'PREPARED BY', value: `${report.preparedBy || BRAND.supervisorName} (Site Supervisor)` },
    { label: 'OVERALL STATUS', value: report.executiveSummary.overallStatus.toUpperCase() }
  ];

  metaItems.forEach((item, idx) => {
    const cellX = margin + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(...borderGray);
      doc.line(cellX, currentY, cellX, currentY + 14);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...textMuted);
    doc.text(item.label, cellX + 3, currentY + 4.5);

    doc.setFontSize(7.5);
    if (idx === 3) {
      const isExcellent = report.executiveSummary.overallStatus === 'Excellent';
      doc.setTextColor(isExcellent ? 4 : 217, isExcellent ? 120 : 119, isExcellent ? 87 : 6);
    } else {
      doc.setTextColor(...darkNavy);
    }
    doc.text(item.value, cellX + 3, currentY + 10);
  });

  currentY += 17.5;

  // SECTION 1: EXECUTIVE SUMMARY
  currentY = drawSectionHeader(currentY, '1', 'Executive Summary', `Overall: ${report.executiveSummary.overallStatus}`);

  // 6 KPI Metric Cards
  const kpiW = (contentWidth - 10) / 6;
  const kpiH = 13.5;
  const kpis = [
    { label: 'WORKING DAYS', val: `${report.executiveSummary.totalWorkingDays || 6} Days`, color: primaryNavy },
    { label: 'AVG MANPOWER', val: `${report.executiveSummary.avgManpower || 15} Pax`, color: primaryNavy },
    { label: 'TASKS COMPLETED', val: `${report.executiveSummary.totalTasksCompleted || 0}`, color: [4, 120, 87] as [number, number, number] },
    { label: 'PENDING TASKS', val: `${report.executiveSummary.totalTasksPending || 0}`, color: [217, 119, 6] as [number, number, number] },
    { label: 'ISSUES REPORTED', val: `${report.executiveSummary.totalIssuesReported || 0}`, color: [14, 116, 144] as [number, number, number] },
    { label: 'PERIODIC TASKS', val: `${report.executiveSummary.periodicTaskCompletionRate || 100}%`, color: [4, 120, 87] as [number, number, number] },
  ];

  kpis.forEach((kpi, idx) => {
    const kpiX = margin + idx * (kpiW + 2);
    doc.setFillColor(...softBlueBg);
    doc.roundedRect(kpiX, currentY, kpiW, kpiH, 1, 1, 'F');
    doc.setDrawColor(...borderGray);
    doc.roundedRect(kpiX, currentY, kpiW, kpiH, 1, 1, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(...textMuted);
    doc.text(kpi.label, kpiX + kpiW / 2, currentY + 4, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.val, kpiX + kpiW / 2, currentY + 9.8, { align: 'center' });
  });

  currentY += kpiH + 4.5;

  // SECTION 2: ATTENDANCE & MANPOWER SUMMARY
  currentY = drawSectionHeader(currentY, '2', 'Attendance & Manpower Summary');

  const attSummary = report.attendanceSummary;
  const attRows = attSummary.dailyBreakdown?.map((d) => [
    `${d.date} (${d.dayName})`,
    `${d.target} Pax`,
    `${d.present} Pax`,
    `${d.support} Pax`,
    `${d.shortage} Pax`,
    `${d.totalOnsite} Pax`,
    d.status.toUpperCase()
  ]) || [];

  // Summary row at bottom
  attRows.push([
    'WEEKLY AVERAGE / TOTAL',
    `${attSummary.targetManpower} Pax Target`,
    `${attSummary.averagePresent} Pax Avg`,
    `${attSummary.totalSupportIn} Supp IN`,
    `${attSummary.totalShortageDays} Shortage`,
    `${attSummary.averageOnsite} Pax Avg`,
    attSummary.averageOnsite >= attSummary.targetManpower ? 'TARGET MET' : 'MANAGED BY SUPPORT'
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['DATE / DAY', 'TARGET', 'PRESENT', 'SUPPORT IN', 'SHORTAGE', 'TOTAL ONSITE', 'SERVICE STATUS']],
    body: attRows,
    theme: 'grid',
    headStyles: {
      fillColor: primaryNavy,
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.5,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 38 },
      1: { halign: 'center', cellWidth: 20 },
      2: { halign: 'center', cellWidth: 20 },
      3: { halign: 'center', cellWidth: 22 },
      4: { halign: 'center', cellWidth: 20 },
      5: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
      6: { halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.row.index === attRows.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
      if (data.column.index === 6 && data.section === 'body') {
        const val = String(data.cell.raw || '');
        if (val.includes('TARGET MET') || val.includes('NORMAL') || val.includes('EXCELLENT')) {
          data.cell.styles.textColor = [4, 120, 87];
        } else {
          data.cell.styles.textColor = [217, 119, 6];
        }
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 2;

  // Attendance Professional Note (Client Assurance)
  doc.setFillColor(...lightBg);
  doc.roundedRect(margin, currentY, contentWidth, 5.5, 1, 1, 'F');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.2);
  doc.setTextColor(...textDark);
  doc.text(
    `Note: ${attSummary.remarks || 'Manpower shortage during the week was covered through available support manpower to maintain service continuity.'}`,
    margin + 3,
    currentY + 3.8
  );

  currentY += 8.5;

  // SECTION 3: INVENTORY & CONSUMABLES MONITORING
  currentY = drawSectionHeader(currentY, '3', 'Inventory & Cleaning Supplies Monitoring');

  const invItems = report.inventorySummary.items || [];
  const invRows = invItems.map((inv) => [
    inv.itemName,
    `${inv.openingStock} ${inv.unit}`,
    `+${inv.received} ${inv.unit}`,
    `-${inv.used} ${inv.unit}`,
    `${inv.closingStock} ${inv.unit}`,
    inv.status.toUpperCase()
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['CONSUMABLE / CHEMICAL ITEM', 'OPENING STOCK', 'RECEIVED', 'USED THIS WEEK', 'CLOSING STOCK', 'SUPPLY STATUS']],
    body: invRows.length > 0 ? invRows : [['Routine Cleaning Chemicals & Consumables', 'Sufficient', 'Replenished', 'Used', 'Normal', 'NORMAL']],
    theme: 'grid',
    headStyles: {
      fillColor: [51, 65, 85],
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: 1.8
    },
    styles: {
      fontSize: 6.5,
      cellPadding: 1.6,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 62 },
      1: { halign: 'center', cellWidth: 24 },
      2: { halign: 'center', cellWidth: 22 },
      3: { halign: 'center', cellWidth: 26 },
      4: { halign: 'center', cellWidth: 24, fontStyle: 'bold' },
      5: { halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.column.index === 5 && data.section === 'body') {
        const val = String(data.cell.raw || '');
        if (val.includes('NORMAL') || val.includes('GOOD')) {
          data.cell.styles.textColor = [4, 120, 87];
        } else if (val.includes('LOW')) {
          data.cell.styles.textColor = [217, 119, 6];
        } else {
          data.cell.styles.textColor = [225, 29, 72];
        }
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 2;

  // Inventory Note
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6);
  doc.setTextColor(...textMuted);
  doc.text(
    `* ${report.inventorySummary.customerNote || 'Selected consumables are monitored regularly to ensure uninterrupted cleaning operations.'}`,
    margin + 2,
    currentY + 2.5
  );

  currentY += 6.5;

  // SECTION 4: WEEKLY MACHINE INSPECTION & AUDIT
  currentY = drawSectionHeader(currentY, '4', 'Weekly Machinery & Equipment Audit', `Total: ${report.machineInspection.totalMachines} Units Operational`);

  const machineRows = report.machineInspection.machines?.map((m, idx) => [
    `${idx + 1}. ${m.machineName}`,
    m.inspectionDate,
    m.visualInspection.toUpperCase(),
    m.workingTest.toUpperCase(),
    m.condition.toUpperCase(),
    m.operationalStatus.toUpperCase(),
    m.maintenanceRequired.toUpperCase(),
    m.remarks || 'Safe for Operation'
  ]) || [];

  autoTable(doc, {
    startY: currentY,
    head: [['MACHINE NAME', 'AUDIT DATE', 'VISUAL', 'TEST', 'CONDITION', 'STATUS', 'MAINTENANCE', 'REMARKS']],
    body: machineRows.slice(0, 8), // Show primary machine units on page 1 cleanly
    theme: 'grid',
    headStyles: {
      fillColor: brandBlue,
      textColor: [255, 255, 255],
      fontSize: 6.5,
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: 1.8
    },
    styles: {
      fontSize: 6.2,
      cellPadding: 1.5,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 42 },
      1: { halign: 'center', cellWidth: 18 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
      6: { halign: 'center', cellWidth: 20 },
      7: { cellWidth: 'auto' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.section === 'body' && (data.column.index === 4 || data.column.index === 5)) {
        const val = String(data.cell.raw || '');
        if (val.includes('GOOD') || val.includes('OPERATIONAL') || val.includes('PASS')) {
          data.cell.styles.textColor = [4, 120, 87];
        } else {
          data.cell.styles.textColor = [217, 119, 6];
        }
      }
    }
  });

  drawFooter(1, 3);

  // ==========================================
  // PAGE 2: DAILY PROGRESS, AD-HOC TASKS, PERIODIC TASKS, ISSUES REPORTED
  // ==========================================
  doc.addPage();
  drawSubPageHeader(2, 'Operations Progress & Activities');
  currentY = 22;

  // SECTION 5: DAILY WORK PROGRESS
  currentY = drawSectionHeader(currentY, '5', 'Daily Work Progress & Operations Log');

  const progRows = report.dailyWorkProgress?.map((p) => [
    `${p.date} (${p.dayName})`,
    p.area,
    p.majorWorkCompleted,
    p.status.toUpperCase(),
    p.remarks || 'Completed satisfactorily'
  ]) || [];

  autoTable(doc, {
    startY: currentY,
    head: [['DATE / DAY', 'FACILITY AREA', 'MAJOR WORK COMPLETED', 'STATUS', 'REMARKS']],
    body: progRows.length > 0 ? progRows : [['Daily Operation', 'All Production & Office Areas', 'Routine daily cleaning & sanitization', 'COMPLETED', 'Satisfactory']],
    theme: 'striped',
    headStyles: {
      fillColor: primaryNavy,
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.5,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 32 },
      1: { fontStyle: 'bold', cellWidth: 35 },
      2: { cellWidth: 65 },
      3: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
      4: { cellWidth: 'auto' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.column.index === 3 && data.section === 'body') {
        data.cell.styles.textColor = [4, 120, 87];
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 6;

  // SECTION 6: AD-HOC TASKS & SPECIAL REQUESTS
  currentY = drawSectionHeader(currentY, '6', 'AD-HOC Tasks & Client Requests', `Total: ${report.adHocTasks?.length || 0} Tasks`);

  const adHocRows = (report.adHocTasks || []).map((adhoc) => [
    adhoc.taskId || 'ADH-REQ',
    adhoc.requestDate,
    adhoc.requester,
    adhoc.area,
    adhoc.description,
    adhoc.completionDate || 'Ongoing',
    adhoc.status.toUpperCase()
  ]);

  if (adHocRows.length === 0) {
    adHocRows.push(['-', '-', 'Client Management', 'General Site', 'No special AD-HOC requests recorded during this reporting period.', '-', 'N/A']);
  }

  autoTable(doc, {
    startY: currentY,
    head: [['TASK ID', 'REQ DATE', 'REQUESTER', 'AREA / LOCATION', 'TASK DESCRIPTION', 'COMPLETED', 'STATUS']],
    body: adHocRows,
    theme: 'grid',
    headStyles: {
      fillColor: [71, 85, 105],
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.4,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 18, halign: 'center' },
      1: { cellWidth: 18, halign: 'center' },
      2: { cellWidth: 26 },
      3: { cellWidth: 26 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 20, halign: 'center' },
      6: { cellWidth: 22, halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.column.index === 6 && data.section === 'body') {
        const val = String(data.cell.raw || '');
        if (val.includes('COMPLETED')) data.cell.styles.textColor = [4, 120, 87];
        else if (val.includes('PROGRESS')) data.cell.styles.textColor = [217, 119, 6];
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 6;

  // SECTION 7: PERIODIC & DEEP CLEANING TASKS
  currentY = drawSectionHeader(
    currentY,
    '7',
    'Periodic & Deep Cleaning Activities',
    `Rate: ${report.periodicTasks.completionRate}% Met`
  );

  const periodicRows = (report.periodicTasks.tasks || []).map((pt) => [
    pt.taskName,
    pt.area,
    pt.frequency.toUpperCase(),
    pt.plannedDate,
    pt.completedDate || 'Scheduled',
    pt.status.toUpperCase(),
    pt.remarks || 'Executed per SOP'
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['PERIODIC TASK NAME', 'AREA / LOCATION', 'FREQUENCY', 'PLANNED', 'COMPLETED', 'STATUS', 'REMARKS']],
    body: periodicRows.length > 0 ? periodicRows : [['Toilet Deep Scrubbing & Chemical Descaling', 'All Restrooms', 'WEEKLY', 'Planned', 'Completed', 'COMPLETED', 'Completed']],
    theme: 'grid',
    headStyles: {
      fillColor: brandBlue,
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.4,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 50 },
      1: { cellWidth: 32 },
      2: { halign: 'center', cellWidth: 20 },
      3: { halign: 'center', cellWidth: 18 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
      6: { cellWidth: 'auto' }
    },
    margin: { left: margin, right: margin }
  });

  currentY = (doc as any).lastAutoTable.finalY + 6;

  // SECTION 8: ISSUES REPORTED TO FACILITIES TEAM
  currentY = drawSectionHeader(
    currentY,
    '8',
    'Facility Issues Identified & Reported to Client',
    `${report.issuesReport.issues?.length || 0} Reported`
  );

  const issueRows = (report.issuesReport.issues || []).map((iss) => [
    iss.reportId || 'CIR',
    iss.date,
    iss.area,
    iss.issueTitle,
    iss.priority.toUpperCase(),
    iss.status.toUpperCase(),
    iss.followUp || 'Pending Client / Facilities Action'
  ]);

  if (issueRows.length === 0) {
    issueRows.push(['-', '-', 'Site Premises', 'No major facility defect or maintenance issue identified during the week.', 'LOW', 'CLEAR', 'Routine monitoring']);
  }

  autoTable(doc, {
    startY: currentY,
    head: [['REPORT REF', 'DATE', 'AREA / LOCATION', 'DEFECT / ISSUE SUMMARY', 'PRIORITY', 'REPORT STATUS', 'FOLLOW-UP ACTION']],
    body: issueRows,
    theme: 'grid',
    headStyles: {
      fillColor: [180, 83, 9], // Dark amber/orange
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.4,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 22, halign: 'center' },
      1: { cellWidth: 18, halign: 'center' },
      2: { cellWidth: 28 },
      3: { cellWidth: 'auto' },
      4: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 35 }
    },
    margin: { left: margin, right: margin }
  });

  currentY = (doc as any).lastAutoTable.finalY + 2;

  // Disclaimer Note
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6);
  doc.setTextColor(...textMuted);
  doc.text(
    `* Note: ${report.issuesReport.disclaimer || 'Identified and reported by Nettoyage Station to Facilities Team for necessary action.'}`,
    margin + 2,
    currentY + 2.5
  );

  drawFooter(2, 3);

  // ==========================================
  // PAGE 3: NEXT WEEK PLAN, PERFORMANCE SUMMARY, SIGNATURES
  // ==========================================
  doc.addPage();
  drawSubPageHeader(3, 'Action Plan & Verification');
  currentY = 22;

  // SECTION 9: NEXT WEEK OPERATIONAL PLAN
  currentY = drawSectionHeader(currentY, '9', 'Next Week Operational Focus & Cleaning Plan');

  const nextRows = (report.nextWeekPlan || []).map((nw) => [
    nw.plannedDate,
    nw.area,
    nw.taskName,
    nw.purpose,
    nw.responsibleTeam,
    nw.priority.toUpperCase()
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['PLANNED DATE', 'AREA / LOCATION', 'CLEANING / MAINTENANCE TASK', 'OBJECTIVE / PURPOSE', 'TEAM IN-CHARGE', 'PRIORITY']],
    body: nextRows.length > 0 ? nextRows : [['Next Week', 'Production & Canteen', 'Scheduled Deep Scrubbing & High Dusting', 'Periodic Maintenance', 'Nettoyage Dedicated Team', 'ROUTINE']],
    theme: 'grid',
    headStyles: {
      fillColor: primaryNavy,
      textColor: [255, 255, 255],
      fontSize: 6.8,
      fontStyle: 'bold',
      cellPadding: 2
    },
    styles: {
      fontSize: 6.5,
      cellPadding: 1.8,
      lineColor: borderGray,
      lineWidth: 0.2,
      textColor: textDark,
      valign: 'middle'
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 24, halign: 'center' },
      1: { cellWidth: 32 },
      2: { fontStyle: 'bold', cellWidth: 45 },
      3: { cellWidth: 'auto' },
      4: { cellWidth: 30 },
      5: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      if (data.column.index === 5 && data.section === 'body') {
        const val = String(data.cell.raw || '');
        if (val.includes('HIGH')) data.cell.styles.textColor = [225, 29, 72];
        else data.cell.styles.textColor = [4, 120, 87];
      }
    }
  });

  currentY = (doc as any).lastAutoTable.finalY + 6;

  // SECTION 10: SERVICE PERFORMANCE SUMMARY & HIGHLIGHTS
  currentY = drawSectionHeader(currentY, '10', 'Service Performance Summary & Management Notes');

  // Key Achievements Box
  doc.setFillColor(...lightBg);
  doc.rect(margin, currentY, contentWidth, 36, 'F');
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.rect(margin, currentY, contentWidth, 36, 'S');

  // Left Column: Key Achievements
  const halfW = (contentWidth - 6) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...primaryNavy);
  doc.text('KEY ACHIEVEMENTS & ACTIVITIES COMPLETED:', margin + 3, currentY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...textDark);

  const achievements = report.performanceSummary.keyAchievements?.length
    ? report.performanceSummary.keyAchievements
    : [
        '100% routine daily cleaning schedule executed across all production and office blocks.',
        'Weekly toilet deep cleaning and sanitization completed with photo proof verification.',
        'All equipment and single disk scrubbers audited and certified safe for operational deployment.',
        'Consumables stock replenished without operational interruption.'
      ];

  achievements.slice(0, 4).forEach((ach, i) => {
    doc.text(`• ${ach}`, margin + 3, currentY + 9 + i * 4.5);
  });

  // Right Column: Service Continuity & Compliance Declaration
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...primaryNavy);
  doc.text('OPERATIONAL COMPLIANCE & CONTINUITY DECLARATION:', margin + halfW + 6, currentY + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...textDark);

  const statement =
    report.performanceSummary.serviceContinuityStatement ||
    'Cleaning services were carried out according to the planned schedule. Major cleaning activities and periodic tasks were completed as planned. Identified facility-related issues were reported to the Facilities Team for further action.';

  const splitStatement = doc.splitTextToSize(statement, halfW - 4);
  doc.text(splitStatement, margin + halfW + 6, currentY + 9);

  currentY += 41;

  // SECTION 11 & 12: CUSTOMER REMARKS & SUPERVISOR VERIFICATION (SIDE BY SIDE DUAL SIGNATURE)
  doc.setFillColor(...primaryNavy);
  doc.roundedRect(margin, currentY, contentWidth, 6.5, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('11 & 12. VERIFICATION & CLIENT ACKNOWLEDGEMENT', margin + 3.5, currentY + 4.5);

  currentY += 8.5;

  const boxWidth = (contentWidth - 6) / 2;
  const boxHeight = 44;

  // Left Box: 12. Prepared & Verified By (Nettoyage Station Supervisor)
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, currentY, boxWidth, boxHeight, 'F');
  doc.setDrawColor(...borderGray);
  doc.rect(margin, currentY, boxWidth, boxHeight, 'S');

  doc.setFillColor(...lightBg);
  doc.rect(margin, currentY, boxWidth, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...primaryNavy);
  doc.text('SUPERVISOR VERIFICATION (NETTOYAGE STATION)', margin + 3, currentY + 4.2);

  // Supervisor Signature Image (if provided or config signature)
  const sigImg = report.supervisorSignature || config?.signature?.image;
  if (sigImg) {
    try {
      doc.addImage(sigImg, 'PNG', margin + 6, currentY + 9, 36, 12);
    } catch (e) {
      console.warn('Could not add supervisor signature image', e);
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...darkNavy);
  const supName = (report.supervisorVerification?.name || report.preparedBy || BRAND.supervisorName).toUpperCase();
  doc.text(supName, margin + 4, currentY + 26);

  // Underline name
  const nameWidth = doc.getTextWidth(supName);
  doc.setLineWidth(0.3);
  doc.setDrawColor(...darkNavy);
  doc.line(margin + 4, currentY + 27, margin + 4 + nameWidth, currentY + 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...textMuted);
  doc.text(report.supervisorVerification?.designation || 'Site Supervisor, Nettoyage Station', margin + 4, currentY + 31.5);
  doc.text(`Date: ${report.supervisorVerification?.date || report.endDate}`, margin + 4, currentY + 36);
  doc.text(`Contact: +60 11-3701 4543 | MKS Site Operations`, margin + 4, currentY + 40.5);

  // Right Box: 11. Customer Remarks & PIC Verification
  const rightX = margin + boxWidth + 6;
  doc.setFillColor(255, 255, 255);
  doc.rect(rightX, currentY, boxWidth, boxHeight, 'F');
  doc.setDrawColor(...borderGray);
  doc.rect(rightX, currentY, boxWidth, boxHeight, 'S');

  doc.setFillColor(...lightBg);
  doc.rect(rightX, currentY, boxWidth, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...primaryNavy);
  doc.text('CUSTOMER / PIC ACKNOWLEDGEMENT (MKS INSTRUMENT)', rightX + 3, currentY + 4.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...textDark);

  if (report.customerRemarks?.comments) {
    doc.setFont('helvetica', 'italic');
    doc.text(`Comments: "${report.customerRemarks.comments}"`, rightX + 4, currentY + 11);
    doc.setFont('helvetica', 'normal');
  } else {
    doc.text('Customer Comments / Feedback:', rightX + 4, currentY + 11);
    doc.setDrawColor(226, 232, 240);
    doc.line(rightX + 4, currentY + 16, rightX + boxWidth - 4, currentY + 16);
    doc.line(rightX + 4, currentY + 21, rightX + boxWidth - 4, currentY + 21);
  }

  doc.text(`Verified By PIC: ${report.customerRemarks?.picName || '________________________________'}`, rightX + 4, currentY + 27);
  doc.text(`Department: ${report.customerRemarks?.picDepartment || 'Facilities / Management'}`, rightX + 4, currentY + 32);
  doc.text(`Signature: __________________________`, rightX + 4, currentY + 37);
  doc.text(`Date: ${report.customerRemarks?.date || '____________________'}`, rightX + 4, currentY + 41.5);

  drawFooter(3, 3);

  return doc;
};
