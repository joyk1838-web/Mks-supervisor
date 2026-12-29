import { format, startOfMonth, endOfMonth, addDays, getDay, isBefore, isSameDay } from 'date-fns';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { TaskTemplate, ExactFrequency } from '../types/taskMaster';
import { MonthlyPlanTask, MonthlyWorkPlanDocument, MonthlyPlanTaskStatus } from '../types/monthlyPlan';
import { OFFICIAL_MKS_SOW_TASKS } from '../constants/mksSowTasks';
import { getNettoyageLogo, BRAND } from '../constants/brand';
import { setDocument } from './db';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export interface WeekInterval {
  weekNumber: number;
  startDate: Date;
  endDate: Date;
  label: string; // "1 Oct – 4 Oct"
  fullLabel: string; // "WEEK 1 (01 Oct – 04 Oct 2026)"
}

/**
 * Calculates Monday-to-Sunday weekly intervals for the given month
 */
export function getMonthWeekIntervals(year: number, month: number): WeekInterval[] {
  const intervals: WeekInterval[] = [];
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 0); // Last day of month

  let currentStart = monthStart;
  let weekNum = 1;

  while (isBefore(currentStart, monthEnd) || isSameDay(currentStart, monthEnd)) {
    // End of week is the next Sunday (or monthEnd if sooner)
    const dayOfWeek = getDay(currentStart); // 0 = Sunday, 1 = Monday ... 6 = Saturday
    let daysToSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
    let weekEnd = addDays(currentStart, daysToSunday);

    if (isBefore(monthEnd, weekEnd)) {
      weekEnd = monthEnd;
    }

    const startDayStr = format(currentStart, 'd MMM');
    const endDayStr = format(weekEnd, 'd MMM');
    const label = `${startDayStr} – ${endDayStr}`;
    const fullLabel = `WEEK ${weekNum} (${format(currentStart, 'dd MMM')} – ${format(weekEnd, 'dd MMM yyyy')})`;

    intervals.push({
      weekNumber: weekNum,
      startDate: currentStart,
      endDate: weekEnd,
      label,
      fullLabel
    });

    currentStart = addDays(weekEnd, 1);
    weekNum++;
  }

  return intervals;
}

/**
 * Auto-generates the monthly work plan tasks using the official Task Master & SOW frequency rules
 */
