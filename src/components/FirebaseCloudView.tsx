import React, { useEffect, useState } from 'react';
import {
  Cloud,
  RefreshCw,
  LogOut,
  CheckCircle2,
  Trash2,
  Plus,
  Database,
  BookOpenCheck,
  BarChart3,
  Archive,
  ShieldCheck,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AcademicYear,
  AuthUser,
  SchoolSettings,
  Semester,
} from '../types/academic';
import { apiFetch } from '../lib/api';
import {
  clampNumber,
  clampString,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  firestoreDb,
  handleFirestoreError,
  OperationType,
  sanitizeFirestoreId,
} from '../lib/firebase';
import { useFirebase } from './FirebaseContext';
import { useToast } from './ToastContext';

interface CloudJournalDoc {
  id: string;
  ownerUid: string;
  journalDate: string;
  className: string;
  subjectName: string;
  teacherName: string;
  topic: string;
  activities: string;
  presentCount: number;
  sickCount: number;
  permitCount: number;
  absentCount: number;
  notes: string;
  status: 'draft' | 'verified';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface CloudGradeSummaryDoc {
  id: string;
  ownerUid: string;
  academicYearName: string;
  semesterName: string;
  className: string;
  subjectName: string;
  teacherName: string;
  studentCount: number;
  gradedCount: number;
  completionPct: number;
  averageScore: number;
  passingPct: number;
  updatedAt?: Timestamp;
}

interface CloudBackupDoc {
  id: string;
  ownerUid: string;
  yearName: string;
  semesterName: string;
  studentCount: number;
  teacherCount: number;
  classCount: number;
  subjectCount: number;
  journalCount: number;
  gradeSummaryCount: number;
  notes: string;
  status: 'active' | 'archived';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface SchoolCloudSettingsDoc {
  schoolName: string;
  address: string;
  location: string;
  principalName: string;
  documentCity: string;
  activeYearName: string;
  activeSemesterName: string;
  updatedAt?: Timestamp;
}

function formatFirestoreTime(ts?: Timestamp): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Baru saja';
  return ts.toDate().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function FirebaseCloudView({
  user,
  school,
  activeYear,
  activeSemester,
}: {
  user: AuthUser;
  school: SchoolSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
}) {
  const { notify } = useToast();
  const {
    firebaseUser,
    authReady,
    firestoreConnected,
    isFirebaseAdmin,
    authBusy,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebase();

  const [activeTab, setActiveTab] = useState<'journals' | 'grades' | 'backups'>('journals');
  const [syncing, setSyncing] = useState(false);
  const [cloudSettings, setCloudSettings] = useState<SchoolCloudSettingsDoc | null>(null);
  const [cloudJournals, setCloudJournals] = useState<CloudJournalDoc[]>([]);
  const [cloudGrades, setCloudGrades] = useState<CloudGradeSummaryDoc[]>([]);
  const [cloudBackups, setCloudBackups] = useState<CloudBackupDoc[]>([]);
  const [showAddJournal, setShowAddJournal] = useState(false);
  const [syncNote, setSyncNote] = useState('');

  // Quick journal creation form state
  const [jDate, setJDate] = useState(todayIsoDate());
  const [jClass, setJClass] = useState('X-A');
  const [jSubject, setJSubject] = useState('Matematika');
  const [jTeacher, setJTeacher] = useState(user.fullName);
  const [jTopic, setJTopic] = useState('');
  const [jActivities, setJActivities] = useState('');
  const [jPresent, setJPresent] = useState(14);
  const [jSick, setJSick] = useState(0);
  const [jPermit, setJPermit] = useState(0);
  const [jAbsent, setJAbsent] = useState(0);
  const [jNotes, setJNotes] = useState('');
  const [savingJournal, setSavingJournal] = useState(false);

  const uid = firebaseUser?.uid || null;

  // Subscribe to bounded live Firestore collections strictly gated on authReady && uid
  useEffect(() => {
    if (!authReady || !uid) {
      setCloudSettings(null);
      setCloudJournals([]);
      setCloudGrades([]);
      setCloudBackups([]);
      return;
    }

    const settingsDocId = isFirebaseAdmin ? 'main' : sanitizeFirestoreId(uid, 'school');
    const settingsPath = `school_settings/${settingsDocId}`;
    const unsubSettings = onSnapshot(
      doc(firestoreDb, 'school_settings', settingsDocId),
      (snap) => {
        if (snap.exists()) {
          setCloudSettings(snap.data() as SchoolCloudSettingsDoc);
        } else {
          setCloudSettings(null);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, settingsPath);
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    const journalsQuery = query(
      collection(firestoreDb, 'cloud_journals'),
      where('ownerUid', '==', uid),
      limit(60)
    );
    const unsubJournals = onSnapshot(
      journalsQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CloudJournalDoc, 'id'>) }))
          .sort((a, b) => b.journalDate.localeCompare(a.journalDate));
        setCloudJournals(rows);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'cloud_journals');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    const gradesQuery = query(
      collection(firestoreDb, 'cloud_grades_summary'),
      where('ownerUid', '==', uid),
      limit(80)
    );
    const unsubGrades = onSnapshot(
      gradesQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CloudGradeSummaryDoc, 'id'>) }))
          .sort((a, b) => a.className.localeCompare(b.className) || a.subjectName.localeCompare(b.subjectName));
        setCloudGrades(rows);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'cloud_grades_summary');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    const backupsQuery = query(
      collection(firestoreDb, 'cloud_backups'),
      where('ownerUid', '==', uid),
      limit(30)
    );
    const unsubBackups = onSnapshot(
      backupsQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CloudBackupDoc, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() || 0;
            const tb = b.createdAt?.toMillis?.() || 0;
            return tb - ta;
          });
        setCloudBackups(rows);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'cloud_backups');
        } catch {
          // Logged by handleFirestoreError
        }
      }
    );

    return () => {
      unsubSettings();
      unsubJournals();
      unsubGrades();
      unsubBackups();
    };
  }, [authReady, uid, isFirebaseAdmin]);

  const handleGoogleConnect = async () => {
    try {
      const signedIn = await signInWithGoogle(user.role);
      notify(
        'success',
        'Firebase Google Auth terhubung',
        `Masuk sebagai ${signedIn.email || signedIn.displayName}`
      );
    } catch (err: any) {
      notify('error', 'Gagal masuk dengan Google', err?.message || 'Autentikasi dibatalkan.');
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutFirebase();
      notify('info', 'Sesi Firebase diputus');
    } catch (err: any) {
      notify('error', 'Gagal keluar dari Firebase', err?.message);
    }
  };

  const handleSyncSiakadToFirestore = async () => {
    if (!uid) {
      notify('warning', 'Masuk dengan akun Google terlebih dahulu');
      return;
    }
    setSyncing(true);
    try {
      const yearName = clampString(activeYear?.name || '2026/2027', 40, '2026/2027');
      const semesterName = clampString(activeSemester?.name || 'Ganjil', 40, 'Ganjil');

      const [dashRes, journalsRes, monitoringRes] = await Promise.all([
        apiFetch<any>('/api/dashboard'),
        apiFetch<{ journals: any[] }>('/api/journals'),
        apiFetch<{ items: any[] }>('/api/monitoring'),
      ]);

      // 1. Upsert school_settings
      const settingsDocId = isFirebaseAdmin ? 'main' : sanitizeFirestoreId(uid, 'school');
      const settingsRef = doc(firestoreDb, 'school_settings', settingsDocId);
      const settingsPath = `school_settings/${settingsDocId}`;
      const existingSettingsSnap = await getDoc(settingsRef).catch((err) =>
        handleFirestoreError(err, OperationType.GET, settingsPath)
      );

      const settingsFields = {
        schoolName: clampString(school.schoolName, 140, 'SMAS KRISTEN AMAHAI'),
        address: clampString(school.address, 240, 'Jalan Salaiku, Haruru'),
        location: clampString(school.location, 160, 'Haruru, Maluku Tengah, Maluku'),
        principalName: clampString(school.principalName, 140, ''),
        documentCity: clampString(school.documentCity, 80, 'Haruru'),
        activeYearName: yearName,
        activeSemesterName: semesterName,
        updatedAt: serverTimestamp(),
      };

      if (existingSettingsSnap.exists()) {
        await updateDoc(settingsRef, settingsFields).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, settingsPath)
        );
      } else {
        await setDoc(settingsRef, {
          ownerUid: uid,
          ...settingsFields,
          createdAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, settingsPath));
      }

      // 2. Sync up to 25 recent teaching journals
      const recentJournals = (journalsRes.journals || []).slice(0, 25);
      let syncedJournalsCount = 0;
      for (const j of recentJournals) {
        const docId = sanitizeFirestoreId(`jrn_${uid.slice(0, 8)}_${j.id}`, 'jrn');
        const jRef = doc(firestoreDb, 'cloud_journals', docId);
        const jPath = `cloud_journals/${docId}`;
        const existingSnap = await getDoc(jRef).catch((err) =>
          handleFirestoreError(err, OperationType.GET, jPath)
        );

        const safeDate =
          typeof j.journalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.journalDate)
            ? j.journalDate
            : todayIsoDate();

        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          if (existingData.status !== 'verified' || isFirebaseAdmin) {
            await updateDoc(jRef, {
              topic: clampString(j.topic || 'Pembelajaran Kelas', 300, 'Pembelajaran Kelas'),
              activities: clampString(j.activities || '', 1000),
              presentCount: clampNumber(j.presentCount, 0, 100),
              sickCount: clampNumber(j.sickCount, 0, 100),
              permitCount: clampNumber(j.permitCount, 0, 100),
              absentCount: clampNumber(j.absentCount, 0, 100),
              notes: clampString(j.notes || '', 500),
              status: existingData.status === 'verified' ? 'verified' : 'draft',
              updatedAt: serverTimestamp(),
            }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, jPath));
          }
        } else {
          await setDoc(jRef, {
            ownerUid: uid,
            journalDate: safeDate,
            className: clampString(j.className || 'X-A', 60, 'X-A'),
            subjectName: clampString(j.subjectName || 'Mata Pelajaran', 120, 'Mata Pelajaran'),
            teacherName: clampString(j.teacherName || 'Guru Mapel', 120, 'Guru Mapel'),
            topic: clampString(j.topic || 'Pembelajaran Kelas', 300, 'Pembelajaran Kelas'),
            activities: clampString(j.activities || '', 1000),
            presentCount: clampNumber(j.presentCount, 0, 100),
            sickCount: clampNumber(j.sickCount, 0, 100),
            permitCount: clampNumber(j.permitCount, 0, 100),
            absentCount: clampNumber(j.absentCount, 0, 100),
            notes: clampString(j.notes || '', 500),
            status: 'draft',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.CREATE, jPath));
        }
        syncedJournalsCount += 1;
      }

      // 3. Sync up to 30 class-subject grading summaries
      const classAvgMap = new Map<string, { averageScore: number; passingPct: number }>();
      for (const cs of dashRes?.classSummaries || []) {
        classAvgMap.set(cs.classId, {
          averageScore: clampNumber(cs.averageScore ?? 0, 0, 100),
          passingPct: clampNumber(cs.passingPct ?? 0, 0, 100),
        });
      }

      const monitoringItems = (monitoringRes.items || []).slice(0, 30);
      let syncedGradesCount = 0;
      for (const item of monitoringItems) {
        const docId = sanitizeFirestoreId(
          `grd_${uid.slice(0, 8)}_${item.classId}_${item.subjectId}`,
          'grd'
        );
        const gRef = doc(firestoreDb, 'cloud_grades_summary', docId);
        const gPath = `cloud_grades_summary/${docId}`;
        const existingSnap = await getDoc(gRef).catch((err) =>
          handleFirestoreError(err, OperationType.GET, gPath)
        );
        const clsPerf = classAvgMap.get(item.classId);

        const gradeUpdateFields = {
          academicYearName: yearName,
          semesterName,
          className: clampString(item.className, 60, 'Kelas'),
          subjectName: clampString(item.subjectName, 120, 'Mapel'),
          teacherName: clampString(item.teacherName, 120, 'Guru Mapel'),
          studentCount: clampNumber(item.studentCount, 0, 200),
          gradedCount: clampNumber(item.completeCount, 0, 200),
          completionPct: clampNumber(item.completionPct, 0, 100),
          averageScore: clsPerf?.averageScore ?? 0,
          passingPct: clsPerf?.passingPct ?? 0,
          updatedAt: serverTimestamp(),
        };

        if (existingSnap.exists()) {
          await updateDoc(gRef, gradeUpdateFields).catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, gPath)
          );
        } else {
          await setDoc(gRef, {
            ownerUid: uid,
            ...gradeUpdateFields,
            createdAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.CREATE, gPath));
        }
        syncedGradesCount += 1;
      }

      // 4. Record cloud_backups snapshot audit
      const backupId = sanitizeFirestoreId(`snap_${Date.now()}`, 'snap');
      const backupRef = doc(firestoreDb, 'cloud_backups', backupId);
      const backupPath = `cloud_backups/${backupId}`;
      await setDoc(backupRef, {
        ownerUid: uid,
        yearName,
        semesterName,
        studentCount: clampNumber(dashRes?.counts?.students ?? 0, 0, 5000),
        teacherCount: clampNumber(dashRes?.counts?.teachers ?? 0, 0, 500),
        classCount: clampNumber(dashRes?.counts?.classes ?? 0, 0, 200),
        subjectCount: clampNumber(dashRes?.counts?.subjects ?? 0, 0, 200),
        journalCount: clampNumber(syncedJournalsCount, 0, 10000),
        gradeSummaryCount: clampNumber(syncedGradesCount, 0, 10000),
        notes: clampString(
          syncNote || `Sinkronisasi SIAKAD (${yearName} ${semesterName}) oleh ${user.fullName}`,
          500
        ),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, backupPath));

      setSyncNote('');
      notify(
        'success',
        'Sinkronisasi Firebase Firestore berhasil',
        `${syncedJournalsCount} jurnal, ${syncedGradesCount} ringkasan nilai, dan 1 snapshot tersimpan di Cloud.`
      );
    } catch (err: any) {
      notify('error', 'Sinkronisasi Firestore gagal', err?.message || 'Periksa koneksi atau izin akun.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateDirectJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    if (!jTopic.trim()) {
      notify('warning', 'Materi / topik pembelajaran wajib diisi');
      return;
    }
    setSavingJournal(true);
    try {
      const docId = sanitizeFirestoreId(`jrn_manual_${Date.now()}`, 'jrn');
      const path = `cloud_journals/${docId}`;
      await setDoc(doc(firestoreDb, 'cloud_journals', docId), {
        ownerUid: uid,
        journalDate: /^\d{4}-\d{2}-\d{2}$/.test(jDate) ? jDate : todayIsoDate(),
        className: clampString(jClass, 60, 'X-A'),
        subjectName: clampString(jSubject, 120, 'Mata Pelajaran'),
        teacherName: clampString(jTeacher, 120, user.fullName),
        topic: clampString(jTopic, 300),
        activities: clampString(jActivities, 1000),
        presentCount: clampNumber(jPresent, 0, 100),
        sickCount: clampNumber(jSick, 0, 100),
        permitCount: clampNumber(jPermit, 0, 100),
        absentCount: clampNumber(jAbsent, 0, 100),
        notes: clampString(jNotes, 500),
        status: 'draft',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, path));

      setJTopic('');
      setJActivities('');
      setJNotes('');
      setShowAddJournal(false);
      notify('success', 'Jurnal berhasil disimpan ke Firestore');
    } catch (err: any) {
      notify('error', 'Gagal menyimpan jurnal ke Firestore', err?.message);
    } finally {
      setSavingJournal(false);
    }
  };

  const handleVerifyJournal = async (item: CloudJournalDoc) => {
    const path = `cloud_journals/${item.id}`;
    try {
      await updateDoc(doc(firestoreDb, 'cloud_journals', item.id), {
        status: 'verified',
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      notify('success', 'Jurnal ditandai terverifikasi di Firestore');
    } catch (err: any) {
      notify('error', 'Gagal memverifikasi jurnal', err?.message);
    }
  };

  const handleDeleteJournal = async (item: CloudJournalDoc) => {
    const path = `cloud_journals/${item.id}`;
    try {
      await deleteDoc(doc(firestoreDb, 'cloud_journals', item.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
      notify('info', 'Jurnal dihapus dari Firestore');
    } catch (err: any) {
      notify('error', 'Gagal menghapus jurnal', err?.message);
    }
  };

  const handleArchiveBackup = async (item: CloudBackupDoc) => {
    const path = `cloud_backups/${item.id}`;
    try {
      await updateDoc(doc(firestoreDb, 'cloud_backups', item.id), {
        status: 'archived',
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, path));
      notify('success', 'Snapshot diarsipkan');
    } catch (err: any) {
      notify('error', 'Gagal mengarsipkan snapshot', err?.message);
    }
  };

  const handleDeleteBackup = async (item: CloudBackupDoc) => {
    const path = `cloud_backups/${item.id}`;
    try {
      await deleteDoc(doc(firestoreDb, 'cloud_backups', item.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, path)
      );
      notify('info', 'Snapshot dihapus dari Firestore');
    } catch (err: any) {
      notify('error', 'Gagal menghapus snapshot', err?.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B1F3A]">
            Firebase Cloud & Sinkronisasi Firestore
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Penyimpanan cloud real-time untuk identitas sekolah, jurnal mengajar, ringkasan nilai, dan snapshot akademik lintas perangkat.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-500 bg-white border border-slate-200 rounded-lg px-3 py-2 self-start">
          Project: <span className="font-semibold text-[#0B1F3A]">{FIREBASE_PROJECT_ID}</span>
        </div>
      </div>

      {/* Auth & Connection Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0B1F3A] text-[#F3D58D] flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A]">
                Autentikasi Google & Koneksi Cloud Firestore
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {firebaseUser
                  ? `Terhubung sebagai ${firebaseUser.displayName || 'Pengguna'} (${firebaseUser.email})`
                  : 'Masuk dengan akun Google Anda untuk mengaktifkan sinkronisasi dan pemantauan data real-time di Firebase Firestore.'}
              </p>
              <p className="text-[11px] font-mono text-slate-400 mt-1">
                Database ID: {FIRESTORE_DATABASE_ID} ·{' '}
                {firestoreConnected === false
                  ? 'Offline — periksa konfigurasi Firebase'
                  : 'Server Firestore siap'}
              </p>
            </div>
          </div>

          {!firebaseUser ? (
            <button
              type="button"
              disabled={!authReady || authBusy}
              onClick={handleGoogleConnect}
              className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer self-start"
            >
              <svg viewBox="0 0 48 48" className="w-4 h-4">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {authBusy ? 'Menghubungkan...' : 'Masuk dengan Google (Firebase)'}
            </button>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer self-start"
            >
              <LogOut className="w-3.5 h-3.5" />
              Putus Sesi Firebase
            </button>
          )}
        </div>

        {/* Sync Controls */}
        {firebaseUser && (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <input
                type="text"
                value={syncNote}
                onChange={(e) => setSyncNote(e.target.value)}
                placeholder="Catatan snapshot opsional (misal: Sinkronisasi akhir pekan setelah input nilai SAS)..."
                maxLength={500}
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncSiakadToFirestore}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C4E] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Menyinkronkan ke Firestore...' : 'Sinkronkan Data SIAKAD ke Firestore'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddJournal((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#C69214] hover:bg-[#B4820E] text-[#071426] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Jurnal Cloud
                </button>
              </div>
            </div>

            {/* Cloud Summary Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Identitas Sekolah Cloud</p>
                <p className="text-sm font-bold text-[#0B1F3A] mt-1 truncate">
                  {cloudSettings ? cloudSettings.schoolName : 'Belum disinkronkan'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {cloudSettings
                    ? `${cloudSettings.documentCity} · TA ${cloudSettings.activeYearName}`
                    : 'Klik Sinkronkan untuk mengunggah'}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Jurnal Tersimpan (Firestore)</p>
                <p className="text-xl font-bold text-[#0B1F3A] tabular-nums mt-1">
                  {cloudJournals.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Terverifikasi: {cloudJournals.filter((j) => j.status === 'verified').length}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Ringkasan Nilai Cloud</p>
                <p className="text-xl font-bold text-[#0B1F3A] tabular-nums mt-1">
                  {cloudGrades.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Kombinasi Kelas & Mapel
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Riwayat Snapshot Cloud</p>
                <p className="text-xl font-bold text-[#0B1F3A] tabular-nums mt-1">
                  {cloudBackups.length}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {cloudBackups[0] ? formatFirestoreTime(cloudBackups[0].createdAt) : 'Belum ada snapshot'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Inline Direct Cloud Journal Form */}
      {firebaseUser && showAddJournal && (
        <form
          onSubmit={handleCreateDirectJournal}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B1F3A]">
              Tambah Entri Jurnal Langsung ke Firestore
            </h3>
            <button
              type="button"
              onClick={() => setShowAddJournal(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Tanggal</label>
              <input
                type="date"
                value={jDate}
                onChange={(e) => setJDate(e.target.value)}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Kelas</label>
              <input
                type="text"
                value={jClass}
                onChange={(e) => setJClass(e.target.value)}
                required
                maxLength={60}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Mata Pelajaran</label>
              <input
                type="text"
                value={jSubject}
                onChange={(e) => setJSubject(e.target.value)}
                required
                maxLength={120}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Nama Guru</label>
              <input
                type="text"
                value={jTeacher}
                onChange={(e) => setJTeacher(e.target.value)}
                required
                maxLength={120}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-600 mb-1 font-medium">Materi / Topik</label>
              <input
                type="text"
                value={jTopic}
                onChange={(e) => setJTopic(e.target.value)}
                required
                maxLength={300}
                placeholder="Contoh: Fungsi Trigonometri dan Penerapannya"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-slate-600 mb-1 font-medium">Kegiatan Pembelajaran</label>
              <input
                type="text"
                value={jActivities}
                onChange={(e) => setJActivities(e.target.value)}
                maxLength={1000}
                placeholder="Diskusi kelompok, latihan soal, dan refleksi kelas"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Hadir</label>
              <input
                type="number"
                min={0}
                max={100}
                value={jPresent}
                onChange={(e) => setJPresent(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Sakit</label>
              <input
                type="number"
                min={0}
                max={100}
                value={jSick}
                onChange={(e) => setJSick(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Izin</label>
              <input
                type="number"
                min={0}
                max={100}
                value={jPermit}
                onChange={(e) => setJPermit(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1 font-medium">Alpha</label>
              <input
                type="number"
                min={0}
                max={100}
                value={jAbsent}
                onChange={(e) => setJAbsent(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-slate-600 mb-1 font-medium">Catatan</label>
              <input
                type="text"
                value={jNotes}
                onChange={(e) => setJNotes(e.target.value)}
                maxLength={500}
                placeholder="Catatan singkat pelaksanaan pembelajaran..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddJournal(false)}
              className="px-3.5 py-2 text-xs text-slate-600 border border-slate-300 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingJournal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-[#132C4E] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {savingJournal ? 'Menyimpan...' : 'Simpan ke Firestore'}
            </button>
          </div>
        </form>
      )}

      {/* Live Firestore Data Explorer */}
      {firebaseUser ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('journals')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'journals'
                  ? 'border-[#0B1F3A] text-[#0B1F3A] bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" />
              Jurnal Cloud ({cloudJournals.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('grades')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'grades'
                  ? 'border-[#0B1F3A] text-[#0B1F3A] bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Ringkasan Nilai Cloud ({cloudGrades.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backups')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === 'backups'
                  ? 'border-[#0B1F3A] text-[#0B1F3A] bg-white rounded-t-lg'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Riwayat Snapshot ({cloudBackups.length})
            </button>
          </div>

          {activeTab === 'journals' && (
            <div className="overflow-x-auto">
              {cloudJournals.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  Belum ada data jurnal di Firestore. Klik &ldquo;Sinkronkan Data SIAKAD ke Firestore&rdquo; atau tambahkan jurnal baru.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                      <th className="py-2.5 px-4">Tanggal</th>
                      <th className="py-2.5 px-4">Kelas & Mapel</th>
                      <th className="py-2.5 px-4">Guru</th>
                      <th className="py-2.5 px-4">Materi</th>
                      <th className="py-2.5 px-4 text-right">H / S / I / A</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudJournals.map((j) => (
                      <tr key={j.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap text-slate-700">
                          {j.journalDate}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-[#0B1F3A]">{j.className}</div>
                          <div className="text-[11px] text-slate-500">{j.subjectName}</div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{j.teacherName}</td>
                        <td className="py-2.5 px-4 text-slate-700 max-w-xs">
                          <div className="font-medium text-slate-800 truncate">{j.topic}</div>
                          {j.activities && (
                            <div className="text-[11px] text-slate-500 truncate">{j.activities}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-slate-700">
                          {j.presentCount} / {j.sickCount} / {j.permitCount} / {j.absentCount}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              j.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {j.status === 'verified' ? 'Terverifikasi' : 'Draft'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          {j.status !== 'verified' && (
                            <button
                              type="button"
                              onClick={() => handleVerifyJournal(j)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verifikasi
                            </button>
                          )}
                          {(j.status !== 'verified' || isFirebaseAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteJournal(j)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'grades' && (
            <div className="overflow-x-auto">
              {cloudGrades.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  Belum ada ringkasan nilai di Firestore. Klik &ldquo;Sinkronkan Data SIAKAD ke Firestore&rdquo; untuk mengunggah progres penilaian.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                      <th className="py-2.5 px-4">Kelas</th>
                      <th className="py-2.5 px-4">Mata Pelajaran</th>
                      <th className="py-2.5 px-4">Guru Pengampu</th>
                      <th className="py-2.5 px-4 text-right">Murid Dinilai</th>
                      <th className="py-2.5 px-4 text-right">Progres</th>
                      <th className="py-2.5 px-4 text-right">Rata-rata Kelas</th>
                      <th className="py-2.5 px-4">Diperbarui</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudGrades.map((g) => (
                      <tr key={g.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-[#0B1F3A] whitespace-nowrap">
                          {g.className}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">{g.subjectName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{g.teacherName}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {g.gradedCount} / {g.studentCount}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0B1F3A]">
                          {g.completionPct}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {g.averageScore.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                          {formatFirestoreTime(g.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'backups' && (
            <div className="overflow-x-auto">
              {cloudBackups.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  Belum ada snapshot tersimpan di Firestore.
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                      <th className="py-2.5 px-4">Waktu Snapshot</th>
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Murid / Guru / Kelas</th>
                      <th className="py-2.5 px-4 text-right">Jurnal / Nilai</th>
                      <th className="py-2.5 px-4">Catatan</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cloudBackups.map((b) => (
                      <tr key={b.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {formatFirestoreTime(b.createdAt)}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-[#0B1F3A] whitespace-nowrap">
                          {b.yearName} · {b.semesterName}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {b.studentCount} / {b.teacherCount} / {b.classCount}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {b.journalCount} / {b.gradeSummaryCount}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                          {b.notes || '—'}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              b.status === 'active' ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {b.status === 'active' ? 'Aktif' : 'Diarsipkan'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          {b.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => handleArchiveBackup(b)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:underline cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              Arsipkan
                            </button>
                          )}
                          {(b.status !== 'archived' || isFirebaseAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBackup(b)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-start gap-3 text-xs text-slate-600">
          <ShieldCheck className="w-5 h-5 text-[#0B1F3A] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Seluruh koleksi Firestore dilindungi oleh aturan keamanan berbasis kepemilikan akun dan verifikasi email Google (<code className="font-mono text-[#0B1F3A]">firestore.rules</code>). Masuk dengan akun Google Anda di atas untuk menyinkronkan dan memantau data cloud SMAS Kristen Amahai.
          </p>
        </div>
      )}
    </div>
  );
}
