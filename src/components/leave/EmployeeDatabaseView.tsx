import React, { useState, useEffect } from 'react';
import { LeaveEmployee } from '../../types/leave';
import { subscribeToCollection, addDocument, updateDocument, deleteDocument } from '../../services/db';
import { Users, Plus, Search, Edit2, Trash2, X, Check, FileSpreadsheet, UserCheck } from 'lucide-react';

interface EmployeeDatabaseViewProps {
  onSelectEmployeeForLeave?: (employee: LeaveEmployee) => void;
}

export default function EmployeeDatabaseView({ onSelectEmployeeForLeave }: EmployeeDatabaseViewProps) {
  const [employees, setEmployees] = useState<LeaveEmployee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<LeaveEmployee | null>(null);
  const [saving, setSaving] = useState(false);

  // Form state
  const [empName, setEmpName] = useState('');
  const [empNum, setEmpNum] = useState('');
  const [dept, setDept] = useState('');
  const [site, setSite] = useState('');
  const [designation, setDesignation] = useState('');
  const [nricPassport, setNricPassport] = useState('');
  const [contactNum, setContactNum] = useState('');
  const [dateJoined, setDateJoined] = useState('');
  const [entitlement, setEntitlement] = useState(14);
  const [balanceBF, setBalanceBF] = useState(0);
  const [taken, setTaken] = useState(0);

  useEffect(() => {
    const unsub = subscribeToCollection('leaveEmployees', (data) => {
      setEmployees(data as LeaveEmployee[]);
    }, (err) => console.warn('Failed to load leaveEmployees', err));

    return () => unsub();
  }, []);

  const handleOpenAddModal = () => {
    setEditingEmp(null);
    setEmpName('');
    setEmpNum('');
    setDept('');
    setSite('');
    setDesignation('');
    setNricPassport('');
    setContactNum('');
    setDateJoined('');
    setEntitlement(14);
    setBalanceBF(0);
    setTaken(0);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (emp: LeaveEmployee) => {
    setEditingEmp(emp);
    setEmpName(emp.employeeName || '');
    setEmpNum(emp.employeeNumber || '');
    setDept(emp.department || '');
    setSite(emp.site || '');
    setDesignation(emp.designation || '');
    setNricPassport(emp.nricPassport || '');
    setContactNum(emp.contactNumber || '');
    setDateJoined(emp.dateJoined || '');
    setEntitlement(emp.leaveEntitlement ?? 14);
    setBalanceBF(emp.balanceBF ?? 0);
    setTaken(emp.cumulativeLeaveTaken ?? 0);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim()) return;

    setSaving(true);
    try {
      const entNum = Number(entitlement) || 14;
      const bfNum = Number(balanceBF) || 0;
      const takenNum = Number(taken) || 0;
      const totalNum = entNum + bfNum;
      const balNum = totalNum - takenNum;

      const payload = {
        employeeName: empName.trim(),
        employeeNumber: empNum.trim(),
        department: dept.trim(),
        site: site.trim(),
        designation: designation.trim(),
        nricPassport: nricPassport.trim(),
        contactNumber: contactNum.trim(),
        dateJoined: dateJoined.trim(),
        leaveEntitlement: entNum,
        balanceBF: bfNum,
        cumulativeLeaveTaken: takenNum,
        totalLeave: totalNum,
        balanceOfLeave: Math.max(0, balNum),
        updatedAt: new Date().toISOString()
      };

      if (editingEmp) {
        await updateDocument('leaveEmployees', editingEmp.id, payload);
      } else {
        await addDocument('leaveEmployees', {
          ...payload,
          createdAt: new Date().toISOString()
        });
      }

      setIsModalOpen(false);
    } catch (err) {
      console.error('Error saving employee:', err);
      alert('Failed to save employee profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete employee "${name}"?`)) {
      try {
        await deleteDocument('leaveEmployees', id);
      } catch (err) {
        console.error('Error deleting employee:', err);
        alert('Failed to delete employee.');
      }
    }
  };

  const filteredEmployees = employees.filter(e => 
    (e.employeeName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (e.employeeNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (e.department || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
    (e.site || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* HEADER & TOP CONTROLS */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-900" />
            Employee Leave Directory
          </h2>
          <p className="text-xs text-slate-500">
            Maintain employee records and their leave balances for quick form auto-filling.
          </p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center gap-2 bg-brand-900 hover:bg-brand-800 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-md transition-all shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add New Employee
        </button>
      </div>

      {/* SEARCH BAR */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
        <input
          type="text"
          placeholder="Search employees by name, number, department or site..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-white border border-slate-200 rounded-2xl pl-10 pr-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-900 shadow-sm"
        />
      </div>

      {/* EMPLOYEE LIST TABLE / GRID */}
      {filteredEmployees.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Users className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-700 text-lg">No Employees Registered</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Click "Add New Employee" to build your company staff directory.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  <th className="p-4">Employee</th>
                  <th className="p-4">Emp #</th>
                  <th className="p-4">Dept / Site</th>
                  <th className="p-4">Designation</th>
                  <th className="p-4 text-center">Entitlement</th>
                  <th className="p-4 text-center">B/F</th>
                  <th className="p-4 text-center">Taken</th>
                  <th className="p-4 text-center">Balance</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp) => {
                  const ent = emp.leaveEntitlement ?? 14;
                  const bf = emp.balanceBF ?? 0;
                  const tk = emp.cumulativeLeaveTaken ?? 0;
                  const bal = (ent + bf) - tk;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-4 font-bold text-slate-900">
                        <div>{emp.employeeName}</div>
                        <div className="text-xs text-slate-400 font-normal">{emp.contactNumber || 'No Phone'}</div>
                      </td>
                      <td className="p-4 font-mono text-xs font-semibold text-slate-700">
                        {emp.employeeNumber || '-'}
                      </td>
                      <td className="p-4 text-slate-700 font-medium">
                        {emp.department} {emp.site ? `(${emp.site})` : ''}
                      </td>
                      <td className="p-4 text-slate-700 font-medium">
                        {emp.designation || '-'}
                      </td>
                      <td className="p-4 text-center font-bold text-slate-800">{ent}</td>
                      <td className="p-4 text-center font-bold text-slate-800">{bf}</td>
                      <td className="p-4 text-center font-bold text-amber-700">{tk}</td>
                      <td className="p-4 text-center font-extrabold text-emerald-700">{Math.max(0, bal)}</td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {onSelectEmployeeForLeave && (
                            <button
                              onClick={() => onSelectEmployeeForLeave(emp)}
                              title="Create Leave Application"
                              className="px-2.5 py-1 bg-brand-50 text-brand-900 hover:bg-brand-900 hover:text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1 mr-2"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Apply
                            </button>
                          )}

                          <button
                            onClick={() => handleOpenEditModal(emp)}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 rounded-lg transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(emp.id, emp.employeeName)}
                            className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full p-6 space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-slate-900 text-lg">
                {editingEmp ? 'Edit Employee Record' : 'Add New Employee'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Name *</label>
                  <input
                    type="text"
                    required
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Number</label>
                  <input
                    type="text"
                    value={empNum}
                    onChange={(e) => setEmpNum(e.target.value)}
                    placeholder="e.g. B01065"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
                  <input
                    type="text"
                    value={dept}
                    onChange={(e) => setDept(e.target.value)}
                    placeholder="e.g. Cleaning / Facilities"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Site</label>
                  <input
                    type="text"
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                    placeholder="e.g. MKs"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Designation</label>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Cleanliness Operator"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">NRIC / Passport No.</label>
                  <input
                    type="text"
                    value={nricPassport}
                    onChange={(e) => setNricPassport(e.target.value)}
                    placeholder="e.g. A 03082100"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Contact Number</label>
                  <input
                    type="text"
                    value={contactNum}
                    onChange={(e) => setContactNum(e.target.value)}
                    placeholder="e.g. 0179601621"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Date Joined</label>
                  <input
                    type="text"
                    value={dateJoined}
                    onChange={(e) => setDateJoined(e.target.value)}
                    placeholder="e.g. 15-01-2024"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
                  />
                </div>
              </div>

              {/* LEAVE ENTITLEMENTS */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700">
                  Leave Balance Defaults
                </h4>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">Entitlement (Days)</label>
                    <input
                      type="number"
                      value={entitlement}
                      onChange={(e) => setEntitlement(parseFloat(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">Balance B/F</label>
                    <input
                      type="number"
                      value={balanceBF}
                      onChange={(e) => setBalanceBF(parseFloat(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">Cumulative Taken</label>
                    <input
                      type="number"
                      value={taken}
                      onChange={(e) => setTaken(parseFloat(e.target.value) || 0)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t pt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 text-sm font-semibold rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-brand-900 text-white text-sm font-bold rounded-xl hover:bg-brand-800 shadow-md disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