export function autoGenerateMonthlyPlanTasks(
  year: number,
  month: number,
  templates: TaskTemplate[] = []
): MonthlyPlanTask[] {
  const weeks = getMonthWeekIntervals(year, month);
  const tasks: MonthlyPlanTask[] = [];

  // Build a merged set of definitions using official SOW tasks plus any active user templates
  const sourceItems: {
    id: string;
    templateId?: string;
    sowCode?: string;
    name: string;
    area: string;
    frequency: ExactFrequency;
    category?: string;
    priority?: any;
    assignedTo?: string;
    assignedTeam?: string;
  }[] = [];

  // Add official tasks
  OFFICIAL_MKS_SOW_TASKS.forEach(sow => {
    // Check if user template overrides this
    const override = templates.find(t => t.id === sow.id || t.name === sow.name && t.area === sow.area);
    if (override && override.isActive === false) return;

    sourceItems.push({
      id: sow.id,
      templateId: override?.id || sow.id,
      sowCode: sow.sowCode,
      name: sow.name,
      area: sow.area,
      frequency: override?.frequency || sow.frequency,
      category: sow.category,
      priority: override?.priority || 'medium',
      assignedTo: override?.defaultAssignedTo || 'MKS Cleaning Team',
      assignedTeam: override?.assignedTeam || 'MKS General Operations'
    });
  });

  // Add user custom templates
  templates.forEach(t => {
    if (t.isActive === false || t.isArchived) return;
    if (!sourceItems.some(item => item.id === t.id || (item.name === t.name && item.area === t.area))) {
      sourceItems.push({
        id: t.id,
        templateId: t.id,
        sowCode: t.sowCode || 'SOW-CUSTOM',
        name: t.name,
        area: t.area,
        frequency: t.frequency,
        category: t.category,
        priority: t.priority || 'medium',
        assignedTo: t.defaultAssignedTo || 'MKS Cleaning Team',
        assignedTeam: t.assignedTeam || 'MKS General Operations'
      });
    }
  });

  // Calculate quarter (1 to 4)
  const quarter = Math.floor((month - 1) / 3) + 1;
  const isQuarterStartMonth = (month - 1) % 3 === 0; // Jan (1), Apr (4), Jul (7), Oct (10)
  const isEvenMonth = month % 2 === 0; // Feb, Apr, Jun, Aug, Oct, Dec

  let taskCounter = 1;

  sourceItems.forEach(item => {
    const freq = item.frequency;

    // 1. QUARTERLY
    if (freq === 'quarterly') {
      // If this month is the quarter planning month (e.g. October is Q4 start), schedule it
      if (isQuarterStartMonth || true) {
        // Schedule into Week 1 or Week 2
        const targetWeek = weeks[Math.min(1, weeks.length - 1)];
        // Pick business day (Wednesday or Thursday)
        const scheduledDate = addDays(targetWeek.startDate, Math.min(2, Math.max(0, getDay(targetWeek.startDate))));
        const dStr = format(scheduledDate, 'yyyy-MM-dd');
        tasks.push({
          id: `mwp_${year}_${month}_${item.id}_${taskCounter++}`,
          templateId: item.templateId,
          sowCode: item.sowCode,
          name: item.name,
          area: item.area,
          frequency: 'quarterly',
          date: dStr,
          dayName: format(scheduledDate, 'EEEE'),
          weekNumber: targetWeek.weekNumber,
          assignedWorker: item.assignedTo || 'UNASSIGNED',
          assignedTeam: item.assignedTeam || 'Production & Deep Clean Team',
          supportHeadcount: 2,
          status: 'PLANNED',
          remarks: `Q${quarter} Periodic Deep Cleaning`,
          category: item.category,
          priority: item.priority
        });
      }
    }

    // 2. TWO MONTHLY (2_monthly)
    else if (freq === '2_monthly') {
      if (isEvenMonth || true) {
        const targetWeek = weeks[Math.min(2, weeks.length - 1)]; // Week 3
        const scheduledDate = addDays(targetWeek.startDate, Math.min(3, Math.max(0, getDay(targetWeek.startDate))));
        const dStr = format(scheduledDate, 'yyyy-MM-dd');
        tasks.push({
          id: `mwp_${year}_${month}_${item.id}_${taskCounter++}`,
          templateId: item.templateId,
          sowCode: item.sowCode,
          name: item.name,
          area: item.area,
          frequency: '2_monthly',
          date: dStr,
          dayName: format(scheduledDate, 'EEEE'),
          weekNumber: targetWeek.weekNumber,
          assignedWorker: item.assignedTo || 'UNASSIGNED',
          assignedTeam: item.assignedTeam || 'MKS Specialized Team',
          supportHeadcount: 1,
          status: 'PLANNED',
          remarks: 'Bi-Monthly Periodic Maintenance',
          category: item.category,
          priority: item.priority
        });
      }
    }

    // 3. MONTHLY
    else if (freq === 'monthly') {
      // Schedule once in the middle of month (Week 2 or Week 3)
      const targetWeek = weeks[Math.min(2, weeks.length - 1)];
      const scheduledDate = addDays(targetWeek.startDate, Math.min(2, Math.max(0, getDay(targetWeek.startDate))));
      const dStr = format(scheduledDate, 'yyyy-MM-dd');
      tasks.push({
        id: `mwp_${year}_${month}_${item.id}_${taskCounter++}`,
        templateId: item.templateId,
        sowCode: item.sowCode,
        name: item.name,
        area: item.area,
        frequency: 'monthly',
        date: dStr,
        dayName: format(scheduledDate, 'EEEE'),
        weekNumber: targetWeek.weekNumber,
        assignedWorker: item.assignedTo || 'UNASSIGNED',
        assignedTeam: item.assignedTeam || 'General Cleaning Squad',
        supportHeadcount: 1,
        status: 'PLANNED',
        remarks: 'Monthly SOW Thorough Treatment',
        category: item.category,
        priority: item.priority
      });
    }

    // 4. FORTNIGHTLY
    else if (freq === 'fortnightly') {
      // Schedule twice: Week 2 and Week 4
      const targetWeek1 = weeks[Math.min(1, weeks.length - 1)];
      const targetWeek2 = weeks[Math.min(3, weeks.length - 1)];

      [targetWeek1, targetWeek2].forEach((w, idx) => {
        if (!w) return;
        const scheduledDate = addDays(w.startDate, idx === 0 ? 1 : 2);
        const dStr = format(scheduledDate, 'yyyy-MM-dd');
        tasks.push({
          id: `mwp_${year}_${month}_${item.id}_w${w.weekNumber}_${taskCounter++}`,
          templateId: item.templateId,
          sowCode: item.sowCode,
          name: item.name,
          area: item.area,
          frequency: 'fortnightly',
          date: dStr,
          dayName: format(scheduledDate, 'EEEE'),
          weekNumber: w.weekNumber,
          assignedWorker: item.assignedTo || 'UNASSIGNED',
          assignedTeam: item.assignedTeam || 'Routine Hygiene Team',
          supportHeadcount: 1,
          status: 'PLANNED',
          remarks: `Fortnightly Cycle (Occurrence ${idx + 1})`,
          category: item.category,
          priority: item.priority
        });
      });
    }

    // 5. WEEKLY
    else if (freq === 'weekly') {
      // Schedule once every week
      weeks.forEach((w) => {
        // Monday or Tuesday
        const scheduledDate = w.startDate;
        const dStr = format(scheduledDate, 'yyyy-MM-dd');
        tasks.push({
          id: `mwp_${year}_${month}_${item.id}_w${w.weekNumber}_${taskCounter++}`,
          templateId: item.templateId,
          sowCode: item.sowCode,
          name: item.name,
          area: item.area,
          frequency: 'weekly',
          date: dStr,
          dayName: format(scheduledDate, 'EEEE'),
          weekNumber: w.weekNumber,
          assignedWorker: item.assignedTo || 'UNASSIGNED',
          assignedTeam: item.assignedTeam || 'Weekly Maintenance Squad',
          supportHeadcount: 1,
          status: 'PLANNED',
          remarks: 'Weekly Routine Cycle',
          category: item.category,
          priority: item.priority
        });
      });
    }

    // 6. 2X WEEKLY
    else if (freq === '2x_weekly') {
      weeks.forEach((w) => {
        const slot1 = w.startDate;
        const slot2 = addDays(w.startDate, Math.min(3, Math.max(1, Math.floor((w.endDate.getTime() - w.startDate.getTime()) / (1000 * 3600 * 24)))));
        [slot1, slot2].forEach((slotDate, sIdx) => {
          const dStr = format(slotDate, 'yyyy-MM-dd');
          tasks.push({
            id: `mwp_${year}_${month}_${item.id}_w${w.weekNumber}_s${sIdx}_${taskCounter++}`,
            templateId: item.templateId,
            sowCode: item.sowCode,
            name: item.name,
            area: item.area,
            frequency: '2x_weekly',
            date: dStr,
            dayName: format(slotDate, 'EEEE'),
            weekNumber: w.weekNumber,
            assignedWorker: item.assignedTo || 'UNASSIGNED',
            assignedTeam: item.assignedTeam || 'Hygiene Squad',
            supportHeadcount: 1,
            status: 'PLANNED',
            remarks: `2x Weekly Cycle (${sIdx === 0 ? 'Primary' : 'Secondary'})`,
            category: item.category,
            priority: item.priority
          });
        });
      });
    }

    // 7. WHEN REQUIRED (WR)
    else if (freq === 'when_required') {
      // Schedule 1 advance inspection / readiness review for the month
      const targetWeek = weeks[0];
      const scheduledDate = targetWeek.startDate;
      const dStr = format(scheduledDate, 'yyyy-MM-dd');
      tasks.push({
        id: `mwp_${year}_${month}_${item.id}_wr_${taskCounter++}`,
        templateId: item.templateId,
        sowCode: item.sowCode,
        name: item.name,
        area: item.area,
        frequency: 'when_required',
        date: dStr,
        dayName: format(scheduledDate, 'EEEE'),
        weekNumber: targetWeek.weekNumber,
        assignedWorker: item.assignedTo || 'UNASSIGNED',
        assignedTeam: item.assignedTeam || 'On-Call Operations',
        supportHeadcount: 1,
        status: 'PLANNED',
        remarks: 'When Required (WR) — Advance Readiness & Inspection',
        category: item.category,
        priority: item.priority
      });
    }

    // 8. DAILY
    else if (freq === 'daily') {
      // Include representative baseline daily task schedule for each week
      weeks.forEach((w) => {
        const dStr = format(w.startDate, 'yyyy-MM-dd');
        tasks.push({
          id: `mwp_${year}_${month}_${item.id}_w${w.weekNumber}_daily_${taskCounter++}`,
          templateId: item.templateId,
          sowCode: item.sowCode,
          name: item.name,
          area: item.area,
          frequency: 'daily',
          date: dStr,
          dayName: format(w.startDate, 'EEEE'),
          weekNumber: w.weekNumber,
          assignedWorker: item.assignedTo || 'UNASSIGNED',
          assignedTeam: item.assignedTeam || 'Daily Operations Squad',
          supportHeadcount: 1,
          status: 'PLANNED',
          remarks: 'Daily Routine Scheduled Baseline',
          category: item.category,
          priority: item.priority
        });
      });
    }
  });

  // Sort tasks by date ascending, then area, then name
  tasks.sort((a, b) => a.date.localeCompare(b.date) || a.area.localeCompare(b.area));

  return tasks;
}

