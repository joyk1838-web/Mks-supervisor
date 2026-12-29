import React, { useState } from 'react';
import { LeaveApplication, LeaveSettings } from '../../types/leave';
import { BRAND, getNettoyageLogo } from '../../constants/brand';

interface OfficialLeaveFormDocumentProps {
  application: Partial<LeaveApplication>;
  settings?: Partial<LeaveSettings>;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

export default function OfficialLeaveFormDocument({
  application,
  settings,
  containerRef
}: OfficialLeaveFormDocumentProps) {
  const [logoError, setLogoError] = useState(false);
  const rawCompanyLogo = settings?.companyLogo || getNettoyageLogo();
  const driveMatch = rawCompanyLogo.match(/\/d\/([a-zA-Z0-9_-]+)/) || rawCompanyLogo.match(/id=([a-zA-Z0-9_-]+)/);
  const companyLogo = driveMatch && driveMatch[1] ? `https://lh3.googleusercontent.com/d/${driveMatch[1]}` : rawCompanyLogo;
  const versionText = settings?.versionText || 'Version 8/Jul/22';

  const leaveTypes = [
    'Annual Leave',
    'Emergency Leave',
    'Compassionate Leave',
    'Special Leave',
    'Unpaid Leave',
    'Medical Leave'
  ];

  return (
    <div
      ref={containerRef}
      id="official-leave-form-a4"
      className="print-document w-[210mm] min-h-[297mm] bg-white text-black p-[15mm] mx-auto shadow-md print:shadow-none print:p-0 print:m-0 font-sans leading-tight relative select-none"
      style={{ boxSizing: 'border-box' }}
    >
      {/* HEADER SECTION */}
      <div className="flex items-center justify-between mb-8 pb-2">
        {/* Company Logo */}
        <div className="flex items-center gap-2">
          <img
            src={logoError ? getNettoyageLogo() : (companyLogo || getNettoyageLogo())}
            alt="Nettoyage Station"
            className="h-14 object-contain max-w-[180px]"
            onError={() => setLogoError(true)}
          />
        </div>

        {/* Form Title */}
        <div className="text-right">
          <h1 className="text-xl font-bold tracking-wide uppercase text-black">
            LEAVE APPLICATION FORM
          </h1>
        </div>
      </div>

      {/* TOP EMPLOYEE INFO FIELDS */}
      <div className="grid grid-cols-2 gap-x-8 gap-y-4 mb-6 text-sm">
        {/* Row 1 */}
        <div className="flex items-end">
          <span className="w-36 font-semibold shrink-0">Date</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.date || ''}
          </span>
        </div>
        <div className="flex items-end">
          <span className="w-40 font-semibold shrink-0">Contact Number</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.contactNumber || ''}
          </span>
        </div>

