import React, { useState, useEffect, useMemo } from 'react';
import { Download, Filter, Search, Calendar as CalendarIcon, Plus, X, Edit2 } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/Table';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/AuthContext';
import { YEAR_OPTIONS, getDatesInRange } from '../lib/requestHelpers';

export default function RekapAbsensi() {
  const { employee: currentUser } = useAuth();
  const role = currentUser?.role || 'Karyawan';
  const isManagerOrKaryawan = role === 'Manager' || role === 'Karyawan';
  const [employees, setEmployees] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [workingDays, setWorkingDays] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [departments, setDepartments] = useState<any[]>([]);
  
  // Filters
  const [month, setMonth] = useState((new Date().getMonth() + 1).toString());
  const [year, setYear] = useState(new Date().getFullYear().toString());
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('all');

  // Form State
  const [showModal, setShowModal] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [formEmployee, setFormEmployee] = useState('all');
  const [formMonth, setFormMonth] = useState(month);
  const [formYear, setFormYear] = useState(year);
  const [formDays, setFormDays] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openAddModal = () => {
    setIsEditMode(false);
    setFormEmployee('all');
    setFormMonth(month);
    setFormYear(year);
    setFormDays('');
    setShowModal(true);
  };

  const openEditModal = (row: any) => {
    setIsEditMode(true);
    setFormEmployee(row.id);
    setFormMonth(month);
    setFormYear(year);
    setFormDays((row.jmlHariKerja ?? 0).toString());
    setShowModal(true);
  };

  useEffect(() => {
    fetchData();
  }, [month, year]);

  const fetchData = async () => {
    setLoading(true);
    
    // Fetch Employees
    let empQuery = supabase.from('employees').select('id, full_name, employee_code, department_id').neq('status_karyawan', 'Resign').neq('status_karyawan', 'PHK').neq('status_karyawan', 'Inactive').order('employee_code', { ascending: false });
    if (role === 'Karyawan') {
      empQuery = empQuery.eq('id', currentUser?.id);
    } else if (role === 'Manager') {
      empQuery = empQuery.eq('department_id', currentUser?.department_id);
    }
    const { data: empData } = await empQuery;
    if (empData) setEmployees(empData);

    if (!isManagerOrKaryawan) {
      const { data: deptData } = await supabase.from('departments').select('id, name').order('name');
      if (deptData) setDepartments(deptData);
    }
    
    // Calculate period: 21st of prev month to 20th of current month
    const m = parseInt(month);
    const y = parseInt(year);
    
    let prevMonth = m - 1;
    let prevYear = y;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear -= 1;
    }
    
    const startDate = `${prevYear}-${prevMonth.toString().padStart(2, '0')}-21`;
    const endDate = `${y}-${m.toString().padStart(2, '0')}-20`;

    // Fetch Attendance from the 7 request tables
    const queries = [
      supabase.from('sick_requests').select('employee_id, start_date, end_date').eq('status', 'Disetujui').lte('start_date', endDate).gte('end_date', startDate),
      supabase.from('leave_requests').select('employee_id, start_date, end_date').eq('status', 'Disetujui').lte('start_date', endDate).gte('end_date', startDate),
      supabase.from('wfh_requests').select('employee_id, date').eq('status', 'Disetujui').gte('date', startDate).lte('date', endDate),
      supabase.from('late_requests').select('employee_id, date').eq('status', 'Disetujui').gte('date', startDate).lte('date', endDate),
      supabase.from('permission_requests').select('employee_id, date').eq('status', 'Disetujui').gte('date', startDate).lte('date', endDate),
      supabase.from('half_day_requests').select('employee_id, date').eq('status', 'Disetujui').gte('date', startDate).lte('date', endDate),
      supabase.from('one_third_day_requests').select('employee_id, date').eq('status', 'Disetujui').gte('date', startDate).lte('date', endDate)
    ];

    const results = await Promise.all(queries);
    const [sickRes, leaveRes, wfhRes, lateRes, permRes, halfRes, thirdRes] = results;

    const mergedAttendances: any[] = [];
    const seenKeys = new Set<string>();
    const addAttendance = (employee_id: string, status: string, date: string) => {
      const key = `${employee_id}_${status}_${date}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        mergedAttendances.push({ employee_id, status, date });
      }
    };

    if (sickRes.data) {
      sickRes.data.forEach(item => {
        const dates = getDatesInRange(item.start_date, item.end_date);
        dates.forEach(d => {
          if (d >= startDate && d <= endDate) {
            addAttendance(item.employee_id, 'Sakit', d);
          }
        });
      });
    }

    if (leaveRes.data) {
      leaveRes.data.forEach(item => {
        const dates = getDatesInRange(item.start_date, item.end_date);
        dates.forEach(d => {
          if (d >= startDate && d <= endDate) {
            addAttendance(item.employee_id, 'Cuti', d);
          }
        });
      });
    }

    if (wfhRes.data) wfhRes.data.forEach(item => addAttendance(item.employee_id, 'WFH', item.date));
    if (lateRes.data) lateRes.data.forEach(item => addAttendance(item.employee_id, 'Telat', item.date));
    if (permRes.data) permRes.data.forEach(item => addAttendance(item.employee_id, 'Izin', item.date));
    if (halfRes.data) halfRes.data.forEach(item => addAttendance(item.employee_id, 'Setengah Hari', item.date));
    if (thirdRes.data) thirdRes.data.forEach(item => addAttendance(item.employee_id, 'Izin 1/3 Hari', item.date));

    setAttendances(mergedAttendances);

    // Fetch Working Days
    const { data: wdData } = await supabase
      .from('working_days')
      .select('employee_id, working_days_count')
      .eq('period_month', month.padStart(2, '0'))
      .eq('period_year', year);
    if (wdData) setWorkingDays(wdData);

    setLoading(false);
  };

  const handleAddWorkingDays = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (formDays === '') return alert("Isi jumlah hari kerja");
    setIsSubmitting(true);
    
    let inserts = [];
    if (formEmployee === 'all') {
      inserts = employees.map(emp => ({
        employee_id: emp.id,
        period_month: formMonth.padStart(2, '0'),
        period_year: formYear,
        working_days_count: parseInt(formDays)
      }));
    } else {
      inserts = [{
        employee_id: formEmployee,
        period_month: formMonth.padStart(2, '0'),
        period_year: formYear,
        working_days_count: parseInt(formDays)
      }];
    }

    const { error } = await supabase.from('working_days').upsert(inserts, { onConflict: 'employee_id, period_month, period_year' });
    
    setIsSubmitting(false);
    if (!error) {
      setShowModal(false);
      setFormDays('');
      fetchData();
    } else {
      alert("Gagal menyimpan data: " + error.message);
    }
  };

  const summaryData = useMemo(() => {
    if (!employees.length) return [];

    return employees.map(emp => {
      // Find working days
      const wd = workingDays.find(w => w.employee_id === emp.id);
      const jmlHariKerja = wd ? wd.working_days_count : 0;

      // Filter attendance
      const empAtt = attendances.filter(a => a.employee_id === emp.id);
      
      let telat = 0, wfh = 0, sakit = 0, izin = 0, izinSetengah = 0, cuti = 0, izinSepertiga = 0;
      
      empAtt.forEach(a => {
        if (a.status === 'Telat') telat++;
        if (a.status === 'WFH') wfh++;
        if (a.status === 'Sakit') sakit++;
        if (a.status === 'Izin') izin++;
        if (a.status === 'Setengah Hari') izinSetengah++;
        if (a.status === 'Izin 1/3 Hari') izinSepertiga++;
        if (a.status === 'Cuti') cuti++;
      });

      // Based on formula: Hadir = Jml Hari Kerja - (Sakit + Izin Full)
      const totalAbsence = sakit + izin;
      const hadir = Math.max(0, jmlHariKerja - totalAbsence);

      return {
        ...emp,
        jmlHariKerja,
        hadir,
        telat,
        wfh,
        sakit,
        izin,
        izinSetengah,
        izinSepertiga,
        cuti
      };
    }).filter(emp => {
      const matchSearch = emp.full_name.toLowerCase().includes(search.toLowerCase()) || 
                          emp.employee_code.toLowerCase().includes(search.toLowerCase());
      const matchDept = filterDept === 'all' || emp.department_id === filterDept;
      return matchSearch && matchDept;
    });
  }, [employees, attendances, workingDays, search, filterDept]);

  const monthNames = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

  const handleDownload = () => {
    const headers = [
      'Karyawan', 
      'NIK',
      'Periode', 
      'Jml Hari Kerja', 
      'Hadir', 
      'Telat', 
      'WFH', 
      'Sakit', 
      'Izin Full', 
      'Izin 1/2', 
      'Izin 1/3', 
      'Cuti'
    ];
    
    const periodeStr = `21 ${monthNames[parseInt(month) === 1 ? 11 : parseInt(month)-2]} - 20 ${monthNames[parseInt(month)-1]}`;

    const csvData = summaryData.map(row => [
      `"${row.full_name || 'Unknown'}"`,
      `"${row.employee_code}"`,
      `"${periodeStr}"`,
      row.jmlHariKerja,
      row.hadir,
      row.telat,
      row.wfh,
      row.sakit,
      row.izin,
      row.izinSetengah,
      row.izinSepertiga,
      row.cuti
    ]);

    const csvContent = [headers.join(','), ...csvData.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    
    link.download = `Rekap_Absensi_${monthNames[parseInt(month)-1]}_${year}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col h-full space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-emerald-800">Rekap Absensi Bulanan</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="bg-white border-slate-200 text-slate-700">
            Total Semua Akumulasi
          </Button>
          <Button variant="outline" size="sm" className="bg-white border-slate-200 text-slate-700" onClick={handleDownload}>
            <Download className="mr-2 h-4 w-4 text-emerald-600" />
            Download
          </Button>
          {!isManagerOrKaryawan && (
            <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800 text-white" onClick={openAddModal}>
              <Plus className="mr-2 h-4 w-4" /> Tambah Hari Kerja
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4">
        <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-sm w-full lg:w-auto">
          <CalendarIcon className="h-4 w-4 text-emerald-600 ml-2" />
          <select 
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="bg-transparent text-sm font-medium border-none focus:ring-0 cursor-pointer text-slate-700"
          >
            {monthNames.map((m, i) => (
              <option key={i+1} value={(i+1).toString()}>{m}</option>
            ))}
          </select>
          <select 
            value={year}
            onChange={e => setYear(e.target.value)}
            className="bg-transparent text-sm font-medium border-none focus:ring-0 cursor-pointer text-slate-700"
          >
            {YEAR_OPTIONS.map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        
        {!isManagerOrKaryawan && departments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-sm w-full lg:w-auto">
            <select
              value={filterDept}
              onChange={e => setFilterDept(e.target.value)}
              className="bg-transparent text-sm font-medium border-none focus:ring-0 cursor-pointer text-slate-700 w-full"
            >
              <option value="all">Semua Departemen</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="relative flex-1 lg:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama/NIK..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-4 text-sm transition-all focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
        </div>
      </div>

      <Card className="border-0 shadow-sm rounded-xl overflow-hidden bg-white">
        <div className="overflow-auto max-h-[600px]">
          <Table className="w-full text-sm text-left whitespace-nowrap">
            <TableHeader className="bg-[#cbf5e6] sticky top-0 z-10">
              <TableRow className="border-b-0 hover:bg-[#cbf5e6]">
                <TableHead className="px-4 py-3 font-bold text-emerald-800 uppercase text-[10px]">KARYAWAN</TableHead>
                <TableHead className="px-4 py-3 font-bold text-emerald-800 uppercase text-[10px] text-center">PERIODE</TableHead>
                <TableHead className="px-4 py-3 font-bold text-emerald-800 uppercase text-[10px] text-center">JML HARI KERJA</TableHead>
                <TableHead className="px-4 py-3 font-bold text-emerald-800 uppercase text-[10px] text-center">HADIR</TableHead>
                <TableHead className="px-4 py-3 font-bold text-amber-500 uppercase text-[10px] text-center">TELAT</TableHead>
                <TableHead className="px-4 py-3 font-bold text-emerald-600 uppercase text-[10px] text-center">WFH</TableHead>
                <TableHead className="px-4 py-3 font-bold text-red-500 uppercase text-[10px] text-center">SAKIT</TableHead>
                <TableHead className="px-4 py-3 font-bold text-blue-400 uppercase text-[10px] text-center">IZIN FULL</TableHead>
                <TableHead className="px-4 py-3 font-bold text-slate-500 uppercase text-[10px] text-center">IZIN 1/2</TableHead>
                <TableHead className="px-4 py-3 font-bold text-orange-500 uppercase text-[10px] text-center">IZIN 1/3</TableHead>
                <TableHead className="px-4 py-3 font-bold text-purple-500 uppercase text-[10px] text-center">CUTI</TableHead>
                {!isManagerOrKaryawan && (
                  <TableHead className="px-4 py-3 font-bold text-emerald-800 uppercase text-[10px] text-center">AKSI</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-slate-100">
              {loading ? (
                <TableRow>
                  <TableCell colSpan={isManagerOrKaryawan ? 11 : 12} className="text-center py-8 text-slate-500">Memuat data...</TableCell>
                </TableRow>
              ) : summaryData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isManagerOrKaryawan ? 11 : 12} className="text-center py-8 text-slate-500">Tidak ada data absensi.</TableCell>
                </TableRow>
              ) : (
                summaryData.map((row) => (
                  <TableRow key={row.id} className="hover:bg-slate-50/50">
                    <TableCell className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{row.full_name || 'Unknown'}</div>
                      <div className="text-xs text-slate-500">{row.employee_code}</div>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-center">
                      <div className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                        21 {monthNames[parseInt(month) === 1 ? 11 : parseInt(month)-2]} - 20 {monthNames[parseInt(month)-1]}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-slate-800">{row.jmlHariKerja}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-emerald-600">{row.hadir}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-amber-500">{row.telat}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-emerald-600">{row.wfh}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-red-500">{row.sakit}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-blue-400">{row.izin}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-slate-500">{row.izinSetengah}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-orange-500">{row.izinSepertiga}</TableCell>
                    <TableCell className="px-4 py-3 text-center font-bold text-purple-500">{row.cuti}</TableCell>
                    {!isManagerOrKaryawan && (
                      <TableCell className="px-4 py-3 text-center">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(row)}
                          className="h-7 px-2.5 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                        >
                          <Edit2 className="w-3.5 h-3.5 mr-1" />
                          Edit
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Modal Tambah / Edit Hari Kerja */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md border-0 shadow-lg bg-white">
            <CardHeader className="border-b border-slate-100 pb-4 flex flex-row justify-between items-center">
              <CardTitle className="text-lg font-bold text-slate-800">
                {isEditMode ? 'Edit Hari Kerja Karyawan' : 'Tambah Hari Kerja'}
              </CardTitle>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </CardHeader>
            <CardContent className="p-6">
              <form onSubmit={handleAddWorkingDays} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Karyawan</label>
                  <select 
                    value={formEmployee} 
                    onChange={e => setFormEmployee(e.target.value)}
                    disabled={isEditMode}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-white disabled:bg-slate-100 disabled:text-slate-700"
                  >
                    {!isEditMode && <option value="all">Semua Karyawan</option>}
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_code})</option>
                    ))}
                  </select>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-slate-700">Periode Bulan</label>
                    <select 
                      value={formMonth} 
                      onChange={e => setFormMonth(e.target.value)} 
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-white"
                    >
                      {monthNames.map((m, i) => (
                        <option key={i+1} value={(i+1).toString()}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-slate-700">Tahun</label>
                    <select 
                      value={formYear} 
                      onChange={e => setFormYear(e.target.value)} 
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 bg-white"
                    >
                      {YEAR_OPTIONS.map(y => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-semibold text-slate-700">Jumlah Hari Kerja</label>
                  <input 
                    type="number" 
                    required 
                    min="0"
                    value={formDays} 
                    onChange={e => setFormDays(e.target.value)} 
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    placeholder="Contoh: 22"
                  />
                </div>

                <div className="pt-4 flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Batal</Button>
                  <Button type="submit" disabled={isSubmitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                    {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