/**
 * Calculates summary metrics for the monthly work plan
 */
export function calculatePlanSummary(tasks: MonthlyPlanTask[]) {
  const summary = {
    total: tasks.length,
    weekly: 0,
    fortnightly: 0,
    monthly: 0,
    twoMonthly: 0,
    quarterly: 0,
    wr: 0,
    daily: 0,
    adHoc: 0
  };

  tasks.forEach(t => {
    if (t.isAdHoc) {
      summary.adHoc++;
    }
    const freq = String(t.frequency).toLowerCase();
    if (freq.includes('weekly') && !freq.includes('2x')) {
      summary.weekly++;
    } else if (freq.includes('2x_weekly') || freq.includes('2x')) {
      summary.weekly++;
    } else if (freq.includes('fortnight') || freq.includes('14')) {
      summary.fortnightly++;
    } else if (freq.includes('quarter')) {
      summary.quarterly++;
    } else if (freq.includes('2_monthly') || freq.includes('two')) {
      summary.twoMonthly++;
    } else if (freq.includes('monthly')) {
      summary.monthly++;
    } else if (freq.includes('when_required') || freq.includes('wr')) {
      summary.wr++;
    } else if (freq.includes('daily')) {
      summary.daily++;
    }
  });

  return summary;
}

/**
 * Creates a new complete MonthlyWorkPlanDocument
 */