        {/* Row 2 */}
        <div className="flex items-end">
          <span className="w-36 font-semibold shrink-0">Employee Name</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.employeeName || ''}
          </span>
        </div>
        <div className="flex items-end">
          <span className="w-40 font-semibold shrink-0">Department/ Site</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.departmentSite || ''}
          </span>
        </div>

        {/* Row 3 */}
        <div className="flex items-end">
          <span className="w-36 font-semibold shrink-0">Employee Number</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.employeeNumber || ''}
          </span>
        </div>
        <div className="flex items-end">
          <span className="w-40 font-semibold shrink-0">NRIC/ Passport No.</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.nricPassport || ''}
          </span>
        </div>

        {/* Row 4 */}
        <div className="flex items-end">
          <span className="w-36 font-semibold shrink-0">Designation</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.designation || ''}
          </span>
        </div>
        <div className="flex items-end">
          <span className="w-40 font-semibold shrink-0">Date Joined</span>
          <span className="border-b border-black flex-1 text-center font-medium min-h-[22px] px-2">
            {application.dateJoined || ''}
          </span>
        </div>
      </div>

      {/* MAIN BORDERED BOX 1 */}
      <div className="border-2 border-black mb-8 text-sm">
        {/* UPPER PART OF BOX 1 */}
        <div className="p-4 border-b border-black space-y-3">
          <div className="flex items-end">
            <span className="font-semibold mr-3 shrink-0">Leave Applied from</span>
            <span className="border-b border-black flex-1 text-center font-medium px-2 min-h-[20px]">
              {application.leaveAppliedFrom || ''}
            </span>
            <span className="font-semibold mx-4 shrink-0">to</span>
            <span className="border-b border-black flex-1 text-center font-medium px-2 min-h-[20px]">
              {application.leaveAppliedTo || ''}
            </span>
          </div>

          <div className="flex items-end">
            <span className="font-semibold mr-3 shrink-0">Number of Days</span>
            <span className="border-b border-black flex-1 text-center font-medium px-2 min-h-[20px]">
              {application.numberOfDays || ''}
            </span>
          </div>

          <div className="flex items-end">
            <span className="font-semibold mr-3 shrink-0">Reason of Leave Application</span>
            <span className="border-b border-black flex-1 text-center font-medium px-2 min-h-[20px]">
              {application.reasonOfLeave || ''}
            </span>
          </div>
        </div>

        {/* LOWER PART OF BOX 1 (TWO COLUMNS) */}
        <div className="grid grid-cols-2 divide-x-2 divide-black">
          {/* LEFT COLUMN: LEAVE TYPES */}
          <div className="p-4 space-y-2.5">
            <p className="font-semibold text-xs mb-3">
              Please ' <span className="font-bold text-sm">✓</span> ' whichever suitable:-
            </p>
            {leaveTypes.map((type) => {
              const isSelected = application.leaveType === type;
              return (
                <div key={type} className="flex items-center gap-3 text-sm">
                  <span className="font-mono font-bold w-7 text-center shrink-0">
                    ( {isSelected ? <span className="text-black font-extrabold text-base">✓</span> : ' '} )
                  </span>
                  <span className={isSelected ? 'font-bold' : ''}>{type}</span>
                </div>
              );
            })}
          </div>

          {/* RIGHT COLUMN: LEAVE BALANCES */}
          <div className="p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Balance B/F</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.balanceBF || ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Leave Entitlement</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.leaveEntitlement || ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Total Leave</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.totalLeave || ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Cummulative Leave Taken</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.cumulativeLeaveTaken || ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Current Leave Applied</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.currentLeaveApplied || ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Balance of Leave</span>
              <span className="border-b border-black w-28 text-center font-medium min-h-[18px]">
                {application.balanceOfLeave || ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* APPLICANT SIGNATURE SECTION */}
      <div className="mb-10 w-64">
        <div className="h-16 flex items-end justify-start mb-1 relative">
          {application.applicantSignature ? (
            <img
              src={application.applicantSignature}
              alt="Applicant Signature"
              className="max-h-16 max-w-full object-contain"
            />
          ) : (
            <div className="text-slate-300 italic text-xs pb-1">[ Signature ]</div>
          )}
        </div>
        <div className="border-b border-black w-full mb-1"></div>
        <p className="text-xs font-semibold">Signature of Applicant</p>
      </div>

      {/* BOX 2: FOR INTERNAL USE ONLY */}
      <div className="border-2 border-black mb-8 text-xs">
        {/* HEADER CELL */}
        <div className="bg-slate-100 border-b-2 border-black py-1.5 px-3 text-center font-bold tracking-wider text-black text-sm uppercase">
          FOR INTERNAL USE ONLY
        </div>

        {/* TABLE GRID */}
        <div className="divide-y divide-black">
          {/* Row 1: Approved By (signature) */}
          <div className="grid grid-cols-[140px_1fr] divide-x divide-black min-h-[50px]">
            <div className="p-2 font-semibold flex flex-col justify-center">
              <span>Approved By</span>
              <span className="italic font-normal text-[10px] text-slate-700">signature</span>
            </div>
            <div className="p-2 flex items-center justify-between">
              {application.supervisorSignature ? (
                <img
                  src={application.supervisorSignature}
                  alt="Approved Signature"
                  className="max-h-12 max-w-[200px] object-contain"
                />
              ) : application.status === 'Approved' ? (
                <span className="text-emerald-700 font-semibold">[ Approved Electronically ]</span>
              ) : application.status === 'Rejected' ? (
                <span className="text-rose-700 font-semibold">[ Rejected ]</span>
              ) : (
                <span className="text-slate-400 italic">Pending Approval</span>
              )}
              {application.status && (
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  application.status === 'Approved' ? 'border-emerald-600 bg-emerald-50 text-emerald-800' :
                  application.status === 'Rejected' ? 'border-rose-600 bg-rose-50 text-rose-800' :
                  'border-amber-500 bg-amber-50 text-amber-800'
                }`}>
                  {application.status}
                </span>
              )}
            </div>
          </div>

          {/* Row 2: Name */}
          <div className="grid grid-cols-[140px_1fr] divide-x divide-black min-h-[26px]">
            <div className="p-1.5 font-semibold flex items-center">Name</div>
            <div className="p-1.5 font-medium flex items-center">
              {application.supervisorName || settings?.supervisorName || ''}
            </div>
          </div>

          {/* Row 3: Designation */}
          <div className="grid grid-cols-[140px_1fr] divide-x divide-black min-h-[26px]">
            <div className="p-1.5 font-semibold flex items-center">Designation</div>
            <div className="p-1.5 font-medium flex items-center">
              {application.supervisorDesignation || settings?.supervisorDesignation || ''}
            </div>
          </div>

          {/* Row 4: Date */}
          <div className="grid grid-cols-[140px_1fr] divide-x divide-black min-h-[26px]">
            <div className="p-1.5 font-semibold flex items-center">Date</div>
            <div className="p-1.5 font-medium flex items-center">
              {application.approvalDate || ''}
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER DOCUMENT VERSION */}
      <div className="absolute bottom-6 right-8 text-[10px] text-slate-800 font-sans tracking-wide">
        {versionText}
      </div>
    </div>
  );
}
