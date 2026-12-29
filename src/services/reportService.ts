import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { toDate } from './db';
import { BRAND } from '../constants/brand';

export const exportToExcel = (checks: any[]) => {
  const data = checks.map(check => ({
    Date: check.businessDate || format(toDate(check.createdAt), 'yyyy-MM-dd'),
    Time: format(toDate(check.createdAt), 'hh:mm a'),
    Zone: check.zone || check.areaType || '',
    Area: check.location || '',
    Status: String(check.status || '').toUpperCase().replace('_', ' '),
    Complaint: check.complaint || '',
    'Remarks / Action Taken': check.remarks || check.notes || '',
    'Cleaner In Charge': check.cleanerInCharge || '',
    Supervisor: check.supervisorName || BRAND.supervisorName
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Area Inspection Report');
  
  XLSX.writeFile(workbook, `Area_Inspection_Report_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
};

export const generateWhatsAppText = (checks: any[]) => {
  const dateStr = checks[0]?.businessDate || format(new Date(), 'dd MMM yyyy');
  const total = checks.length;
  const cleanCount = checks.filter(c => c.status === 'clean').length;
  const issueCount = checks.filter(c => c.status !== 'clean').length;

  let text = `*${BRAND.name} - DAILY AREA INSPECTION REPORT*\n`;
  text += `*Date:* ${dateStr}\n`;
  text += `*Supervisor:* ${checks[0]?.supervisorName || BRAND.supervisorName}\n`;
  text += `*Summary:* ${total} Checked | ${cleanCount} Clean | ${issueCount} Follow-up\n\n`;
  
  const sortedChecks = [...checks].sort((a, b) => 
    toDate(a.createdAt).getTime() - toDate(b.createdAt).getTime()
  );

  sortedChecks.forEach((check, index) => {
    const time = format(toDate(check.createdAt), 'hh:mm a');
    const status = String(check.status || '').toUpperCase().replace('_', ' ');
    const remark = check.remarks || check.notes || '';
    text += `${index + 1}. [${time}] *${check.location}* (${check.zone || check.areaType})\n`;
    text += `   Status: ${status}\n`;
    if (check.complaint) text += `   Issue: ${check.complaint}\n`;
    if (remark) text += `   Remarks: ${remark}\n`;
    text += `\n`;
  });

  text += `_Report generated via ${BRAND.name} Manager_`;
  return text;
};

export const shareOnWhatsApp = (text: string) => {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
};
