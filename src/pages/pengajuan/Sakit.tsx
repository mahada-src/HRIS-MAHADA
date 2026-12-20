import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/Table';
import { supabase } from '../../lib/supabase';
import { Employee } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { Plus, X, Check, XCircle, Trash2 } from 'lucide-react';
import { YEAR_OPTIONS, getDatesInRange, upsertAttendanceStatus, findDuplicateRangeRequest } from '../../lib/requestHelpers';

export default function PengajuanSakit() {
  const [data, setData] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  
  // Filters
  const [filterMonth, setFilterMonth] = useState((new Date().getMonth() + 1).toString().padStart(2, '0'));
  const [filterYear, setFilterYear] = useState(new Date().getFullYear().toString());
  const [searchName, setSearchName] = useState('');
  
  // Form State
  const [employeeId, setEmployeeId] = useState('');
  const { employee: currentEmployee } = useAuth();
  const isAdmin = currentEmployee?.role === 'HR' || currentEmployee?.role === 'Super Admin' || currentEmployee?.role === 'Ass Super Admin';
  const role = currentEmployee?.role || 'Karyawan';
  const isManager = role === 'Manager';
  const isKaryawan = role === 'Karyawan';

  useEffect(() => {
    if (currentEmployee && !isAdmin) {
      setEmployeeId(currentEmployee.id);
    }
  }, [currentEmployee, isAdmin]);
  const [start_date, setStart_date] = useState('');
  const [end_date, setEnd_date] = useState('');
  const [reason, setReason] = useState('');
  const [medical_certificate_url, setMedical_certificate_url] = useState('');

  useEffect(() => {
    if (currentEmployee) {
      fetchData();
      fetchEmployees();
    }
  }, [currentEmployee]);

  const fetchEmployees = async () => {
    let query = supabase.from('employees').select('id, full_name, employee_code, department_id').neq('status_karyawan', 'Resign').neq('status_karyawan', 'PHK').neq('status_karyawan', 'Inactive').order('full_name');
    if (isKaryawan) {
      query = query.eq('id', currentEmployee?.id);
    } else if (isManager) {
      query = query.eq('department_id', currentEmployee?.department_id);
    }
    const { data } = await query;
    if (data) setEmployees(data);
  };

  const fetchData = async () => {
    setLoading(true);
    let query = supabase
      .from('sick_requests')
      .select('*, employees!inner(full_name, employee_code, department_id)')
      .order('created_at', { ascending: false });
      
    if (isKaryawan) {
      query = query.eq('employee_id', currentEmployee?.id);
    } else if (isManager) {
      query = query.eq('employees.department_id', currentEmployee?.department_id);
    }

    const { data, error } = await query;
      
    if (data) setData(data);
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!employeeId) return alert('Pilih karyawan');
    if (end_date < start_date) return alert('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');

    setIsSubmitting(true);
    try {
      const duplicate = await findDuplicateRangeRequest('sick_requests', employeeId, start_date, end_date);
      if (duplicate) {
        alert(`Pengajuan sakit untuk karyawan pada rentang tanggal tersebut sudah ada (Status: ${duplicate.status}).`);
        return;
      }

      const { error } = await supabase.from('sick_requests').insert([{
        employee_id: employeeId,
        status: 'Menunggu Persetujuan',
        start_date,
        end_date,
        reason,
        medical_certificate_url
      }]);

      if (!error) {
        setShowForm(false);
        setEmployeeId(isAdmin ? '' : (currentEmployee?.id || ''));
        setStart_date('');
        setEnd_date('');
        setReason('');
        setMedical_certificate_url('');
        fetchData();
      } else {
        alert('Gagal menyimpan data: ' + error.message);
        console.error(error);
      }
    } catch (err: any) {
      alert('Terjadi kesalahan saat memeriksa/menyimpan data: ' + (err?.message || err));
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: string, empId: string, startDate: string, endDate: string) => {
    if (processingId === id) return;
    setProcessingId(id);
    try {
      const { error } = await supabase.from('sick_requests').update({ status: newStatus }).eq('id', id);
      if (!error) {
        if (newStatus === 'Disetujui') {
          const dates = getDatesInRange(startDate, endDate);
          for (const currentDateStr of dates) {
            await upsertAttendanceStatus(empId, currentDateStr, 'Sakit');
          }
        }
        fetchData();
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = async (id: string, empId: string, startDate: string, endDate: string) => {
    if (processingId === id) return;
    if (!window.confirm('Yakin ingin menghapus pengajuan ini?')) return;

    setProcessingId(id);
    try {
      const { error } = await supabase.from('sick_requests').delete().eq('id', id);
      if (!error) {
        const dates = getDatesInRange(startDate, endDate);
        for (const currentDateStr of dates) {
          await supabase.from('attendance').delete().eq('employee_id', empId).eq('date', currentDateStr);
        }
        fetchData();
      } else {
        alert('Gagal menghapus pengajuan');
      }
    } finally {
      setProcessingId(null);
    }
  };

  const filteredData = data.filter(item => {
    const matchName = item.employees?.full_name?.toLowerCase().includes(searchName.toLowerCase());
    
    const m = parseInt(filterMonth);
    const y = parseInt(filterYear);
    
    let prevMonth = m - 1;
    let prevYear = y;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear -= 1;
    }
    
    const startDateStr = `${prevYear}-${prevMonth.toString().padStart(2, '0')}-21`;
    const endDateStr = `${y}-${m.toString().padStart(2, '0')}-20`;
    
    const dateField = item.date || item.start_date;
    const isWithinPeriod = dateField >= startDateStr && dateField <= endDateStr;

    return matchName && isWithinPeriod;
  }).sort((a, b) => {
    const dateA = new Date(a.date || a.start_date || 0).getTime();
    const dateB = new Date(b.date || b.start_date || 0).getTime();
    return dateB - dateA;
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-800">Pengajuan Sakit</h1>
          <p className="text-sm text-slate-500">Kelola pengajuan izin sakit dan lampiran surat dokter.</p>
        </div>
        <Button onClick={() => setShowForm(!showForm)}>
          {showForm ? <><X className="w-4 h-4 mr-2" /> Batal</> : <><Plus className="w-4 h-4 mr-2" /> Tambah Pengajuan</>}
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 justify-between bg-white p-4 rounded-xl shadow-sm border border-slate-100">
        <div className="flex flex-col sm:flex-row gap-2">
          <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500">
            {Array.from({ length: 12 }, (_, i) => {
              const month = (i + 1).toString().padStart(2, '0');
              return <option key={month} value={month}>{new Date(0, i).toLocaleString('id-ID', { month: 'long' })}</option>;
            })}
          </select>
          <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500">
            {YEAR_OPTIONS.map(year => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
          <input type="text" placeholder="Cari Nama Karyawan..." value={searchName} onChange={(e) => setSearchName(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 min-w-[200px]" />
        </div>
        <div className="bg-emerald-50 text-emerald-800 px-4 py-2 rounded-lg font-semibold text-sm flex items-center border border-emerald-100">
          Total Pengajuan: {filteredData.length}
        </div>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Form Pengajuan Sakit</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Karyawan</label>
                {!isKaryawan ? (
                  <select 
                    required
                    value={employeeId} 
                    onChange={e => setEmployeeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="">-- Pilih Karyawan --</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.employee_code} - {emp.full_name}</option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600">
                    {currentEmployee?.full_name} ({currentEmployee?.employee_code})
                  </div>
                )}
              </div>
              
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Tanggal Mulai</label>
                <input required type="date" value={start_date} onChange={e => setStart_date(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20" />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Tanggal Selesai</label>
                <input required type="date" value={end_date} onChange={e => setEnd_date(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20" />
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Alasan / Gejala</label>
                <textarea required rows={3} value={reason} onChange={e => setReason(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"></textarea>
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Konfirmasi surat sakit Leader</label>
                <select required value={medical_certificate_url} onChange={e => setMedical_certificate_url(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20">
                  <option value="">-- Pilih Konfirmasi --</option>
                  <option value="Dengan Surat Sakit">Dengan Surat Sakit</option>
                  <option value="Tanpa Surat Sakit">Tanpa Surat Sakit</option>
                </select>
              </div>
              

              <Button type="submit" disabled={isSubmitting} className="w-full mt-4 bg-emerald-600 hover:bg-emerald-700 text-white">
                {isSubmitting ? 'Mengirim...' : 'Kirim Pengajuan'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No. Ref</TableHead>
                <TableHead>Karyawan</TableHead>
                <TableHead>Mulai</TableHead>
                <TableHead>Selesai</TableHead>
                <TableHead>Alasan</TableHead>
                <TableHead>Surat Sakit</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-slate-500">Memuat data...</TableCell></TableRow>
              ) : filteredData.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8 text-slate-500">Belum ada pengajuan.</TableCell></TableRow>
              ) : (
                filteredData.map(item => (
                  <TableRow key={item.id}>
                    <TableCell className="font-mono text-xs">REQ-{item.id.substring(0,6).toUpperCase()}</TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-800">{item.employees?.full_name}</div>
                      <div className="text-xs text-slate-500">{item.employees?.employee_code}</div>
                    </TableCell>
                    
                    <TableCell>
                      {new Date(item.start_date).toLocaleDateString('id-ID')}
                    </TableCell>
                    
                    <TableCell>
                      {new Date(item.end_date).toLocaleDateString('id-ID')}
                    </TableCell>
                    
                    <TableCell>
                      {item.reason}
                    </TableCell>

                    <TableCell>
                      {item.medical_certificate_url || '-'}
                    </TableCell>
                    
                    <TableCell>
                      <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${
                        item.status === 'Disetujui' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/10' :
                        item.status === 'Ditolak' ? 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/10' :
                        'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/10'
                      }`}>
                        {item.status}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {item.status === 'Menunggu Persetujuan' && (isAdmin || isManager) && (
                          <>
                            <Button size="sm" variant="outline" disabled={processingId === item.id} className="text-emerald-600 hover:text-emerald-700 border-emerald-200" onClick={() => handleUpdateStatus(item.id, 'Disetujui', item.employee_id, item.start_date, item.end_date)}><Check className="w-4 h-4" /></Button>
                            <Button size="sm" variant="outline" disabled={processingId === item.id} className="text-red-600 hover:text-red-700 border-red-200" onClick={() => handleUpdateStatus(item.id, 'Ditolak', item.employee_id, item.start_date, item.end_date)}><XCircle className="w-4 h-4" /></Button>
                          </>
                        )}
                        {isAdmin && (
                          <Button size="sm" variant="outline" disabled={processingId === item.id} className="text-pink-600 hover:text-pink-700 border-pink-200 hover:bg-pink-50" onClick={() => handleDelete(item.id, item.employee_id, item.start_date, item.end_date)}><Trash2 className="w-4 h-4" /></Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
