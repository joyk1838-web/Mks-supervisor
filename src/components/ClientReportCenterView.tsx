import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Download,
  FileSpreadsheet,
  Share2,
  Copy,
  Check,
  Save,
  Eye,
  Plus,
  Calendar,
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Users,
  ClipboardCheck,
  Wrench,
  GraduationCap,
  History,
  X,
  Send
} from 'lucide-react';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, addDays } from 'date-fns';
import * as XLSX from 'xlsx';
import {
  ClientReportRecord,
  ClientReportType,
  Attendance,
  OperationalRequest,
  VisualMachineInspectionRecord,
  Machine,
  AdHocTask,
  CustomerComplaint,
  CustomerFeedback,
  ClientIssueReport,
  TrainingRecord,
  SystemImprovement,
  SystemConfig
} from '../types';
import { TaskTemplate, TaskOccurrence, FREQUENCY_LABELS } from '../types/taskMaster';
import {
  subscribeToCollection,
  addDocumentVerified,
  saveDocumentVerified,
  toDate,
  serverTimestamp
} from '../services/db';
import { subscribeToConfig } from '../services/configService';
import {
  mergeTemplatesWithOfficial,
  generateOccurrencesForRange
} from '../services/taskMasterService';
import {
  isAdHocDone,
  getTaskRequestDateStr,
  normalizeAdHocStatus
} from '../services/adHocService';
import { generateClientOperationalReportPDF } from '../services/clientReportPdfService';
import { BRAND } from '../constants/brand';
import { getSystemToday, parseBusinessDateToDate } from '../utils/timezone';

