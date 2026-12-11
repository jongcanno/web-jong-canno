import React, { useEffect, useState } from 'react';
import {
  Printer,
  CheckCircle2,
  AlertTriangle,
  Award,
  BookOpen,
  CalendarDays,
  FileText,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import {
  AcademicYear,
  AuthUser,
  SchoolSettings,
  Semester,
} from '../types/academic';
import { apiFetch } from '../lib/api';
import { formatScoreId } from '../lib/grading';
import { downloadRaporPdf } from '../lib/exporters';
import { useToast } from './ToastContext';
import { SchoolLogo } from './SchoolLogo';

export function StudentPortalView({
  user,
  school,
  academicYears,
  semesters,
}: {
  user: AuthUser;
  school: SchoolSettings;
  academicYears: AcademicYear[];
  semesters: Semester[];
}) {
  const { notify } = useToast();
  const [yearId, setYearId] = useState(school.activeAcademicYearId);
  const [semesterId, setSemesterId] = useState(school.activeSemesterId);
  const [rapor, setRapor] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<any>(
      `/api/student/my-rapor?semesterId=${encodeURIComponent(semesterId)}&academicYearId=${encodeURIComponent(yearId)}`
    )
      .then((data) => {
        if (active) setRapor(data);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Gagal memuat data rapor Anda.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [yearId, semesterId]);

  const handleDownloadPdf = async () => {
    if (!rapor) return;
    setDownloading(true);
    try {
      await downloadRaporPdf(rapor);
      notify('success', 'Rapor PDF (Format F4) berhasil diunduh');
    } catch (err: any) {
      notify('error', 'Gagal mengunduh rapor PDF', err?.message);
    } finally {
      setDownloading(false);
    }
  };

  const completedCount = rapor
    ? rapor.subjects.filter((s: any) => s.finalScore !== null).length
    : 0;
  const totalSubjects = rapor ? rapor.subjects.length : 0;

  return (
    <div className="space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B1F3A]">
            E-Rapor Digital Murid — {user.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Lihat hasil belajar, deskripsi capaian pembelajaran, kehadiran, ekstrakurikuler, prestasi, dan unduh rapor PDF resmi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={yearId}
            onChange={(e) => {
              const nextYear = e.target.value;
              setYearId(nextYear);
              const firstSem = semesters.find((s) => s.academicYearId === nextYear);
              if (firstSem) setSemesterId(firstSem.id);
            }}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                TA {y.name}
              </option>
            ))}
          </select>
          <select
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            {semesters
              .filter((s) => s.academicYearId === yearId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  Semester {s.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={!rapor || downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C4E] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {downloading ? 'Menyiapkan PDF...' : 'Unduh Rapor PDF (F4)'}
          </button>
        </div>
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          Memuat laporan hasil belajar Anda...
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-xs text-red-800">
          {error}
        </div>
      )}

      {!loading && !error && rapor && (
        <>
          {/* Identity Banner & KPI Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3.5">
                <SchoolLogo src={rapor.school.logoUrl} size="md" />
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">{rapor.student.fullName}</h2>
                  <p className="text-xs text-slate-500 font-mono">
                    NIS: {rapor.student.nis || '—'} · NISN: {rapor.student.nisn || '—'} · Kelas{' '}
                    <span className="font-sans font-semibold text-[#0B1F3A]">
                      {rapor.classRoom.name}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Wali Kelas: {rapor.classRoom.homeroomTeacherName || '—'}
                  </p>
                </div>
              </div>
              <div className="text-xs">
                {rapor.summary.principalApproved ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-semibold">
                    <ShieldCheck className="w-4 h-4" />
                    Disahkan Kepala Sekolah
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg font-medium">
                    <AlertTriangle className="w-4 h-4" />
                    Menunggu Pengesahan Kepala Sekolah
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-[#0B1F3A]" />
                  Rata-rata Nilai
                </p>
                <p className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-1">
                  {formatScoreId(rapor.summary.averageScore)}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  Mapel Dinilai
                </p>
                <p className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-1">
                  {completedCount}/{totalSubjects}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-700" />
                  Ketidakhadiran (S/I/A)
                </p>
                <p className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-1">
                  {rapor.homeroomNote?.attendanceSick || 0} / {rapor.homeroomNote?.attendancePermit || 0} /{' '}
                  {rapor.homeroomNote?.attendanceAbsent || 0}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-[#966B0B]" />
                  Ekskul & Prestasi
                </p>
                <p className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-1">
                  {(rapor.extracurriculars?.length || 0) + (rapor.achievements?.length || 0)}
                </p>
              </div>
            </div>
          </div>

          {/* Academic Grades & CP Descriptions */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#C69214]" />
                Nilai & Deskripsi Capaian Pembelajaran
              </h3>
              <span className="text-[11px] text-slate-500">
                Semester {rapor.semester.name} · TA {rapor.academicYear.name}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#0B1F3A] text-white text-left">
                    <th className="py-2.5 px-3 w-10 text-center">No</th>
                    <th className="py-2.5 px-4">Mata Pelajaran</th>
                    <th className="py-2.5 px-3 text-center w-16">KKTP</th>
                    <th className="py-2.5 px-3 text-center w-20">Nilai Akhir</th>
                    <th className="py-2.5 px-3 text-center w-28">Predikat</th>
                    <th className="py-2.5 px-4">Deskripsi Capaian Pembelajaran</th>
                  </tr>
                </thead>
                <tbody>
                  {rapor.subjects.map((s: any, idx: number) => (
                    <tr key={s.subjectId} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-3 px-3 text-center font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0B1F3A]">{s.subjectName}</div>
                        <div className="text-[11px] text-slate-500">{s.teacherName}</div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums">{s.kktp}</td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-[#0B1F3A] tabular-nums">
                        {formatScoreId(s.finalScore)}
                      </td>
                      <td className="py-3 px-3 text-center text-slate-700">{s.predicate}</td>
                      <td className="py-3 px-4 text-slate-700 leading-relaxed">
                        {s.isApproved ? (
                          s.description
                        ) : s.draftDescription ? (
                          <span>
                            {s.draftDescription}{' '}
                            <em className="text-amber-700">(Menunggu persetujuan guru)</em>
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">
                            Deskripsi capaian pembelajaran belum diterbitkan.
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Extracurriculars, Achievements & Homeroom Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C69214]" />
                Kegiatan Ekstrakurikuler
              </h3>
              {!rapor.extracurriculars || rapor.extracurriculars.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Belum ada data kegiatan ekstrakurikuler.</p>
              ) : (
                <div className="space-y-2">
                  {rapor.extracurriculars.map((e: any) => (
                    <div key={e.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1F3A]">{e.activityName}</span>
                        <span className="font-mono font-semibold text-emerald-700">{e.grade}</span>
                      </div>
                      {e.coachName && (
                        <p className="text-[11px] text-slate-500 mt-0.5">Pembina: {e.coachName}</p>
                      )}
                      {e.description && (
                        <p className="text-slate-700 mt-1 leading-relaxed">{e.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#C69214]" />
                Prestasi Akademik & Non-Akademik
              </h3>
              {!rapor.achievements || rapor.achievements.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Belum ada catatan prestasi pada semester ini.</p>
              ) : (
                <div className="space-y-2">
                  {rapor.achievements.map((a: any) => (
                    <div key={a.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1F3A]">{a.title}</span>
                        <span className="text-[11px] font-medium text-[#966B0B]">
                          {a.category === 'AKADEMIK' ? 'Akademik' : 'Non-Akademik'} · {a.level}
                        </span>
                      </div>
                      {a.description && (
                        <p className="text-slate-700 mt-1 leading-relaxed">{a.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Homeroom Note & Promotion Decision */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#0B1F3A]">Catatan Wali Kelas & Keputusan</h3>
            <p className="text-slate-700 leading-relaxed">
              {rapor.homeroomNote?.note ||
                'Terus pertahankan semangat belajar, kedisiplinan, serta karakter yang baik di lingkungan sekolah.'}
            </p>
            {rapor.homeroomNote?.promotionDecision && (
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500">Keputusan Kenaikan / Kelulusan: </span>
                <strong className="text-[#0B1F3A]">{rapor.homeroomNote.promotionDecision}</strong>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