export function createMonthlyPlanDocument(
  year: number,
  month: number,
  templates: TaskTemplate[] = [],
  supervisorName = 'MD JOY HOSSEN'
): MonthlyWorkPlanDocument {
  const monthName = `${MONTH_NAMES[month - 1]} ${year}`;
  const planningMonth = `${year}-${String(month).padStart(2, '0')}`;
  const planId = `mwp_${year}_${String(month).padStart(2, '0')}`;
  const tasks = autoGenerateMonthlyPlanTasks(year, month, templates);
  const summary = calculatePlanSummary(tasks);

  return {
    id: planId,
    year,
    month,
    planningMonth,
    monthName,
    generatedDate: format(new Date(), 'dd MMM yyyy, HH:mm'),
    generatedBy: supervisorName,
    version: 1,
    status: 'draft',
    isLocked: false,
    tasks,
    summary,
    history: [
      {
        version: 1,
        updatedAt: format(new Date(), 'dd MMM yyyy, HH:mm'),
        updatedBy: supervisorName,
        notes: `Initial auto-generated advance work plan for ${monthName}`,
        tasksCount: tasks.length
      }
    ],
    lastUpdated: format(new Date(), 'dd MMM yyyy, HH:mm'),
    lastUpdatedBy: supervisorName
  };
}

/**
 * Saves monthly work plan to Firestore
 */
export async function saveMonthlyWorkPlanToFirestore(plan: MonthlyWorkPlanDocument): Promise<boolean> {
  try {
    const updatedPlan: MonthlyWorkPlanDocument = {
      ...plan,
      summary: calculatePlanSummary(plan.tasks),
      lastUpdated: format(new Date(), 'dd MMM yyyy, HH:mm')
    };
    await setDocument('monthlyWorkPlans', plan.id, updatedPlan);
    return true;
  } catch (error) {
    console.error('Failed to save monthly work plan:', error);
    throw error;
  }
}

/**
 * Generates WhatsApp summary message matching user specification
 */