export default function ClientReportCenterView() {
  const todayStr = getSystemToday();
  const [config, setConfig] = useState<SystemConfig | null>(null);

  // Saved repository + live operational collections
  const [savedReports, setSavedReports] = useState<ClientReportRecord[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [opRequests, setOpRequests] = useState<OperationalRequest[]>([]);
  const [visualInspections, setVisualInspections] = useState<VisualMachineInspectionRecord[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>([]);
  const [taskOccurrencesMap, setTaskOccurrencesMap] = useState<Record<string, Partial<TaskOccurrence>>>({});
  const [adHocTasks, setAdHocTasks] = useState<AdHocTask[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [feedbacks, setFeedbacks] = useState<CustomerFeedback[]>([]);
  const [clientIssues, setClientIssues] = useState<ClientIssueReport[]>([]);
  const [trainings, setTrainings] = useState<TrainingRecord[]>([]);
  const [improvements, setImprovements] = useState<SystemImprovement[]>([]);

  // Builder controls
  const [reportType, setReportType] = useState<ClientReportType>('Weekly');
  const [startDate, setStartDate] = useState<string>(() =>
    format(startOfWeek(parseBusinessDateToDate(todayStr), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  );
  const [endDate, setEndDate] = useState<string>(() =>
    format(endOfWeek(parseBusinessDateToDate(todayStr), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  );
  const [siteName, setSiteName] = useState('MKS Instrument');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [preparedBy, setPreparedBy] = useState(BRAND.supervisorName);
  const [supervisorRemarks, setSupervisorRemarks] = useState(
    'All routine and periodic cleaning schedules were carried out in compliance with MKS SOW and safety protocols.'
  );
  const [customerSignOffName, setCustomerSignOffName] = useState('');
  const [customerVerified, setCustomerVerified] = useState(false);

  const [editingReport, setEditingReport] = useState<ClientReportRecord | null>(null);
  const [previewReport, setPreviewReport] = useState<ClientReportRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    const unsubs = [
      subscribeToConfig((c) => {
        setConfig(c);
        if (c?.siteName) setSiteName(c.siteName);
        if (c?.supervisorName) setPreparedBy(c.supervisorName);
      }),
      subscribeToCollection('clientReports', (d) => setSavedReports(d as ClientReportRecord[])),
      subscribeToCollection('attendance', (d) => setAttendances(d as Attendance[])),
      subscribeToCollection('operationalRequests', (d) => setOpRequests(d as OperationalRequest[])),
      subscribeToCollection('visualMachineInspections', (d) => setVisualInspections(d as VisualMachineInspectionRecord[])),
      subscribeToCollection('machines', (d) => setMachines(d as Machine[])),
      subscribeToCollection('taskTemplates', (d) => setTaskTemplates(d as TaskTemplate[])),
      subscribeToCollection('taskOccurrences', (d) => {
        const map: Record<string, Partial<TaskOccurrence>> = {};
        (d as TaskOccurrence[]).forEach((o) => {
          map[o.id] = o;
        });
        setTaskOccurrencesMap(map);
      }),
      subscribeToCollection('adHocTasks', (d) => setAdHocTasks(d as AdHocTask[])),
      subscribeToCollection('customerComplaints', (d) => setComplaints(d as CustomerComplaint[])),
      subscribeToCollection('customerFeedback', (d) => setFeedbacks(d as CustomerFeedback[])),
      subscribeToCollection('clientIssueReports', (d) => setClientIssues(d as ClientIssueReport[])),
      subscribeToCollection('trainingSessions', (d) => setTrainings(d as TrainingRecord[])),
      subscribeToCollection('systemImprovements', (d) => setImprovements(d as SystemImprovement[]))
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  const handleReportTypeChange = (nextType: ClientReportType) => {
    setReportType(nextType);
    const refDate = parseBusinessDateToDate(todayStr);
    if (nextType === 'Daily') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (nextType === 'Weekly') {
      setStartDate(format(startOfWeek(refDate, { weekStartsOn: 1 }), 'yyyy-MM-dd'));
      setEndDate(format(endOfWeek(refDate, { weekStartsOn: 1 }), 'yyyy-MM-dd'));
    } else if (nextType === 'Monthly') {
      setStartDate(format(startOfMonth(refDate), 'yyyy-MM-dd'));
      setEndDate(format(endOfMonth(refDate), 'yyyy-MM-dd'));
    }
  };

  const deptMatch = (text?: string): boolean => {
    if (!departmentFilter || departmentFilter === 'ALL') return true;
    return (text || '').toLowerCase().includes(departmentFilter.toLowerCase());
  };

  // Unified zero-duplicate live report synthesis
  const liveReport: ClientReportRecord = useMemo(() => {
    const startObj = parseBusinessDateToDate(startDate || todayStr);
    const endObj = parseBusinessDateToDate(endDate || todayStr);

    // 1. Attendance
    const periodAtt = attendances
      .filter((a) => {
        const d = a.businessDate || a.attendanceDate || a.date;
        return d >= startDate && d <= endDate;
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const presentTotal = periodAtt.reduce((s, a) => s + (a.present || 0), 0);
    const targetTotal = periodAtt.reduce((s, a) => s + (a.totalStaff || config?.targetPax || 15), 0);
    const mcCount = periodAtt.reduce((s, a) => s + (a.mc || 0), 0);
    const absentCount = periodAtt.reduce((s, a) => s + (a.absent || 0), 0);
    const bufferSupportCount = periodAtt.reduce((s, a) => s + (a.supportIn || 0) + (a.bufferSupport || 0), 0);
    const attendanceRate = targetTotal > 0 ? Math.min(100, Math.round((presentTotal / targetTotal) * 100)) : 100;

    // 2. Inventory & Consumables Requests
    const invReqs = opRequests.filter(
      (r) =>
        r.requestDate >= startDate &&
        r.requestDate <= endDate &&
        (r.requestType === 'PRODUCT / CONSUMABLE' || r.requestType === 'PURCHASE / ORDER' || r.requestType === 'PPE') &&
        deptMatch(`${r.location} ${r.requestorDepartment}`)
    );
    const invFulfilled = invReqs.filter((r) => r.status === 'COMPLETED').length;

    // 3. Visual Machine Inspection
    const periodMachInsp = visualInspections.filter((v) => v.date >= startDate && v.date <= endDate);
    const goodCount = periodMachInsp.length > 0
      ? periodMachInsp.filter((v) => v.overallStatus === 'PASS').length
      : machines.filter((m) => m.isActive !== false && m.lastCondition === 'good').length;
    const attentionCount = periodMachInsp.length > 0
      ? periodMachInsp.filter((v) => v.overallStatus === 'ATTENTION').length
      : machines.filter((m) => m.isActive !== false && m.lastCondition === 'need_attention').length;
    const unsafeCount = periodMachInsp.length > 0
      ? periodMachInsp.filter((v) => v.overallStatus === 'FAIL').length
      : machines.filter((m) => m.isActive !== false && m.lastCondition === 'unsafe').length;

    // 4 & 6. Daily & Periodic Tasks (single source via generateOccurrencesForRange)
    const activeTemplates = mergeTemplatesWithOfficial(taskTemplates).filter((t) => t.isActive !== false && !t.isArchived);
    const allRangeOccurrences = generateOccurrencesForRange(activeTemplates, startObj, endObj, taskOccurrencesMap, true)
      .filter((o) => deptMatch(o.area));

    const dailyOccs = allRangeOccurrences.filter((o) => o.frequency === 'daily' || o.frequency === '2x_daily');
    const dailyCompleted = dailyOccs.filter((o) => o.status === 'completed' || o.status === 'verified').length;
    const dailyVerified = dailyOccs.filter((o) => o.status === 'verified').length;
    const dailyOverdue = dailyOccs.filter((o) => o.status === 'overdue').length;
    const dailyRate = dailyOccs.length > 0 ? Math.round((dailyCompleted / dailyOccs.length) * 100) : 100;

    const areaMap = new Map<string, { scheduled: number; completed: number }>();
    dailyOccs.forEach((o) => {
      const curr = areaMap.get(o.area) || { scheduled: 0, completed: 0 };
      curr.scheduled += 1;
      if (o.status === 'completed' || o.status === 'verified') curr.completed += 1;
      areaMap.set(o.area, curr);
    });

    const periodicOccs = allRangeOccurrences.filter((o) => o.frequency !== 'daily' && o.frequency !== '2x_daily');
    const periodicCompleted = periodicOccs.filter((o) => o.status === 'completed' || o.status === 'verified').length;

    // 5. Ad-Hoc Tasks
    const periodAdHocs = adHocTasks.filter((t) => {
      if (t.isArchived) return false;
      const d = getTaskRequestDateStr(t);
      return d >= startDate && d <= endDate && deptMatch(`${t.area} ${t.requestorDepartment} ${t.customerDepartment || ''}`);
    });
    const adHocCompleted = periodAdHocs.filter((t) => isAdHocDone(t.status)).length;
    const totalSupportHours = Number(
      periodAdHocs.reduce((sum, t) => sum + (Number(t.actualWorkingHours) || 0), 0).toFixed(1)
    );

    // 7. Next Week / Next Cycle Plan
    const nextStart = addDays(endObj, 1);
    const nextEnd = addDays(endObj, 7);
    const nextPlanOccs = generateOccurrencesForRange(activeTemplates, nextStart, nextEnd, taskOccurrencesMap, true)
      .filter((o) => deptMatch(o.area))
      .slice(0, 25);

    // 8. Complaints & Client Issues (deduped)
    const periodComplaints = complaints.filter(
      (c) => !c.isArchived && c.date >= startDate && c.date <= endDate && deptMatch(`${c.areaLocation} ${c.customerDepartment}`)
    );
    const seenComplaintCodes = new Set(periodComplaints.map((c) => c.complaintId));
    const extraNonPositiveFeedbacks = feedbacks.filter(
      (f) =>
        !f.isArchived &&
        f.feedbackType !== 'Positive Feedback' &&
        f.date >= startDate &&
        f.date <= endDate &&
        !seenComplaintCodes.has(f.feedbackId) &&
        deptMatch(`${f.areaLocation} ${f.customerDept}`)
    );
    const totalComplaints = periodComplaints.length + extraNonPositiveFeedbacks.length;
    const resolvedComplaints =
      periodComplaints.filter((c) => c.status === 'RESOLVED' || c.status === 'CLOSED').length +
      extraNonPositiveFeedbacks.filter((f) => f.status === 'RESOLVED' || f.status === 'CLOSED').length;

    const periodIssues = clientIssues.filter(
      (iss) => iss.date >= startDate && iss.date <= endDate && deptMatch(iss.area)
    );
    const resolvedIssues = periodIssues.filter((iss) => iss.status === 'Completed').length;

    const complaintIssueRows = [
      ...periodComplaints.map((c) => ({
        refId: c.complaintId,
        type: `Complaint (${c.category})`,
        area: c.areaLocation,
        description: c.title,
        severity: c.severity,
        status: c.status
      })),
      ...extraNonPositiveFeedbacks.map((f) => ({
        refId: f.feedbackId,
        type: `Feedback (${f.feedbackType})`,
        area: f.areaLocation,
        description: f.description.slice(0, 75),
        severity: f.severity.toUpperCase(),
        status: f.status
      })),
      ...periodIssues.map((iss) => ({
        refId: iss.reportId,
        type: `Facility Issue (${iss.category})`,
        area: iss.area,
        description: iss.issueTitle,
        severity: iss.priority.toUpperCase(),
        status: iss.status.toUpperCase()
      }))
    ];

    // 9. Request Management
    const periodRequests = opRequests.filter(
      (r) => r.requestDate >= startDate && r.requestDate <= endDate && deptMatch(`${r.location} ${r.requestorDepartment}`)
    );
    const reqCompleted = periodRequests.filter((r) => r.status === 'COMPLETED').length;

    // 10. Corrective Actions, Training & Kaizen
    const periodTrainings = trainings.filter(
      (t) => !t.isArchived && t.trainingDate >= startDate && t.trainingDate <= endDate
    );
    const cleanersTrained = periodTrainings.reduce((s, t) => s + (t.workerAttendance?.length || 0), 0);
    const periodImprovements = improvements.filter(
      (i) => !i.isArchived && i.date >= startDate && i.date <= endDate
    );
    const kaizenImplemented = periodImprovements.filter((i) => i.status === 'IMPLEMENTED').length;

    const reportNumber = editingReport?.reportNumber || `CRC-${new Date().getFullYear()}-${String(savedReports.length + 1).padStart(4, '0')}`;
    const version = editingReport?.status === 'FINALIZED' ? (editingReport.version || 1) + 1 : editingReport?.version || 1;

    return {
      id: editingReport?.status === 'FINALIZED' ? `${reportNumber}-v${version}` : editingReport?.id || reportNumber,
      reportNumber,
      reportType,
      version,
      parentReportId: editingReport?.status === 'FINALIZED' ? editingReport.id : editingReport?.parentReportId,
      siteName,
      departmentFilter,
      startDate,
      endDate,
      preparedBy,
      status: editingReport?.status === 'FINALIZED' ? 'DRAFT' : editingReport?.status || 'DRAFT',
      executiveSummary: `${reportType} operational performance report for ${siteName} covering ${startDate} to ${endDate}. Attendance compliance stood at ${attendanceRate}%, daily cleaning completion at ${dailyRate}%, with ${periodAdHocs.length} ad-hoc tasks handled and ${resolvedComplaints}/${totalComplaints} customer complaints resolved.`,
      supervisorRemarks,
      customerSignOffName,
      customerVerified,
      sections: {
        attendance: {
          presentTotal,
          targetTotal,
          attendanceRate,
          mcCount,
          absentCount,
          bufferSupportCount,
          rows: periodAtt.map((a) => ({
            date: a.date,
            present: a.present || 0,
            target: a.totalStaff || config?.targetPax || 15,
            mc: a.mc || 0,
            absent: a.absent || 0,
            support: (a.supportIn || 0) + (a.bufferSupport || 0)
          }))
        },
        inventory: {
          totalItemsTracked: invReqs.length,
          requestsCount: invReqs.length,
          fulfilledCount: invFulfilled,
          lowStockAlerts: invReqs.filter((r) => r.priority === 'URGENT' || r.priority === 'HIGH').length,
          rows: invReqs.map((r) => ({
            item: r.itemOrWork || r.title,
            category: r.requestType,
            quantity: `${r.quantity || '-'} ${r.unit || ''}`.trim(),
            status: r.status,
            remarks: r.completionNotes || r.remarks || '-'
          }))
        },
        visualMachineInspection: {
          totalInspections: periodMachInsp.length || machines.length,
          goodCount,
          attentionCount,
          unsafeCount,
          rows: periodMachInsp.length > 0
            ? periodMachInsp.slice(0, 30).map((v) => ({
                date: v.date,
                machine: v.machineName,
                condition: v.overallStatus,
                inspector: v.inspector,
                remarks: v.remarks || 'Checked'
              }))
            : machines.filter((m) => m.isActive !== false).map((m) => ({
                date: endDate,
                machine: m.name,
                condition: String(m.lastCondition || 'good').toUpperCase(),
                inspector: preparedBy,
                remarks: 'Fleet registry status'
              }))
        },
        dailyTasks: {
          totalScheduled: dailyOccs.length,
          completed: dailyCompleted,
          verified: dailyVerified,
          overdue: dailyOverdue,
          completionRate: dailyRate,
          rows: Array.from(areaMap.entries()).map(([area, v]) => ({
            area,
            scheduled: v.scheduled,
            completed: v.completed,
            rate: `${v.scheduled > 0 ? Math.round((v.completed / v.scheduled) * 100) : 100}%`
          }))
        },
        adHocTasks: {
          total: periodAdHocs.length,
          completed: adHocCompleted,
          pending: periodAdHocs.length - adHocCompleted,
          totalSupportHours,
          rows: periodAdHocs.map((t) => ({
            id: t.adHocId || t.id.slice(0, 10),
            title: t.taskTitle || t.description.slice(0, 50),
            area: t.area,
            requestor: `${t.requestorName} (${t.requestorDepartment})`,
            status: normalizeAdHocStatus(t.status as string),
            completedDate: typeof t.dateCompleted === 'string' ? t.dateCompleted : '-'
          }))
        },
        periodicTasks: {
          total: periodicOccs.length,
          completed: periodicCompleted,
          pending: periodicOccs.length - periodicCompleted,
          rows: periodicOccs.slice(0, 40).map((o) => ({
            taskName: o.name,
            area: o.area,
            frequency: FREQUENCY_LABELS[o.frequency] || o.frequency,
            dueDate: o.dueDate,
            status: o.status.toUpperCase()
          }))
        },
        nextWeekPlan: {
          rows: nextPlanOccs.map((o) => ({
            taskName: o.name,
            area: o.area,
            frequency: FREQUENCY_LABELS[o.frequency] || o.frequency,
            plannedDate: o.dueDate,
            assignedTo: o.assignedTo || 'MKS Cleaning Team'
          }))
        },
        complaintsAndIssues: {
          totalComplaints,
          resolvedComplaints,
          openComplaints: totalComplaints - resolvedComplaints,
          totalClientIssues: periodIssues.length,
          resolvedIssues,
          rows: complaintIssueRows
        },
        requestManagement: {
          total: periodRequests.length,
          completed: reqCompleted,
          pending: periodRequests.length - reqCompleted,
          rows: periodRequests.map((r) => ({
            reqId: r.requestId,
            title: r.title,
            department: r.assignedDepartment,
            priority: r.priority,
            status: r.status
          }))
        },
        correctiveActionsAndTraining: {
          trainingSessions: periodTrainings.length,
          cleanersTrained,
          kaizenIdeas: periodImprovements.length,
          kaizenImplemented,
          rows: [
            ...periodTrainings.map((t) => ({
              type: 'Training',
              date: t.trainingDate,
              topicOrProblem: t.trainingTopic,
              picOrTrainer: t.trainer,
              status: t.status
            })),
            ...periodImprovements.map((i) => ({
              type: 'Kaizen / CAPA',
              date: i.date,
              topicOrProblem: i.suggestedImprovement,
              picOrTrainer: i.responsiblePerson || preparedBy,
              status: i.status
            }))
          ]
        }
      }
    };
  }, [
    startDate, endDate, reportType, siteName, departmentFilter, preparedBy, supervisorRemarks,
    customerSignOffName, customerVerified, editingReport, savedReports.length,
    attendances, opRequests, visualInspections, machines, taskTemplates, taskOccurrencesMap,
    adHocTasks, complaints, feedbacks, clientIssues, trainings, improvements, config, todayStr
  ]);

  const handleSaveReport = async (targetStatus: 'DRAFT' | 'FINALIZED') => {
    setSaving(true);
    setFeedbackBanner(null);
    try {
      const creatingNewVersion = Boolean(editingReport && editingReport.status === 'FINALIZED');
      const baseNum = editingReport?.reportNumber || liveReport.reportNumber;
      const nextVersion = creatingNewVersion ? (editingReport!.version || 1) + 1 : editingReport?.version || 1;
      const docId = creatingNewVersion
        ? `${baseNum}-v${nextVersion}`
        : editingReport?.id || baseNum;

      const payload: Partial<ClientReportRecord> = {
        ...liveReport,
        id: docId,
        reportNumber: baseNum,
        version: nextVersion,
        parentReportId: creatingNewVersion ? editingReport!.id : editingReport?.parentReportId,
        status: targetStatus,
        finalizedAt: targetStatus === 'FINALIZED' ? todayStr : undefined,
        updatedAt: serverTimestamp()
      };

      if (!editingReport || creatingNewVersion) {
        await addDocumentVerified('clientReports', payload, {
          customId: docId,
          module: 'ClientReportCenter',
          user: preparedBy,
          details: `${targetStatus === 'FINALIZED' ? 'Finalized' : 'Saved draft'} report ${baseNum} v${nextVersion}`
        });
      } else {
        await saveDocumentVerified('clientReports', docId, payload, {
          module: 'ClientReportCenter',
          action: 'UPDATE',
          user: preparedBy,
          details: `Updated report ${baseNum} v${nextVersion} (${targetStatus})`
        });
      }

      setFeedbackBanner({
        type: 'success',
        text: creatingNewVersion
          ? `New version v${nextVersion} created for ${baseNum} without altering the previous finalized record.`
          : `Report ${baseNum} saved (${targetStatus}).`
      });
      setEditingReport(payload as ClientReportRecord);
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Failed to save client report.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPDF = (rep: ClientReportRecord = liveReport) => {
    const doc = generateClientOperationalReportPDF(rep, config);
    doc.save(`${rep.reportNumber}_v${rep.version || 1}_${rep.startDate}_to_${rep.endDate}.pdf`);
  };

  const handleExportExcel = (rep: ClientReportRecord = liveReport) => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Metric: 'Report Number', Value: `${rep.reportNumber} (v${rep.version || 1})` },
      { Metric: 'Report Type', Value: rep.reportType },
      { Metric: 'Site / Dept', Value: `${rep.siteName} (${rep.departmentFilter})` },
      { Metric: 'Period', Value: `${rep.startDate} to ${rep.endDate}` },
      { Metric: 'Attendance Rate', Value: `${rep.sections.attendance.attendanceRate}%` },
      { Metric: 'Daily Tasks Completed', Value: `${rep.sections.dailyTasks.completed} / ${rep.sections.dailyTasks.totalScheduled}` },
      { Metric: 'Ad-Hoc Tasks Completed', Value: `${rep.sections.adHocTasks.completed} / ${rep.sections.adHocTasks.total}` },
      { Metric: 'Customer Complaints Resolved', Value: `${rep.sections.complaintsAndIssues.resolvedComplaints} / ${rep.sections.complaintsAndIssues.totalComplaints}` }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rep.sections.attendance.rows), '1_Attendance');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rep.sections.dailyTasks.rows), '4_Daily_Tasks');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rep.sections.adHocTasks.rows), '5_AdHoc');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rep.sections.complaintsAndIssues.rows), '8_Complaints_Issues');
    XLSX.writeFile(wb, `${rep.reportNumber}_v${rep.version || 1}.xlsx`);
  };

  const buildShareText = (rep: ClientReportRecord = liveReport) =>
    `*MKS CLEANING — ${rep.reportType.toUpperCase()} OPERATIONAL REPORT*\n` +
    `Ref: ${rep.reportNumber} (v${rep.version || 1}) | Period: ${rep.startDate} to ${rep.endDate}\n` +
    `• Attendance: ${rep.sections.attendance.attendanceRate}% (${rep.sections.attendance.presentTotal}/${rep.sections.attendance.targetTotal} Pax)\n` +
    `• Daily Tasks: ${rep.sections.dailyTasks.completed}/${rep.sections.dailyTasks.totalScheduled} (${rep.sections.dailyTasks.completionRate}%)\n` +
    `• Ad-Hoc Support: ${rep.sections.adHocTasks.completed}/${rep.sections.adHocTasks.total} (${rep.sections.adHocTasks.totalSupportHours} hrs)\n` +
    `• Complaints Resolved: ${rep.sections.complaintsAndIssues.resolvedComplaints}/${rep.sections.complaintsAndIssues.totalComplaints}\n` +
    `• Training & Kaizen: ${rep.sections.correctiveActionsAndTraining.trainingSessions} Sessions / ${rep.sections.correctiveActionsAndTraining.kaizenImplemented} Implemented\n` +
    `Prepared By: ${rep.preparedBy}`;

  const handleCopySummary = async (rep: ClientReportRecord = liveReport) => {
    try {
      await navigator.clipboard.writeText(buildShareText(rep));
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      setFeedbackBanner({ type: 'error', text: 'Clipboard permission denied by browser.' });
    }
  };

  const handleShareNative = async (rep: ClientReportRecord = liveReport) => {
    const text = buildShareText(rep);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${rep.reportNumber} - MKS Cleaning Report`, text });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleCopySummary(rep);
  };

  const handleWhatsApp = (rep: ClientReportRecord = liveReport) => {
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(buildShareText(rep))}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
            UNIFIED CLIENT SERVICE ASSURANCE HUB
          </span>
          <h2 className="text-2xl font-bold mt-1">Client Report Center</h2>
          <p className="text-xs text-slate-300 mt-1">
            10-section consolidated operational report synthesizing real-time attendance, tasks, complaints, inspections & training.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setPreviewReport(liveReport)}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Eye className="w-4 h-4 text-cyan-400" /> Preview 10 Sections
          </button>
          <button
            onClick={() => handleDownloadPDF(liveReport)}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md"
          >
            <Download className="w-4 h-4" /> Download PDF
          </button>
          <button
            onClick={() => handleExportExcel(liveReport)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedbackBanner.text}</span>
          <button onClick={() => setFeedbackBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Parameters & Controls */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['Daily', 'Weekly', 'Monthly', 'Custom'] as ClientReportType[]).map((t) => (
              <button
                key={t}
                onClick={() => handleReportTypeChange(t)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  reportType === t ? 'bg-[#0B4068] text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t} Report
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700">
              {liveReport.reportNumber} · v{liveReport.version}
            </span>
            {editingReport && (
              <button
                onClick={() => setEditingReport(null)}
                className="text-xs font-bold text-blue-600 hover:underline"
              >
                + New Report
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setReportType('Custom');
                setStartDate(e.target.value);
              }}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setReportType('Custom');
                setEndDate(e.target.value);
              }}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase">Site Name</label>
            <input
              type="text"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase">Department / Area Filter</label>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            >
              <option value="ALL">All Departments & Areas</option>
              <option value="Production">Production</option>
              <option value="Cleanroom">Cleanroom</option>
              <option value="Office">Office</option>
              <option value="Canteen">Canteen</option>
              <option value="Toilet">Toilets & Washrooms</option>
              <option value="Facilities">Facilities</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase">Prepared By</label>
            <input
              type="text"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2">
            <label className="text-[10px] font-bold text-slate-500 uppercase">Supervisor Operational Remarks</label>
            <input
              type="text"
              value={supervisorRemarks}
              onChange={(e) => setSupervisorRemarks(e.target.value)}
              className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-[10px] font-bold text-slate-500 uppercase">Customer Sign-Off PIC</label>
              <input
                type="text"
                placeholder="Client PIC Name"
                value={customerSignOffName}
                onChange={(e) => setCustomerSignOffName(e.target.value)}
                className="w-full mt-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>
            <label className="flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={customerVerified}
                onChange={(e) => setCustomerVerified(e.target.checked)}
              />
              Verified
            </label>
          </div>
        </div>

        {/* Save & Share Action Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleSaveReport('DRAFT')}
              disabled={saving}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Draft
            </button>
            <button
              onClick={() => handleSaveReport('FINALIZED')}
              disabled={saving}
              className="px-4 py-2 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {editingReport?.status === 'FINALIZED' ? 'Save as New Version' : 'Finalize & Sign Off'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleCopySummary(liveReport)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              {copiedNotice ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedNotice ? 'Copied' : 'Copy Summary'}
            </button>
            <button
              onClick={() => handleShareNative(liveReport)}
              className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Share
            </button>
            <button
              onClick={() => handleWhatsApp(liveReport)}
              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> WhatsApp
            </button>
          </div>
        </div>
      </div>

      {/* 10-Section Live Operational Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase">1. Attendance Rate</p>
          <p className="text-2xl font-black text-emerald-700 mt-1 tabular-nums">{liveReport.sections.attendance.attendanceRate}%</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {liveReport.sections.attendance.presentTotal} / {liveReport.sections.attendance.targetTotal} Pax · Support: {liveReport.sections.attendance.bufferSupportCount}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase">4. Daily Tasks</p>
          <p className="text-2xl font-black text-blue-700 mt-1 tabular-nums">{liveReport.sections.dailyTasks.completionRate}%</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {liveReport.sections.dailyTasks.completed} / {liveReport.sections.dailyTasks.totalScheduled} Completed
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase">5. Ad-Hoc Tasks</p>
          <p className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{liveReport.sections.adHocTasks.total}</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {liveReport.sections.adHocTasks.completed} Done · {liveReport.sections.adHocTasks.totalSupportHours}h Support
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase">8. Complaints & Issues</p>
          <p className="text-2xl font-black text-amber-700 mt-1 tabular-nums">
            {liveReport.sections.complaintsAndIssues.resolvedComplaints}/{liveReport.sections.complaintsAndIssues.totalComplaints}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Complaints Resolved · {liveReport.sections.complaintsAndIssues.totalClientIssues} Issues
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase">10. Training & Kaizen</p>
          <p className="text-2xl font-black text-indigo-700 mt-1 tabular-nums">{liveReport.sections.correctiveActionsAndTraining.trainingSessions}</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {liveReport.sections.correctiveActionsAndTraining.cleanersTrained} Trained · {liveReport.sections.correctiveActionsAndTraining.kaizenImplemented} Kaizen
          </p>
        </div>
      </div>

      {/* Saved Reports Repository */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0B4068]" /> Saved Client Reports & Version History ({savedReports.length})
          </h3>
        </div>
        {savedReports.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No saved reports yet. Click "Save Draft" or "Finalize & Sign Off" above to store a permanent versioned record.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-400 uppercase">
                  <th className="py-2 pr-3">Report #</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Period</th>
                  <th className="py-2 pr-3">Scope</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {savedReports
                  .slice()
                  .sort((a, b) => `${b.endDate}-${b.version}`.localeCompare(`${a.endDate}-${a.version}`))
                  .map((rep) => (
                    <tr key={rep.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-bold text-slate-900">
                        {rep.reportNumber} <span className="text-[10px] text-slate-400">v{rep.version || 1}</span>
                      </td>
                      <td className="py-2.5 pr-3">{rep.reportType}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{rep.startDate} to {rep.endDate}</td>
                      <td className="py-2.5 pr-3">{rep.siteName} ({rep.departmentFilter || 'ALL'})</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            rep.status === 'FINALIZED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {rep.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => setPreviewReport(rep)}
                          className="text-blue-600 font-bold hover:underline"
                        >
                          Preview
                        </button>
                        <button
                          onClick={() => {
                            setEditingReport(rep);
                            setReportType(rep.reportType);
                            setStartDate(rep.startDate);
                            setEndDate(rep.endDate);
                            setSiteName(rep.siteName);
                            setDepartmentFilter(rep.departmentFilter || 'ALL');
                            setPreparedBy(rep.preparedBy);
                            setSupervisorRemarks(rep.supervisorRemarks || '');
                            setCustomerSignOffName(rep.customerSignOffName || '');
                            setCustomerVerified(Boolean(rep.customerVerified));
                          }}
                          className="text-slate-700 font-bold hover:underline"
                        >
                          {rep.status === 'FINALIZED' ? 'Create New Version' : 'Load Draft'}
                        </button>
                        <button
                          onClick={() => handleDownloadPDF(rep)}
                          className="text-[#0B4068] font-bold hover:underline"
                        >
                          PDF
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 10-Section Preview Modal */}
      {previewReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-5 bg-[#0B4068] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  {previewReport.reportNumber} (v{previewReport.version}) — 10-Section Operational Preview
                </h3>
                <p className="text-[11px] text-blue-100">
                  {previewReport.reportType} • {previewReport.siteName} ({previewReport.departmentFilter}) • {previewReport.startDate} to {previewReport.endDate}
                </p>
              </div>
              <button onClick={() => setPreviewReport(null)} className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 bg-blue-50 border border-blue-100 rounded-2xl">
                <p className="font-bold text-[#0B4068]">Executive Summary</p>
                <p className="text-slate-700 mt-1">{previewReport.executiveSummary}</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">1. Attendance & Manpower</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Present: {previewReport.sections.attendance.presentTotal} / {previewReport.sections.attendance.targetTotal} ({previewReport.sections.attendance.attendanceRate}%) · MC: {previewReport.sections.attendance.mcCount} · Buffer/Supp: {previewReport.sections.attendance.bufferSupportCount}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">2. Inventory & Consumables Requests</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Requests: {previewReport.sections.inventory.requestsCount} · Fulfilled: {previewReport.sections.inventory.fulfilledCount}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">3. Visual Machine Inspection</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Good: {previewReport.sections.visualMachineInspection.goodCount} · Attention: {previewReport.sections.visualMachineInspection.attentionCount} · Unsafe: {previewReport.sections.visualMachineInspection.unsafeCount}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">4. Daily Routine Tasks</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Completed: {previewReport.sections.dailyTasks.completed} / {previewReport.sections.dailyTasks.totalScheduled} ({previewReport.sections.dailyTasks.completionRate}%)
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">5. Ad-Hoc Tasks</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Total: {previewReport.sections.adHocTasks.total} · Completed: {previewReport.sections.adHocTasks.completed} · Support Hours: {previewReport.sections.adHocTasks.totalSupportHours}h
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">6. Periodic & Deep Cleaning</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Completed: {previewReport.sections.periodicTasks.completed} / {previewReport.sections.periodicTasks.total}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">7. Next Cycle Plan</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    {previewReport.sections.nextWeekPlan.rows.length} upcoming scheduled operations
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">8. Complaints & Client Issues</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Complaints: {previewReport.sections.complaintsAndIssues.resolvedComplaints}/{previewReport.sections.complaintsAndIssues.totalComplaints} Resolved · Issues: {previewReport.sections.complaintsAndIssues.totalClientIssues}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">9. Request Management</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Completed: {previewReport.sections.requestManagement.completed} / {previewReport.sections.requestManagement.total}
                  </p>
                </div>
                <div className="p-3 border border-slate-200 rounded-2xl">
                  <p className="font-bold text-slate-900">10. CAPA, Training & Kaizen</p>
                  <p className="text-slate-600 mt-1 tabular-nums">
                    Training: {previewReport.sections.correctiveActionsAndTraining.trainingSessions} ({previewReport.sections.correctiveActionsAndTraining.cleanersTrained} pax) · Kaizen Implemented: {previewReport.sections.correctiveActionsAndTraining.kaizenImplemented}
                  </p>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-slate-100 flex justify-end gap-2 bg-slate-50">
              <button
                onClick={() => handleDownloadPDF(previewReport)}
                className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download Full PDF
              </button>
              <button
                onClick={() => setPreviewReport(null)}
                className="px-4 py-2 bg-slate-200 text-slate-800 rounded-xl text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
