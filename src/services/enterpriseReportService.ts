import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import {
  Staff,
  CustomerComplaint,
  OperationalRequest,
  Machine,
  VisualMachineInspectionRecord,
  TrainingRecord,
  SystemImprovement,
  AdHocTask
} from '../types';
import { getSystemToday } from '../utils/timezone';

function initEnterpriseDoc(title: string, subtitle: string, landscape = true): { doc: jsPDF; startY: number } {
  const doc = new jsPDF(landscape ? 'l' : 'p', 'mm', 'a4');
  const logo = getNettoyageLogo();
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', 14, 9, 38, 11);
    } catch {
      // text header fallback
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(11, 64, 104);
  doc.text(title, 58, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${BRAND.name} • ${subtitle} • Generated ${getSystemToday()}`, 58, 20.5);
  return { doc, startY: 26 };
}

export function exportStaffRosterPDF(staff: Staff[]) {
  const { doc, startY } = initEnterpriseDoc(
    'EMPLOYEE MASTER ROSTER & DEPLOYMENT REPORT',
    `Total Records: ${staff.length}`
  );
  autoTable(doc, {
    startY,
    head: [['EMP ID', 'FULL NAME', 'GENDER', 'POSITION', 'TYPE', 'STATUS', 'ASSIGNED AREA', 'JOIN DATE', 'CONTACT']],
    body: staff.map(s => [
      s.employeeId || s.id.slice(0, 8),
      s.name,
      s.gender || (s.isFemale ? 'Female' : 'Male'),
      s.position || 'Cleaner',
      s.employmentType || 'Full-Time',
      s.status || (s.isActive !== false ? 'ACTIVE' : 'INACTIVE'),
      s.standardArea || s.workLocation || 'General',
      s.joinDate || '-',
      s.contactNumber || '-'
    ]),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.2 }
  });
  doc.save(`MKS_Employee_Roster_${getSystemToday()}.pdf`);
}

export function exportOperationalRequestsPDF(requests: OperationalRequest[], startDate: string, endDate: string) {
  const filtered = requests.filter(r => !r.requestDate || (r.requestDate >= startDate && r.requestDate <= endDate));
  const { doc, startY } = initEnterpriseDoc(
    'OPERATIONAL REQUESTS & FOLLOW-UP REPORT',
    `Period: ${startDate} to ${endDate} (${filtered.length} Requests)`
  );
  autoTable(doc, {
    startY,
    head: [['REQ ID', 'DATE', 'TITLE / ITEM', 'LOCATION', 'TARGET DEPT', 'PRIORITY', 'STATUS', 'NEXT FOLLOW-UP']],
    body: filtered.map(r => [
      r.requestId,
      r.requestDate,
      `${r.title} (${r.itemOrWork || '-'})`,
      r.location,
      r.assignedDepartment,
      r.priority,
      r.status,
      r.nextFollowUpDate || '-'
    ]),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2.2 }
  });
  doc.save(`MKS_Operational_Requests_${startDate}_to_${endDate}.pdf`);
}

export function exportEquipmentSafetyPDF(machines: Machine[], inspections: VisualMachineInspectionRecord[]) {
  const { doc, startY } = initEnterpriseDoc(
    'MACHINERY FLEET & VISUAL SAFETY INSPECTION REPORT',
    `Fleet: ${machines.length} Machines | Audits: ${inspections.length}`
  );
  autoTable(doc, {
    startY,
    head: [['MACHINE', 'TYPE', 'SERIAL NUMBER', 'LAST CONDITION', 'LATEST INSPECTION DATE', 'INSPECTOR']],
    body: machines.map(m => {
      const latest = inspections.find(i => i.machineId === m.id || i.machineName === m.name);
      return [
        m.name,
        m.type,
        m.serialNumber || '-',
        String(m.lastCondition || 'good').toUpperCase(),
        latest?.date || '-',
        latest?.inspector || BRAND.supervisorName
      ];
    }),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 8, cellPadding: 2.4 }
  });
  doc.save(`MKS_Equipment_Safety_${getSystemToday()}.pdf`);
}

export function exportTrainingAndKaizenPDF(trainings: TrainingRecord[], improvements: SystemImprovement[]) {
  const { doc, startY } = initEnterpriseDoc(
    'CLEANER TRAINING & KAIZEN IMPROVEMENT REPORT',
    `Training Sessions: ${trainings.length} | Kaizen Initiatives: ${improvements.length}`
  );
  autoTable(doc, {
    startY,
    head: [['TRN ID', 'DATE', 'TRAINING TOPIC', 'TYPE', 'TRAINER', 'ATTENDEES', 'STATUS']],
    body: trainings.filter(t => !t.isArchived).map(t => [
      t.trainingId,
      t.trainingDate,
      t.trainingTopic,
      t.trainingType,
      t.trainer,
      String(t.workerAttendance?.length || 0),
      t.status
    ]),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 }
  });

  const nextY = ((doc as any).lastAutoTable?.finalY || startY + 30) + 8;
  autoTable(doc, {
    startY: nextY,
    head: [['IMP ID', 'DATE', 'AREA', 'PROBLEM IDENTIFIED', 'IMPROVEMENT ACTION', 'STATUS']],
    body: improvements.filter(i => !i.isArchived).map(i => [
      i.improvementId,
      i.date,
      i.area,
      i.currentProblem,
      i.suggestedImprovement,
      i.status
    ]),
    headStyles: { fillColor: [51, 65, 85], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 }
  });
  doc.save(`MKS_Training_Kaizen_${getSystemToday()}.pdf`);
}

export function exportToiletAuditsPDF(audits: any[], startDate: string, endDate: string) {
  const filtered = audits.filter(a => {
    const d = a.businessDate || a.inspectionDate || '';
    return !d || (d >= startDate && d <= endDate);
  });
  const { doc, startY } = initEnterpriseDoc(
    'RESTROOM HYGIENE & TOILET INSPECTION AUDIT REPORT',
    `Period: ${startDate} to ${endDate} (${filtered.length} Audits)`
  );
  autoTable(doc, {
    startY,
    head: [['DATE', 'TOILET / RESTROOM', 'SUPERVISOR', 'CHECKLIST PASSES', 'STATUS']],
    body: filtered.slice(0, 120).map(a => {
      const checks = a.checklist ? Object.values(a.checklist) : [];
      const passCount = checks.filter(Boolean).length;
      return [
        a.businessDate || a.inspectionDate || '-',
        a.toiletName || 'Restroom',
        a.supervisorName || BRAND.supervisorName,
        checks.length > 0 ? `${passCount} / ${checks.length}` : '10 / 10',
        checks.length > 0 && passCount < checks.length ? 'ATTENTION' : 'PASS'
      ];
    }),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 }
  });
  doc.save(`MKS_Toilet_Audits_${startDate}_to_${endDate}.pdf`);
}

export function exportAdHocSummaryPDF(tasks: AdHocTask[], startDate: string, endDate: string) {
  const filtered = tasks.filter(t => {
    const d = typeof t.dateRequested === 'string' ? t.dateRequested.slice(0, 10) : '';
    return !d || (d >= startDate && d <= endDate);
  });
  const { doc, startY } = initEnterpriseDoc(
    'AD-HOC TASK OPERATIONS SUMMARY REPORT',
    `Period: ${startDate} to ${endDate} (${filtered.length} Tasks)`
  );
  autoTable(doc, {
    startY,
    head: [['ID', 'DATE', 'TITLE / WORK', 'AREA', 'CATEGORY', 'PRIORITY', 'HC / HRS', 'STATUS']],
    body: filtered.map(t => [
      t.adHocId || t.id.slice(0, 10),
      typeof t.dateRequested === 'string' ? t.dateRequested.slice(0, 10) : '-',
      t.taskTitle || t.description.slice(0, 50),
      t.area,
      t.category || 'Other',
      t.priority || 'NORMAL',
      `${t.supportHC || 1} / ${t.actualWorkingHours || '-'}`,
      String(t.status).toUpperCase()
    ]),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 }
  });
  doc.save(`MKS_AdHoc_Summary_${startDate}_to_${endDate}.pdf`);
}

export function exportComplaintsExecutivePDF(complaints: CustomerComplaint[], startDate: string, endDate: string) {
  const filtered = complaints.filter(c => !c.isArchived && (!c.date || (c.date >= startDate && c.date <= endDate)));
  const { doc, startY } = initEnterpriseDoc(
    'EXECUTIVE CUSTOMER COMPLAINT & CAPA REPORT',
    `Period: ${startDate} to ${endDate} (${filtered.length} Complaints)`
  );
  autoTable(doc, {
    startY,
    head: [['ID', 'DATE', 'DEPT / AREA', 'COMPLAINT TITLE', 'CLEANER', 'SEVERITY', 'CAPA ACTION', 'STATUS']],
    body: filtered.map(c => [
      c.complaintId,
      c.date,
      `${c.customerDepartment} / ${c.areaLocation}`,
      c.title,
      c.relatedEmployeeName || 'General Area',
      c.severity,
      c.correctiveAction || c.immediateAction || '-',
      c.status
    ]),
    headStyles: { fillColor: [11, 64, 104], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 2 }
  });
  doc.save(`MKS_Complaints_Executive_${startDate}_to_${endDate}.pdf`);
}
