import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAILS,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isMainAdminEmail,
} from '../lib/firebase';
import {
  GradeLevel,
  MAX_IDENTIFIER_LENGTH,
  MAX_NAME_LENGTH,
  SubjectName,
  SystemSettings,
  UserAccount,
  isSingleStudentGrade,
} from '../types';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  resultMode: 'instant',
  testAccessMode: 'instant_open',
  allowStudentInstantPractice: true,
  allowTeacherPaperCreation: true,
  allowStudentAnswerKeyReview: false,
  defaultTimeLimitMinutes: 15,
  passingPercentage: 50,
  updatedBy: '',
};

interface RegisterPayload {
  role: 'student' | 'teacher';
  fullName: string;
  grade: GradeLevel | 'All';
  subject: SubjectName | 'All';
  identifier: string;
  authUser?: User;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserAccount | null;
  profileLoaded: boolean;
  isAdmin: boolean;
  isMainAdmin: boolean;
  isPausedAdmin: boolean;
  hasPasswordProvider: boolean;
  systemSettings: SystemSettings;
  signInWithGoogle: () => Promise<User>;
  signInWithEmailPassword: (email: string, password: string) => Promise<User>;
  registerWithEmailPassword: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<User>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendCurrentUserVerificationEmail: () => Promise<void>;
  reloadCurrentUser: () => Promise<boolean>;
  linkPasswordToCurrentUser: (password: string) => Promise<void>;
  registerRoleAccount: (payload: RegisterPayload) => Promise<UserAccount>;
  updateOwnStudentClass: (grade: GradeLevel) => Promise<void>;
  ensureBootstrappedAdmin: (user: User) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserAccount | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [adminDocStatus, setAdminDocStatus] = useState<'active' | 'paused' | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setHasAdminDoc(false);
        setAdminDocStatus(null);
        setProfileLoaded(true);
        setSystemSettings(DEFAULT_SYSTEM_SETTINGS);
      } else {
        setProfileLoaded(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      return;
    }

    const userPath = `users/${firebaseUser.uid}`;
    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserAccount);
        } else {
          setUserProfile(null);
        }
        setProfileLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, userPath);
      },
    );

    const adminPath = `admins/${firebaseUser.uid}`;
    const unsubAdmin = onSnapshot(
      doc(db, 'admins', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setHasAdminDoc(true);
          const data = snap.data() as { status?: string };
          setAdminDocStatus(data.status === 'paused' ? 'paused' : 'active');
        } else {
          setHasAdminDoc(false);
          setAdminDocStatus(null);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, adminPath);
      },
    );

    const settingsPath = 'systemSettings/global';
    const unsubSettings = onSnapshot(
      doc(db, 'systemSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setSystemSettings(snap.data() as SystemSettings);
        } else {
          setSystemSettings(DEFAULT_SYSTEM_SETTINGS);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, settingsPath);
      },
    );

    return () => {
      unsubUser();
      unsubAdmin();
      unsubSettings();
    };
  }, [authReady, firebaseUser]);

  const hasPasswordProvider = Boolean(
    authRefreshTick >= 0 &&
      firebaseUser?.providerData?.some((p) => p.providerId === 'password'),
  );

  const isMainAdmin =
    Boolean(authRefreshTick >= 0 && firebaseUser?.emailVerified) &&
    isMainAdminEmail(firebaseUser?.email);

  const isPausedAdmin = Boolean(
    !isMainAdmin &&
      (adminDocStatus === 'paused' ||
        (userProfile?.role === 'admin' && userProfile?.status === 'paused')),
  );

  const isAdmin = Boolean(
    isMainAdmin ||
      (hasAdminDoc &&
        Boolean(firebaseUser?.emailVerified) &&
        adminDocStatus !== 'paused' &&
        userProfile?.status !== 'paused' &&
        userProfile?.status !== 'rejected'),
  );

  async function signInWithGoogle(): Promise<User> {
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  }

  async function signInWithEmailPassword(email: string, password: string): Promise<User> {
    const cleanEmail = email.trim().toLowerCase();
    const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
    setAuthRefreshTick((t) => t + 1);
    return result.user;
  }

  async function registerWithEmailPassword(
    email: string,
    password: string,
    displayName: string,
  ): Promise<User> {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim().slice(0, MAX_NAME_LENGTH);
    const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName.length >= 2) {
      try {
        await updateProfile(result.user, { displayName: cleanName });
      } catch {
        // Ignore profile display name update failure
      }
    }
    try {
      await sendEmailVerification(result.user);
    } catch {
      // Verification email is best-effort for pending student/teacher registrations
    }
    setAuthRefreshTick((t) => t + 1);
    return result.user;
  }

  async function sendPasswordReset(email: string): Promise<void> {
    const cleanEmail = email.trim().toLowerCase();
    await sendPasswordResetEmail(auth, cleanEmail);
  }

  async function sendCurrentUserVerificationEmail(): Promise<void> {
    if (!auth.currentUser) {
      throw new Error('No signed-in account found.');
    }
    await sendEmailVerification(auth.currentUser);
  }

  async function reloadCurrentUser(): Promise<boolean> {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    setAuthRefreshTick((t) => t + 1);
    return Boolean(auth.currentUser.emailVerified);
  }

  async function linkPasswordToCurrentUser(password: string): Promise<void> {
    const current = auth.currentUser;
    if (!current || !current.email) {
      throw new Error('You must be signed in with an email address first.');
    }
    if (current.providerData.some((p) => p.providerId === 'password')) {
      throw new Error('Email & Password login is already enabled for this account.');
    }
    const cred = EmailAuthProvider.credential(current.email, password);
    try {
      await linkWithCredential(current, cred);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? '';
      if (code === 'auth/requires-recent-login') {
        await reauthenticateWithPopup(current, googleProvider);
        await linkWithCredential(current, cred);
      } else {
        throw err;
      }
    }
    setAuthRefreshTick((t) => t + 1);
  }

  async function ensureBootstrappedAdmin(user: User): Promise<boolean> {
    const isOwnerMainAdmin = Boolean(
      user.emailVerified && isMainAdminEmail(user.email),
    );
    const isSecondaryBootstrapped = Boolean(
      user.emailVerified &&
        user.email &&
        !isOwnerMainAdmin &&
        BOOTSTRAPPED_ADMIN_EMAILS.includes(user.email.toLowerCase()),
    );

    let adminRecordExists = false;
    let adminRecordPaused = false;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      adminRecordExists = adminSnap.exists();
      if (adminRecordExists) {
        const data = adminSnap.data() as { status?: string };
        adminRecordPaused = data.status === 'paused';
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
    }

    if (!isOwnerMainAdmin && adminRecordPaused) {
      return false;
    }

    let userSnap;
    try {
      userSnap = await getDoc(doc(db, 'users', user.uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }

    const existingUserData = userSnap.exists()
      ? (userSnap.data() as UserAccount)
      : null;

    if (
      !isOwnerMainAdmin &&
      existingUserData &&
      (existingUserData.status === 'paused' ||
        existingUserData.status === 'rejected' ||
        existingUserData.role !== 'admin')
    ) {
      return false;
    }

    if (!isOwnerMainAdmin && !isSecondaryBootstrapped && !adminRecordExists) {
      return false;
    }

    if (!adminRecordExists && (isOwnerMainAdmin || isSecondaryBootstrapped)) {
      try {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          email: user.email ?? '',
          grantedBy: 'system_bootstrap',
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `admins/${user.uid}`);
      }
    }

    try {
      if (!userSnap.exists()) {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          email: user.email ?? '',
          fullName: (user.displayName || 'System Administrator').trim().slice(0, MAX_NAME_LENGTH),
          role: 'admin',
          status: 'approved',
          grade: 'All',
          subject: 'All',
          identifier: isOwnerMainAdmin ? 'ADMIN-01' : 'ADMIN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (isOwnerMainAdmin) {
        const existingData = userSnap.data() as UserAccount;
        if (existingData.role !== 'admin' || existingData.status !== 'approved') {
          await updateDoc(doc(db, 'users', user.uid), {
            role: 'admin',
            status: 'approved',
            approvedBy: 'system_bootstrap',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }

    try {
      const settingsSnap = await getDoc(doc(db, 'systemSettings', 'global'));
      if (!settingsSnap.exists()) {
        await setDoc(doc(db, 'systemSettings', 'global'), {
          resultMode: 'instant',
          testAccessMode: 'instant_open',
          allowStudentInstantPractice: true,
          allowTeacherPaperCreation: true,
          allowStudentAnswerKeyReview: false,
          defaultTimeLimitMinutes: 15,
          passingPercentage: 50,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'systemSettings/global');
    }

    return true;
  }

  async function registerRoleAccount(payload: RegisterPayload): Promise<UserAccount> {
    const user = payload.authUser ?? auth.currentUser ?? (await signInWithGoogle());
    const userRef = doc(db, 'users', user.uid);
    let existingSnap;
    try {
      existingSnap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }

    if (existingSnap.exists()) {
      return existingSnap.data() as UserAccount;
    }

    if (payload.role === 'student' && !isSingleStudentGrade(payload.grade)) {
      throw new Error(
        'Student accounts must select a single enrolled class (9th, 10th, 1st A, or 2nd Year). All Classes is not permitted for students.',
      );
    }

    const cleanName = payload.fullName.trim().slice(0, MAX_NAME_LENGTH);
    const cleanIdentifier = payload.identifier.trim().slice(0, MAX_IDENTIFIER_LENGTH);

    const newAccount: UserAccount = {
      uid: user.uid,
      email: (user.email ?? '').trim().toLowerCase(),
      fullName: cleanName.length >= 2 ? cleanName : (user.displayName || 'Applicant').slice(0, MAX_NAME_LENGTH),
      role: payload.role,
      status: 'pending',
      grade: payload.grade,
      subject: payload.subject,
      identifier: cleanIdentifier,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, newAccount);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
    }

    return newAccount;
  }

  async function updateOwnStudentClass(grade: GradeLevel): Promise<void> {
    if (!isSingleStudentGrade(grade)) {
      throw new Error('Please select a single valid class (9th, 10th, 1st A, or 2nd Year).');
    }
    const user = auth.currentUser;
    if (!user) {
      throw new Error('You must be signed in to update your class.');
    }
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        grade,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  }

  async function logout(): Promise<void> {
    await signOut(auth);
  }

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        profileLoaded,
        isAdmin,
        isMainAdmin,
        isPausedAdmin,
        hasPasswordProvider,
        systemSettings,
        signInWithGoogle,
        signInWithEmailPassword,
        registerWithEmailPassword,
        sendPasswordReset,
        sendCurrentUserVerificationEmail,
        reloadCurrentUser,
        linkPasswordToCurrentUser,
        registerRoleAccount,
        updateOwnStudentClass,
        ensureBootstrappedAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
