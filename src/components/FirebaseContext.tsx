import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  clampString,
  firebaseAuth,
  firestoreDb,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';

interface FirebaseContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  firestoreConnected: boolean | null;
  isFirebaseAdmin: boolean;
  authBusy: boolean;
  signInWithGoogle: (schoolRoleLabel?: string) => Promise<User>;
  signOutFirebase: () => Promise<void>;
  ensureUserProfile: (user: User, schoolRoleLabel?: string) => Promise<void>;
  retestConnection: () => Promise<boolean>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState<boolean | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const retestConnection = useCallback(async () => {
    const ok = await testConnection();
    setFirestoreConnected(ok);
    return ok;
  }, []);

  useEffect(() => {
    void retestConnection();
    const unsubscribe = onAuthStateChanged(firebaseAuth, (nextUser) => {
      setFirebaseUser(nextUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, [retestConnection]);

  const ensureUserProfile = useCallback(async (user: User, schoolRoleLabel = 'Pengguna SIAKAD') => {
    const uid = user.uid;
    const path = `users/${uid}`;
    const ref = doc(firestoreDb, 'users', uid);

    let existingSnap;
    try {
      existingSnap = await getDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    const displayName = clampString(user.displayName || user.email?.split('@')[0] || 'Pengguna', 120, 'Pengguna');
    const safeSchoolRole = clampString(schoolRoleLabel, 60, 'Pengguna SIAKAD');

    if (existingSnap && existingSnap.exists()) {
      try {
        await updateDoc(ref, {
          displayName,
          schoolRole: safeSchoolRole,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      return;
    }

    const email = clampString(user.email || '', 160);
    if (!email) {
      throw new Error('Akun Google tidak memiliki alamat email terverifikasi.');
    }

    const assignedRole =
      user.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL ? 'admin' : 'user';

    try {
      await setDoc(ref, {
        uid,
        displayName,
        email,
        role: assignedRole,
        schoolRole: safeSchoolRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }, []);

  const signInWithGoogle = useCallback(
    async (schoolRoleLabel?: string) => {
      setAuthBusy(true);
      try {
        const result = await signInWithPopup(firebaseAuth, googleAuthProvider);
        await ensureUserProfile(result.user, schoolRoleLabel);
        return result.user;
      } finally {
        setAuthBusy(false);
      }
    },
    [ensureUserProfile]
  );

  const signOutFirebase = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(firebaseAuth);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const isFirebaseAdmin = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        firestoreConnected,
        isFirebaseAdmin,
        authBusy,
        signInWithGoogle,
        signOutFirebase,
        ensureUserProfile,
        retestConnection,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase harus digunakan di dalam FirebaseProvider.');
  }
  return ctx;
}