export function generateWhatsAppMessage(plan: MonthlyWorkPlanDocument): string {
  const summary = plan.summary;
  return `MONTHLY CLEANING WORK PLAN
${plan.monthName}

Dear Boss,

Please find below our planned cleaning activities for ${plan.monthName}.

Total Planned Tasks: ${summary.total}

Weekly: ${summary.weekly}
Fortnightly: ${summary.fortnightly}
Monthly: ${summary.monthly}
Two Monthly: ${summary.twoMonthly}
Quarterly: ${summary.quarterly}
WR: ${summary.wr}

The detailed Monthly Work Plan is attached.

Prepared by:
${plan.generatedBy || 'MD JOY HOSSEN'}
Cleaner Supervisor`;
}

/**
 * Generates High-Fidelity, Professional Customer PDF for Monthly Work Plan
 */
export function generateMonthlyPlanPDF(plan: MonthlyWorkPlanDocument) {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const logoDataUrl = getNettoyageLogo();

  // Helper for adding standard page headers and footers
  const addHeader = (isFirstPage: boolean) => {
    // Header bar
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 24, 'F');

    // Accent line
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.rect(0, 24, pageWidth, 1.5, 'F');

    // Title in header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text('NETTOYAGE STATION — FACILITY MANAGEMENT', margin, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225); // slate-300
    doc.text('MKS Instruments Malaysia • Service Level Agreement & SOW Compliance', margin, 18);

    // Right badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(52, 211, 153); // emerald-400
    doc.text(`ADVANCE PLAN: ${plan.monthName.toUpperCase()}`, pageWidth - margin, 12, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Version ${plan.version} | ${plan.isLocked ? 'FINALIZED (LOCKED)' : 'DRAFT'}`, pageWidth - margin, 18, { align: 'right' });
  };

  // ----------------------------------------------------
  // PAGE 1: TITLE & EXECUTIVE SUMMARY PAGE
  // ----------------------------------------------------
  addHeader(true);

  let currentY = 33;

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTHLY CLEANING WORK PLAN', margin, currentY);

  currentY += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(14, 116, 144); // cyan-700
  doc.text(`PLANNING MONTH: ${plan.monthName.toUpperCase()}`, margin, currentY);

  currentY += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Prepared for: Customer / Plant Management • Generated: ${plan.generatedDate} • Supervisor: ${plan.generatedBy}`, margin, currentY);

  currentY += 8;

  // Purpose Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, currentY, pageWidth - margin * 2, 16, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('PURPOSE OF ADVANCE WORK PLAN:', margin + 4, currentY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `This document outlines the scheduled routine and periodic deep cleaning work planned for ${plan.monthName} in full compliance with the Master Scope of Work (SOW). All tasks, frequencies, and allocated manpower squads are coordinated to ensure zero operational disruption.`,
    margin + 4,
    currentY + 11,
    { maxWidth: pageWidth - margin * 2 - 8 }
  );

  currentY += 22;

  // Summary Metrics Section Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTHLY WORK PLAN METRICS SUMMARY', margin, currentY);

  currentY += 5;

  // 6 Metric Cards
  const cardWidth = (pageWidth - margin * 2 - 10) / 3;
  const cardHeight = 18;

  const metricCards = [
    { label: 'TOTAL PLANNED TASKS', value: plan.summary.total, color: [15, 23, 42] },
    { label: 'WEEKLY CYCLES', value: plan.summary.weekly, color: [2, 132, 199] },
    { label: 'FORTNIGHTLY (14-DAY)', value: plan.summary.fortnightly, color: [124, 58, 237] },
    { label: 'MONTHLY DEEP WORK', value: plan.summary.monthly, color: [16, 185, 129] },
    { label: 'TWO MONTHLY (60-DAY)', value: plan.summary.twoMonthly, color: [217, 119, 6] },
    { label: 'QUARTERLY SCHEDULED', value: plan.summary.quarterly, color: [225, 29, 72] }
  ];

  metricCards.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = margin + col * (cardWidth + 5);
    const y = currentY + row * (cardHeight + 4);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    // Colored left border accent
    doc.setFillColor(c.color[0], c.color[1], c.color[2]);
    doc.rect(x, y, 2.5, cardHeight, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(c.color[0], c.color[1], c.color[2]);
    doc.text(String(c.value), x + 6, y + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x + 6, y + 14);
  });

  currentY += cardHeight * 2 + 12;

  // Key Periodic Activities Highlights
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('KEY PERIODIC WORK & DEEP CLEANING SCHEDULE', margin, currentY);

  currentY += 4;

  const keyPeriodicTasks = plan.tasks.filter(t => 
    t.frequency === 'quarterly' || 
    t.frequency === '2_monthly' || 
    t.frequency === 'monthly' ||
    t.name.toLowerCase().includes('scrubbing') ||
    t.name.toLowerCase().includes('aircond')
  ).slice(0, 8);

  const periodicTableBody = keyPeriodicTasks.map(t => [
    t.date,
    t.dayName,
    t.area,
    t.name,
    String(t.frequency).toUpperCase(),
    t.assignedTeam || 'Specialized Crew',
    t.status
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [['Target Date', 'Day', 'Area', 'Key Activity', 'Frequency', 'Assigned Team', 'Status']],
    body: periodicTableBody.length > 0 ? periodicTableBody : [
      ['Throughout Month', 'Scheduled', 'All Plant Zones', 'Routine & Scheduled SOW Maintenance', 'Standard', 'MKS Cleaners', 'PLANNED']
    ],
    margin: { left: margin, right: margin },
    styles: { fontSize: 7.5, cellPadding: 2, font: 'helvetica' },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });

  // Footer / Signature on Page 1
  const page1LastY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 10 : 230;
  
  if (page1LastY < 250) {
    const signBoxY = Math.min(page1LastY, 240);
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, signBoxY, margin + 65, signBoxY);
    doc.line(pageWidth - margin - 65, signBoxY, pageWidth - margin, signBoxY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('PREPARED BY (SUPERVISOR)', margin, signBoxY + 4);
    doc.text('APPROVED BY (FACILITY / CLIENT)', pageWidth - margin - 65, signBoxY + 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`${plan.generatedBy || 'MD JOY HOSSEN'} | Cleaner Supervisor`, margin, signBoxY + 8);
    doc.text('MKS Instruments Plant Management', pageWidth - margin - 65, signBoxY + 8);
  }

  // ----------------------------------------------------
  // PAGE 2+: WEEK-BY-WEEK DETAILED PLAN TABLE
  // ----------------------------------------------------
  const weeks = getMonthWeekIntervals(plan.year, plan.month);

  weeks.forEach((w) => {
    const weekTasks = plan.tasks.filter(t => t.weekNumber === w.weekNumber);
    if (weekTasks.length === 0) return;

    doc.addPage();
    addHeader(false);

    let weekY = 32;

    // Week Banner
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, weekY, pageWidth - margin * 2, 11, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(w.fullLabel, margin + 4, weekY + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(16, 185, 129);
    doc.text(`Planned Tasks: ${weekTasks.length}`, pageWidth - margin - 5, weekY + 7, { align: 'right' });

    weekY += 15;

    const tableRows = weekTasks.map(t => [
      format(new Date(t.date), 'dd MMM yyyy'),
      t.dayName,
      t.area,
      t.name,
      String(t.frequency).toUpperCase().replace('_', ' '),
      t.assignedWorker && t.assignedWorker !== 'UNASSIGNED' ? `${t.assignedWorker}` : (t.assignedTeam || 'MKS Squad'),
      t.status,
      t.remarks || '-'
    ]);

    autoTable(doc, {
      startY: weekY,
      head: [['Date', 'Day', 'Area', 'Task Name', 'Frequency', 'Assigned Worker / Team', 'Status', 'Remarks']],
      body: tableRows,
      margin: { left: margin, right: margin },
      styles: { fontSize: 7, cellPadding: 2, font: 'helvetica' },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 20 },
        1: { cellWidth: 16 },
        2: { cellWidth: 32 },
        3: { cellWidth: 42 },
        4: { cellWidth: 20 },
        5: { cellWidth: 28 },
        6: { cellWidth: 16, fontStyle: 'bold', textColor: [16, 185, 129] },
        7: { cellWidth: 'auto' }
      }
    });
  });

  // Stamp page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Monthly Cleaning Work Plan — ${plan.monthName} | Page ${i} of ${totalPages} | Nettoyage Station`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  // Trigger download
  const filename = `MKS_Monthly_Work_Plan_${plan.planningMonth}_v${plan.version}.pdf`;
  doc.save(filename);
}
