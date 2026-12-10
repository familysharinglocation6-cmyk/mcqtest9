import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  getActiveEditionClass,
  getClassPathSlug,
  getEditionAllowedGrades,
  getEditionLabel,
  getEditionShortBadge,
  isBuildLockedEdition,
  isEditionRestricted,
  isGradeAllowedInEdition,
} from '../config/appEdition';
import {
  GRADE_LABELS,
  GradeLevel,
  SUBJECT_GROUPS,
  SubjectName,
  UserRole,
  isSingleStudentGrade,
} from '../types';
import { DeveloperFooter } from './DeveloperFooter';

interface RoleAuthPortalProps {
  portalRole: UserRole;
  initialMode?: 'login' | 'register';
  onBack: () => void;
  onSwitchPortal: (role: UserRole) => void;
}

export function RoleAuthPortal({
  portalRole,
  initialMode = 'login',
  onBack,
  onSwitchPortal,
}: RoleAuthPortalProps) {
  const {
    firebaseUser,
    userProfile,
    profileLoaded,
    isAdmin,
    isPausedAdmin,
    signInWithGoogle,
    signInWithEmailPassword,
    registerWithEmailPassword,
    sendPasswordReset,
    sendCurrentUserVerificationEmail,
    reloadCurrentUser,
    registerRoleAccount,
    updateOwnStudentClass,
    ensureBootstrappedAdmin,
    logout,
  } = useAuth();

  const activeEdition = getActiveEditionClass();
  const buildLocked = isBuildLockedEdition();
  const isRestrictedEdition = isEditionRestricted(activeEdition);
  const editionGrades = getEditionAllowedGrades(activeEdition);
  const isSingleClassEdition = editionGrades.length === 1;
  const singleLockedGrade = isSingleClassEdition ? editionGrades[0] : null;
  const editionLabel = getEditionLabel(activeEdition);
  const defaultEditionGrade: GradeLevel = editionGrades[0];

  const [mode, setMode] = useState<'login' | 'register'>(
    portalRole === 'admin' ? 'login' : initialMode,
  );
  const [authMethod, setAuthMethod] = useState<'email' | 'google'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [grade, setGrade] = useState<GradeLevel | 'All'>(
    isSingleClassEdition
      ? defaultEditionGrade
      : portalRole === 'teacher'
        ? 'All'
        : defaultEditionGrade,
  );
  const [pendingClassChoice, setPendingClassChoice] = useState<GradeLevel>(defaultEditionGrade);
  const [savingPendingClass, setSavingPendingClass] = useState(false);
  const [pendingClassError, setPendingClassError] = useState<string | null>(null);
  const [subject, setSubject] = useState<SubjectName | 'All'>('Physics');
  const [identifier, setIdentifier] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unauthorizedDomainHost, setUnauthorizedDomainHost] = useState<string | null>(null);
  const [providerNotEnabled, setProviderNotEnabled] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  function applyAuthError(err: unknown, fallback: string) {
    const rawMsg = err instanceof Error ? err.message : fallback;
    const code = (err as { code?: string } | null)?.code ?? '';
    setProviderNotEnabled(false);

    if (code === 'auth/unauthorized-domain' || rawMsg.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setUnauthorizedDomainHost(host || 'your-site.netlify.app');
      setErrorMsg(
        `This website domain (${host || 'current domain'}) is not authorized yet in Firebase Authentication.`,
      );
      return;
    }
    setUnauthorizedDomainHost(null);

    if (code === 'auth/operation-not-allowed' || rawMsg.includes('auth/operation-not-allowed')) {
      setProviderNotEnabled(true);
      setErrorMsg(
        'Email/Password sign-in is not enabled yet in Firebase Console for this project.',
      );
      return;
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      setErrorMsg(
        'Invalid email or password. If you previously registered with Gmail (Google), click "Continue with Google" below.',
      );
      return;
    }
    if (code === 'auth/email-already-in-use') {
      setErrorMsg(
        'An account with this email already exists. Switch to the Login tab (or sign in with Google if you used Gmail earlier).',
      );
      return;
    }
    if (code === 'auth/weak-password') {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (code === 'auth/invalid-email') {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (code === 'auth/too-many-requests') {
      setErrorMsg('Too many attempts. Please wait a minute or use Forgot Password.');
      return;
    }

    setErrorMsg(rawMsg || fallback);
  }

  useEffect(() => {
    if (singleLockedGrade) {
      setGrade(singleLockedGrade);
      setPendingClassChoice(singleLockedGrade);
      return;
    }
    if (!editionGrades.includes(pendingClassChoice)) {
      setPendingClassChoice(editionGrades[0]);
    }
    if (portalRole === 'student') {
      if (!isSingleStudentGrade(grade) || !editionGrades.includes(grade as GradeLevel)) {
        setGrade(editionGrades[0]);
      }
    } else if (portalRole === 'teacher' && grade !== 'All' && !editionGrades.includes(grade as GradeLevel)) {
      setGrade('All');
    }
  }, [portalRole, singleLockedGrade, activeEdition]);

  const roleTitle =
    portalRole === 'student'
      ? 'Student Examination Portal'
      : portalRole === 'teacher'
        ? 'Teacher Assessment Portal'
        : 'Administrator Control Portal';

  const roleAccentBar =
    portalRole === 'student'
      ? 'from-blue-600 to-indigo-600'
      : portalRole === 'teacher'
        ? 'from-teal-600 to-emerald-600'
        : 'from-amber-500 to-orange-600';

  const rolePrimaryBtn =
    portalRole === 'student'
      ? 'bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800'
      : portalRole === 'teacher'
        ? 'bg-gradient-to-r from-teal-700 to-emerald-700 hover:from-teal-800 hover:to-emerald-800'
        : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700';

  async function handleEmailLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setUnauthorizedDomainHost(null);
    setProviderNotEnabled(false);
    setInfoMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setBusy(true);
    try {
      const user = await signInWithEmailPassword(email, password);
      if (portalRole === 'admin') {
        if (!user.emailVerified) {
          setInfoMsg(
            'Your email address is not verified yet. Please verify your email below to unlock Administrator access.',
          );
          return;
        }
        const ok = await ensureBootstrappedAdmin(user);
        if (!ok) {
          setErrorMsg(
            'This account does not have Administrator privileges. Sign in with an authorized Admin account or ask a Main Admin to grant access.',
          );
        }
      }
    } catch (err) {
      applyAuthError(err, 'Email sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLoginClick() {
    setErrorMsg(null);
    setUnauthorizedDomainHost(null);
    setProviderNotEnabled(false);
    setInfoMsg(null);
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      if (portalRole === 'admin') {
        const ok = await ensureBootstrappedAdmin(user);
        if (!ok) {
          setErrorMsg(
            'This account does not have Administrator privileges. Sign in with the authorized admin Google account or ask an existing admin to grant access.',
          );
        }
      }
    } catch (err) {
      applyAuthError(err, 'Google sign-in failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    setErrorMsg(null);
    setUnauthorizedDomainHost(null);
    setProviderNotEnabled(false);
    setInfoMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Enter your registered email address first, then click Forgot Password.');
      return;
    }

    setResetBusy(true);
    try {
      await sendPasswordReset(cleanEmail);
      setInfoMsg(
        `Password reset email sent to ${cleanEmail}. Check your inbox (and spam folder) to set a new password.`,
      );
    } catch (err) {
      applyAuthError(err, 'Unable to send password reset email.');
    } finally {
      setResetBusy(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setUnauthorizedDomainHost(null);
    setProviderNotEnabled(false);
    setInfoMsg(null);

    if (portalRole === 'admin') return;

    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }

    if (portalRole === 'student' && !isSingleStudentGrade(grade)) {
      setErrorMsg(
        'Students must select one specific enrolled class (9th, 10th, 1st A, or 2nd Year). All Classes is not permitted for student accounts.',
      );
      return;
    }

    if (!firebaseUser && authMethod === 'email') {
      const cleanEmail = email.trim();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const user =
        firebaseUser ??
        (authMethod === 'email'
          ? await registerWithEmailPassword(email, password, cleanName)
          : await signInWithGoogle());
      const account = await registerRoleAccount({
        role: portalRole,
        fullName: cleanName || user.displayName || 'Applicant',
        grade: portalRole === 'student' ? (isSingleStudentGrade(grade) ? grade : '9th') : grade,
        subject,
        identifier: identifier.trim(),
        authUser: user,
      });
      if (account.status === 'pending') {
        setInfoMsg(
          'Registration submitted. Your account is pending verification by the Administrator.',
        );
      }
    } catch (err) {
      applyAuthError(err, 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }

  // Case 1: User is signed in and profile is loading
  if (firebaseUser && !profileLoaded) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-md w-full shadow-sm">
            <div className={`h-1.5 w-full bg-gradient-to-r ${roleAccentBar}`} />
            <div className="p-8 text-center">
              <div className="w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-sm font-medium text-slate-700">Verifying account status...</p>
            </div>
          </div>
        </div>
        <DeveloperFooter />
      </div>
    );
  }

  // Case 2: Signed in on Student or Teacher portal, and profile already exists
  if (firebaseUser && userProfile && portalRole !== 'admin') {
    // Mismatched role notice
    if (userProfile.role !== portalRole) {
      return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
          <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-lg w-full shadow-sm">
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 to-orange-600" />
              <div className="p-8">
                <div className="flex items-center gap-3 mb-4">
                  <AlertCircle className="w-6 h-6 text-amber-600 shrink-0" />
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Account Registered Under Different Role
                  </h2>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  You are currently signed in as <span className="font-semibold text-slate-900">{userProfile.email}</span>,
                  which is registered as a{' '}
                  <span className="font-semibold text-slate-900 capitalize">{userProfile.role}</span>{' '}
                  account. Each portal maintains separate access.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSwitchPortal(userProfile.role)}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                  >
                    Open {userProfile.role === 'admin' ? 'Admin' : userProfile.role === 'teacher' ? 'Teacher' : 'Student'} Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out & Use Another Account
                  </button>
                </div>
              </div>
            </div>
          </div>
          <DeveloperFooter />
        </div>
      );
    }

    // Pending approval gate
    if (userProfile.status === 'pending') {
      return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
          <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-lg w-full shadow-sm">
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 to-orange-500" />
              <div className="p-8">
                <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mb-5">
                  <Clock className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Pending Administrator Verification
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  Your {userProfile.role} account has been registered and is waiting for approval from
                  the administrator. You will gain access to the dashboard automatically as soon as
                  permission is granted.
                </p>

                <div className="mt-6 border border-slate-200 rounded-lg divide-y divide-slate-200 text-sm bg-slate-50">
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500">Applicant Name</span>
                    <span className="font-medium text-slate-900">{userProfile.fullName}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500">Email</span>
                    <span className="font-medium text-slate-900">{userProfile.email}</span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500">Role & Class</span>
                    <span className="font-medium text-slate-900 capitalize">
                      {userProfile.role} · {userProfile.grade} · {userProfile.subject}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500">Verification Status</span>
                    <span className="font-semibold text-amber-700">Pending Admin Approval</span>
                  </div>
                </div>

                {userProfile.role === 'student' && !isSingleStudentGrade(userProfile.grade) && (
                  <div className="mt-5 p-4 rounded-lg bg-amber-50 border border-amber-300 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-bold text-amber-950">
                          Single Class Selection Required
                        </p>
                        <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                          Student accounts cannot remain on All Classes. Select your enrolled class below before approval.
                        </p>
                      </div>
                    </div>

                    {pendingClassError && (
                      <p className="text-xs font-medium text-red-700">{pendingClassError}</p>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={pendingClassChoice}
                        onChange={(e) => setPendingClassChoice(e.target.value as GradeLevel)}
                        aria-label="Select your enrolled class"
                        className="flex-1 px-3 py-2 text-xs font-medium bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {editionGrades.map((g) => (
                          <option key={g} value={g}>
                            {GRADE_LABELS[g]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={savingPendingClass}
                        onClick={async () => {
                          setPendingClassError(null);
                          setSavingPendingClass(true);
                          try {
                            await updateOwnStudentClass(pendingClassChoice);
                          } catch (err) {
                            setPendingClassError(
                              err instanceof Error ? err.message : 'Unable to save class.',
                            );
                          } finally {
                            setSavingPendingClass(false);
                          }
                        }}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {savingPendingClass ? 'Saving...' : 'Save Class'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-6 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={onBack}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    Back to Home
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
          <DeveloperFooter />
        </div>
      );
    }

    // Rejected gate
    if (userProfile.status === 'rejected') {
      return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
          <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-lg w-full shadow-sm">
              <div className="h-1.5 w-full bg-gradient-to-r from-red-600 to-rose-600" />
              <div className="p-8">
                <div className="w-11 h-11 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700 mb-5">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Account Verification Declined
                </h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                  The administrator did not approve this registration ({userProfile.email}). Contact
                  your institution administrator if you believe this was an error.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
          <DeveloperFooter />
        </div>
      );
    }

    // Cross-class mismatch on a class-restricted portal link/domain
    if (
      isRestrictedEdition &&
      userProfile.role === 'student' &&
      isSingleStudentGrade(userProfile.grade) &&
      !isGradeAllowedInEdition(userProfile.grade, activeEdition)
    ) {
      const ownClassSlug = getClassPathSlug(userProfile.grade);
      return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
          <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-lg w-full shadow-sm">
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 to-blue-600" />
              <div className="p-8">
                <div className="flex items-center gap-3 mb-4">
                  <AlertCircle className="w-6 h-6 text-amber-600 shrink-0" />
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Dedicated {editionLabel} Portal
                  </h2>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  This portal is strictly for{' '}
                  <span className="font-semibold text-slate-900">{editionLabel}</span>{' '}
                  students. Your account ({userProfile.email}) is registered in{' '}
                  <span className="font-semibold text-blue-800">{GRADE_LABELS[userProfile.grade]}</span>.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  {!buildLocked && (
                    <a
                      href={ownClassSlug}
                      className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Open {userProfile.grade} Portal
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
          <DeveloperFooter />
        </div>
      );
    }
  }

  // Case 3: Admin portal signed-in non-admin, unverified email admin, or paused admin user
  if (firebaseUser && portalRole === 'admin' && !isAdmin) {
    const needsEmailVerify = !firebaseUser.emailVerified;
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
        <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-w-lg w-full shadow-sm">
            <div className={`h-1.5 w-full bg-gradient-to-r ${isPausedAdmin || needsEmailVerify ? 'from-amber-500 to-orange-600' : 'from-red-600 to-amber-600'}`} />
            <div className="p-8">
              <div className={`w-11 h-11 rounded-lg border flex items-center justify-center mb-5 ${isPausedAdmin || needsEmailVerify ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
                {needsEmailVerify ? <Mail className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {isPausedAdmin
                  ? 'Administrator Access Temporarily Paused'
                  : needsEmailVerify
                    ? 'Verify Your Admin Email Address'
                    : 'Administrator Authorization Required'}
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Signed in as <span className="font-semibold text-slate-900">{firebaseUser.email}</span>.{' '}
                {isPausedAdmin
                  ? 'Your administrator privileges have been temporarily paused by a Main Administrator. You cannot generate papers, approve accounts, or manage tests until your access is resumed.'
                  : needsEmailVerify
                    ? 'For security, Administrator access via Email & Password requires a verified email address. Click Send Verification Email, open the link in your inbox, and then click Refresh Access.'
                    : 'This account is not listed in the verified Administrators registry.'}
              </p>

              {errorMsg && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {infoMsg}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {needsEmailVerify && !isPausedAdmin && (
                  <>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setVerifyBusy(true);
                        try {
                          await sendCurrentUserVerificationEmail();
                          setInfoMsg(`Verification email sent to ${firebaseUser.email}. Open the link in your inbox, then click "I Verified — Refresh Access".`);
                        } catch (err) {
                          applyAuthError(err, 'Could not send verification email.');
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Mail className="w-4 h-4" />
                      {verifyBusy ? 'Sending...' : 'Send Verification Email'}
                    </button>
                    <button
                      type="button"
                      disabled={verifyBusy}
                      onClick={async () => {
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setVerifyBusy(true);
                        try {
                          const verified = await reloadCurrentUser();
                          if (verified && auth.currentUser) {
                            const ok = await ensureBootstrappedAdmin(auth.currentUser);
                            if (!ok) {
                              setErrorMsg('Email verified, but this account does not have Administrator privileges.');
                            }
                          } else {
                            setErrorMsg('Email is not marked verified yet. Please click the link sent to your email first.');
                          }
                        } catch (err) {
                          applyAuthError(err, 'Unable to refresh verification status.');
                        } finally {
                          setVerifyBusy(false);
                        }
                      }}
                      className="px-4 py-2 text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      I Verified — Refresh Access
                    </button>
                  </>
                )}
                {userProfile && userProfile.role !== 'admin' && (
                  <button
                    type="button"
                    onClick={() => onSwitchPortal(userProfile.role)}
                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                  >
                    Go to My {userProfile.role} Portal
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
        <DeveloperFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/40 flex flex-col">
      <TopBar onBack={onBack} portalRole={portalRole} onSwitchPortal={onSwitchPortal} />

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className={`h-1.5 w-full bg-gradient-to-r ${roleAccentBar}`} />

          <div className="p-7 sm:p-8">
            <div className="flex items-center gap-3 mb-6">
              <div
                className={`w-11 h-11 rounded-lg flex items-center justify-center border ${
                  portalRole === 'student'
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : portalRole === 'teacher'
                      ? 'bg-teal-50 border-teal-200 text-teal-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                }`}
              >
                {portalRole === 'student' && <GraduationCap className="w-5 h-5" />}
                {portalRole === 'teacher' && <UserCheck className="w-5 h-5" />}
                {portalRole === 'admin' && <ShieldCheck className="w-5 h-5" />}
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900">{roleTitle}</h1>
                <p className="text-xs text-slate-500">
                  {portalRole === 'admin'
                    ? 'Verified administrator authentication'
                    : 'Admin verification is required after registration'}
                </p>
              </div>
            </div>

            {portalRole !== 'admin' && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {portalRole === 'student' ? 'Student Login' : 'Teacher Login'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {portalRole === 'student' ? 'Student Register' : 'Teacher Register'}
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                {unauthorizedDomainHost && (
                  <div className="pl-6 space-y-2 text-xs text-red-900">
                    <p>
                      Active Firebase Project in this build:{' '}
                      <code className="px-1.5 py-0.5 bg-white border border-red-200 rounded font-mono font-bold text-red-950">
                        {firebaseConfig.projectId}
                      </code>{' '}
                      (<span className="font-mono">{firebaseConfig.authDomain}</span>)
                    </p>
                    <p>
                      1) If this is NOT your new Firebase project, update{' '}
                      <code className="font-mono font-semibold">firebase-applet-config.json</code> on GitHub with your new project&apos;s config.
                      <br />
                      2) Otherwise, open Firebase Console for{' '}
                      <strong>{firebaseConfig.projectId}</strong> →{' '}
                      <strong>Authentication → Settings → Authorized domains</strong> → click{' '}
                      <strong>Add domain</strong> and paste:
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="px-2 py-1 bg-white border border-red-200 rounded font-mono text-red-950 select-all">
                        {unauthorizedDomainHost}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(unauthorizedDomainHost);
                          setCopiedHost(true);
                          setTimeout(() => setCopiedHost(false), 2000);
                        }}
                        className="px-2 py-1 text-[11px] font-semibold bg-white border border-red-300 hover:bg-red-100 rounded inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedHost ? 'Copied' : 'Copy Domain'}
                      </button>
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
                      >
                        Open Firebase Authorized Domains
                      </a>
                    </div>
                  </div>
                )}
                {providerNotEnabled && (
                  <div className="pl-6 space-y-2 text-xs text-red-900">
                    <p>
                      To enable Email &amp; Password sign-in in Firebase project{' '}
                      <code className="px-1.5 py-0.5 bg-white border border-red-200 rounded font-mono font-bold text-red-950">
                        {firebaseConfig.projectId}
                      </code>
                      : open <strong>Authentication → Sign-in method → Add new provider → Email/Password</strong>, turn it <strong>Enable</strong>, and click <strong>Save</strong>.
                    </p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block px-2.5 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
                    >
                      Open Firebase Sign-in Providers
                    </a>
                  </div>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
                {infoMsg}
              </div>
            )}

            {firebaseUser && !userProfile && mode === 'login' && portalRole !== 'admin' && (
              <div className="mb-5 p-4 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">
                <p className="font-semibold">Complete Your Registration</p>
                <p className="mt-1 text-blue-800">
                  Signed in as {firebaseUser.email}. No {portalRole} profile was found yet—switch to
                  the Register tab to submit your details for Admin approval.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFullName(firebaseUser.displayName || '');
                    setMode('register');
                  }}
                  className="mt-3 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  Open Registration Form
                </button>
              </div>
            )}

            {mode === 'login' || portalRole === 'admin' ? (
              <div className="space-y-4">
                <p className="text-sm text-slate-600 leading-relaxed">
                  {portalRole === 'admin'
                    ? 'Sign in with your verified Administrator Email & Password or Google (Gmail) account.'
                    : `Sign in to your ${portalRole} profile using Email & Password or Google (Gmail).`}
                </p>

                <form onSubmit={handleEmailLoginSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        Password
                      </label>
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={() => void handleForgotPassword()}
                        className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-60 cursor-pointer"
                      >
                        {resetBusy ? 'Sending reset...' : 'Forgot Password?'}
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className={`w-full py-2.5 px-4 text-sm font-semibold text-white ${rolePrimaryBtn} disabled:opacity-60 rounded-lg transition-all inline-flex items-center justify-center gap-2 cursor-pointer`}
                  >
                    <KeyRound className="w-4 h-4" />
                    {busy ? 'Signing In...' : 'Sign In with Email & Password'}
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="shrink-0 mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Or
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleLoginClick()}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-all cursor-pointer"
                >
                  {busy
                    ? 'Authenticating...'
                    : `Continue with Google / Gmail (${portalRole === 'admin' ? 'Admin' : portalRole === 'teacher' ? 'Teacher' : 'Student'})`}
                </button>
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                {firebaseUser ? (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span>Authenticated email: <strong className="text-slate-900">{firebaseUser.email}</strong></span>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      Switch
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMethod('email');
                          setErrorMsg(null);
                        }}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          authMethod === 'email'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email &amp; Password
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMethod('google');
                          setErrorMsg(null);
                        }}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          authMethod === 'google'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Google (Gmail)
                      </button>
                    </div>

                    {authMethod === 'email' && (
                      <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Email Address
                          </label>
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Password (min 6 chars)
                            </label>
                            <div className="relative">
                              <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                minLength={6}
                                autoComplete="new-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Create password"
                                className="w-full px-3.5 py-2 pr-9 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                              >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Confirm Password
                            </label>
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Re-enter password"
                              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={portalRole === 'student' ? 'e.g. Ayesha Khan' : 'e.g. Prof. Tariq Mahmood'}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {portalRole === 'student' ? 'Enrolled Class' : 'Teaching Class Focus'}
                    </label>
                    <select
                      value={
                        singleLockedGrade
                          ? singleLockedGrade
                          : portalRole === 'student' &&
                              (!isSingleStudentGrade(grade) || !editionGrades.includes(grade as GradeLevel))
                            ? defaultEditionGrade
                            : grade
                      }
                      disabled={isSingleClassEdition}
                      onChange={(e) => setGrade(e.target.value as GradeLevel | 'All')}
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-700"
                    >
                      {editionGrades.map((g) => (
                        <option key={g} value={g}>
                          {GRADE_LABELS[g]}
                        </option>
                      ))}
                      {!isSingleClassEdition && portalRole === 'teacher' && (
                        <option value="All">
                          All ({isRestrictedEdition ? getEditionShortBadge(activeEdition) : '9th, 10th, 1st A, 2nd Year'})
                        </option>
                      )}
                    </select>
                    {isSingleClassEdition && singleLockedGrade ? (
                      <p className="text-[11px] text-blue-700 font-medium mt-1">
                        Locked to {GRADE_LABELS[singleLockedGrade]} on this portal.
                      </p>
                    ) : portalRole === 'student' ? (
                      <p className="text-[11px] text-slate-500 mt-1">
                        {isRestrictedEdition
                          ? `Select your class in ${editionLabel}. Each student account has one enrolled class.`
                          : 'Each student account is restricted to one enrolled class only.'}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {portalRole === 'student' ? 'Primary Stream / Subject' : 'Teaching Subject'}
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value as SubjectName | 'All')}
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {SUBJECT_GROUPS.map((group) => (
                        <optgroup key={group.label} label={group.label}>
                          {group.subjects.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      <option value="All">All Subjects (Sciences & Arts)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {portalRole === 'student' ? 'Roll Number / Student ID' : 'Faculty / Employee ID'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={portalRole === 'student' ? 'e.g. 9A-204' : 'e.g. FAC-PHYS-12'}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className={`w-full py-2.5 px-4 text-sm font-semibold text-white ${rolePrimaryBtn} disabled:opacity-60 rounded-lg transition-all cursor-pointer`}
                >
                  {busy
                    ? 'Submitting Registration...'
                    : firebaseUser
                      ? `Submit ${portalRole === 'student' ? 'Student' : 'Teacher'} Registration`
                      : authMethod === 'email'
                        ? `Register with Email & Password (${portalRole === 'student' ? 'Student' : 'Teacher'})`
                        : `Register with Google (${portalRole === 'student' ? 'Student' : 'Teacher'})`}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <DeveloperFooter />
    </div>
  );
}

function TopBar({
  onBack,
  portalRole,
  onSwitchPortal,
}: {
  onBack: () => void;
  portalRole: UserRole;
  onSwitchPortal: (role: UserRole) => void;
}) {
  const activeEdition = getActiveEditionClass();
  return (
    <header className="bg-white border-b border-slate-200">
      <div className="h-1 w-full bg-gradient-to-r from-blue-600 via-teal-500 to-amber-500" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>MeritExam</span>
          {activeEdition !== 'All' && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200 rounded">
              {getEditionShortBadge(activeEdition)}
            </span>
          )}
        </button>

        <nav className="flex items-center gap-5 text-sm font-medium">
          {(['student', 'teacher', 'admin'] as UserRole[]).map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => onSwitchPortal(role)}
              className={`capitalize whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b-2 transition-colors ${
                portalRole === role
                  ? role === 'student'
                    ? 'border-blue-700 text-blue-800 font-semibold'
                    : role === 'teacher'
                      ? 'border-teal-700 text-teal-800 font-semibold'
                      : 'border-amber-600 text-amber-800 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {role}
            </button>
          ))}
        </nav>

        <div className="w-20 hidden sm:block" />
      </div>
    </header>
  );
}
