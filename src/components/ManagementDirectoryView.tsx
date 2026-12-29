import React, { useState } from 'react';
import {
  Phone,
  MessageCircle,
  ShieldCheck,
  Copy,
  Check,
  Building2,
  UserCheck,
  X,
  Briefcase,
  MapPin
} from 'lucide-react';
import {
  MANAGEMENT_DIRECTORY,
  COMPANY_SITE_INFO,
  ManagementContact,
  getManagementTelUrl,
  getManagementWhatsAppUrl
} from '../constants/management';

export function ManagementContactStrip({ compact = false }: { compact?: boolean }) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (contact: ManagementContact) => {
    const val = contact.phone || contact.name;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(contact.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className={`grid grid-cols-1 md:grid-cols-3 gap-3 ${compact ? '' : 'gap-4'}`}>
      {MANAGEMENT_DIRECTORY.map((c) => {
        const waUrl = getManagementWhatsAppUrl(
          c.phone,
          `[${COMPANY_SITE_INFO.companyName} — ${COMPANY_SITE_INFO.clientSite}] Hi ${c.name}, updating regarding site operations.`
        );
        const telUrl = getManagementTelUrl(c.phone);

        return (
          <div
            key={c.id}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col justify-between gap-3"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                  {c.roleTitle}
                </span>
                <span className="text-[10px] font-bold text-slate-400 uppercase">{c.escalationLevel}</span>
              </div>
              <h4 className="text-sm font-black text-slate-900 tracking-tight">{c.name}</h4>
              <p className="text-xs text-slate-500 leading-snug">{c.responsibility}</p>
              {c.phone ? (
                <p className="text-xs font-mono font-bold text-slate-800 tabular-nums pt-0.5">{c.phone}</p>
              ) : (
                <p className="text-[11px] font-semibold text-slate-500 pt-0.5">Site Operations Lead</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              {telUrl && (
                <a
                  href={telUrl}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Phone className="w-3 h-3" />
                  <span>Call</span>
                </a>
              )}
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => handleCopy(c)}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ml-auto"
              >
                {copiedId === c.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedId === c.id ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ManagementDirectoryView() {
  const [selectedContact, setSelectedContact] = useState<ManagementContact | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (contact: ManagementContact) => {
    const info = `${contact.roleTitle}: ${contact.name}${contact.phone ? ` (${contact.phone})` : ''}`;
    navigator.clipboard?.writeText(info).catch(() => {});
    setCopiedId(contact.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-blue-700">
            <ShieldCheck className="w-4 h-4" />
            <span>{COMPANY_SITE_INFO.companyName} · Internal Management Hierarchy</span>
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Management Contacts & Escalation Directory</h2>
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span>Client Site: {COMPANY_SITE_INFO.clientSite} · Restricted to Internal & Supervisor Personnel</span>
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl">
          <Building2 className="w-4 h-4 text-[#0B4068] shrink-0" />
          <div className="text-xs">
            <p className="font-black text-slate-900 tabular-nums">
              {COMPANY_SITE_INFO.teamTarget.maleCleaners}M + {COMPANY_SITE_INFO.teamTarget.femaleCleaners}F + {COMPANY_SITE_INFO.teamTarget.supervisor} Sup = {COMPANY_SITE_INFO.teamTarget.totalManpower} Pax
            </p>
            <p className="text-[11px] text-slate-500">Contracted Site Manpower Structure</p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {MANAGEMENT_DIRECTORY.map((contact) => {
          const waUrl = getManagementWhatsAppUrl(
            contact.phone,
            `[${COMPANY_SITE_INFO.companyName} | ${COMPANY_SITE_INFO.clientSite}] Dear ${contact.name},`
          );
          const telUrl = getManagementTelUrl(contact.phone);

          return (
            <div
              key={contact.id}
              className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 bg-[#0B4068] text-white rounded-lg text-[10px] font-black uppercase tracking-wider">
                    {contact.roleTitle}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400">Level: {contact.escalationLevel}</span>
                </div>

                <div>
                  <h3 className="text-lg font-black text-slate-900 tracking-tight">{contact.name}</h3>
                  <p className="text-xs font-semibold text-blue-700 mt-0.5">{contact.position}</p>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-slate-600">
                    <Briefcase className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>{contact.responsibility}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-900 tabular-nums">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{contact.phone ? contact.phone : 'On-Site Direct Operations'}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                {telUrl && (
                  <a
                    href={telUrl}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </a>
                )}
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(contact)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  {copiedId === contact.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === contact.id ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedContact(contact)}
                  className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 ml-auto transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>Details</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedContact && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
                  {selectedContact.roleTitle}
                </p>
                <h3 className="text-xl font-black text-slate-900 mt-0.5">{selectedContact.name}</h3>
              </div>
              <button
                onClick={() => setSelectedContact(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
                aria-label="Close contact details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700 bg-slate-50 p-4 rounded-2xl border border-slate-200/70">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-semibold">Company:</span>
                <span className="font-bold text-slate-900">{COMPANY_SITE_INFO.companyName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-semibold">Assigned Site:</span>
                <span className="font-bold text-slate-900">{COMPANY_SITE_INFO.clientSite}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-semibold">Position:</span>
                <span className="font-bold text-slate-900">{selectedContact.position}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 font-semibold">Direct Contact:</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {selectedContact.phone || 'On-Site Direct'}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200/80">
                <span className="text-slate-500 font-semibold block mb-1">Operational Authority:</span>
                <p className="text-slate-800 leading-relaxed">{selectedContact.responsibility}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {selectedContact.phone && (
                <a
                  href={getManagementWhatsAppUrl(selectedContact.phone, `Hi ${selectedContact.name},`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open WhatsApp</span>
                </a>
              )}
              <button
                onClick={() => setSelectedContact(null)}
                className="px-4 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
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
