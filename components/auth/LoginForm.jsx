'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { signIn } from 'next-auth/react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import RixaWordmark from '@/components/branding/RixaWordmark';
import styles from './LoginForm.module.css';

const ERROR_MESSAGES = {
  invalid_credentials:
    'The email or password entered does not match an active RIXA account.',
  rate_limited:
    'Too many consecutive sign-in attempts. Please wait a few minutes before trying again.',
  database_unconfigured:
    'PostgreSQL database connection is not configured. Configure DATABASE_URL to enable authentication.',
  database_schema_missing:
    'Database tables are not initialized yet. Run database migrations (prisma migrate deploy) and redeploy.',
  database_connection_failed:
    'Unable to connect to PostgreSQL. Verify your DATABASE_URL environment variable.',
  auth_secret_missing:
    'AUTH_SECRET is missing in server environment variables. Add AUTH_SECRET and redeploy.',
  Configuration:
    'Authentication service configuration error. Verify AUTH_SECRET and DATABASE_URL in your server environment variables.',
  validation_error:
    'Please enter a valid email address and a password of at least 8 characters.',
  CredentialsSignin:
    'Unable to sign in with those credentials. Please verify your email and password.',
};

export default function LoginForm({
  databaseConfigured,
  authSecretConfigured = true,
  initialMode = 'signin',
}) {
  const prefersReducedMotion = useReducedMotion();
  const videoRef = useRef(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (prefersReducedMotion) {
      videoEl.pause();
    } else {
      videoEl.play().catch(() => {});
    }
  }, [prefersReducedMotion]);

  const [mode, setMode] = useState(
    initialMode === 'signup' ? 'signup' : 'signin'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showRecoveryInfo, setShowRecoveryInfo] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const isSignup = mode === 'signup';

  function switchMode(nextMode) {
    setMode(nextMode);
    setErrorMessage('');
    setSuccessMessage('');
    setShowRecoveryInfo(false);
  }

  async function handleSignInSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!databaseConfigured) {
      setErrorMessage(ERROR_MESSAGES.database_unconfigured);
      return;
    }

    if (!email.trim() || password.length < 8) {
      setErrorMessage(ERROR_MESSAGES.validation_error);
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await signIn('credentials', {
        email: email.trim().toLowerCase(),
        password,
        rememberMe: String(rememberMe),
        redirect: false,
      });

      if (!result || result.error) {
        const message =
          ERROR_MESSAGES[result?.code] ||
          ERROR_MESSAGES[result?.error] ||
          ERROR_MESSAGES.CredentialsSignin;
        setErrorMessage(message);
        setIsSubmitting(false);
        return;
      }

      window.location.assign('/post-login');
    } catch {
      setErrorMessage(
        'A network or server error occurred while verifying your credentials.'
      );
      setIsSubmitting(false);
    }
  }

  async function handleSignUpSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!databaseConfigured) {
      setErrorMessage(
        'PostgreSQL database connection is not configured. Configure DATABASE_URL to register a student account.'
      );
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }

    if (!cleanEmail) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          password,
          confirmPassword,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setErrorMessage(payload.error || 'Unable to create student account.');
        setIsSubmitting(false);
        return;
      }

      setSuccessMessage('Student account created. Entering your dashboard...');

      const signInResult = await signIn('credentials', {
        email: cleanEmail,
        password,
        rememberMe: 'false',
        redirect: false,
      });

      if (!signInResult || signInResult.error) {
        const signInError =
          ERROR_MESSAGES[signInResult?.code] ||
          ERROR_MESSAGES[signInResult?.error] ||
          'Account created, but automatic sign-in failed. Verify AUTH_SECRET is configured and sign in below.';
        setSuccessMessage('');
        setErrorMessage(signInError);
        setMode('signin');
        setIsSubmitting(false);
        return;
      }

      window.location.assign('/student/dashboard');
    } catch {
      setErrorMessage(
        'A network or server error occurred while creating your account.'
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.page}>
      {/* Left Seamless Atelier Video Panel */}
      <aside className={styles.visualPanel} aria-label="RIXA Atelier Visual">
        {/* Real-time SVG unsharp filter to enhance fabric and needle clarity */}
        <svg className={styles.svgFilterDefs} aria-hidden="true">
          <defs>
            <filter id="rixa-video-clarify">
              <feConvolveMatrix
                order="3"
                kernelMatrix="0 -0.22 0 -0.22 1.88 -0.22 0 -0.22 0"
                preserveAlpha="true"
              />
            </filter>
          </defs>
        </svg>

        <div className={styles.animatedStage}>
          <video
            ref={videoRef}
            className={styles.atelierVideo}
            src="/videos/rixa-atelier.mp4"
            poster="/images/rixa-atelier-needle.jpg"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-label="Seamless looping video of satin garment stitching in the RIXA atelier"
          />
        </div>

        <div className={styles.visualOverlay} aria-hidden="true" />

        <div className={styles.visualContent}>
          <div className={styles.visualTopRow}>
            <Link href="/" className={styles.backHomeLink}>
              <ArrowLeft size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>Return to Showcase</span>
            </Link>

            <span className={styles.atelierMotionBadge}>
              <span className={styles.pulseDot} aria-hidden="true" />
              <span>Atelier Studio</span>
            </span>
          </div>

          <div className={styles.visualFooter}>
            <RixaWordmark
              tone="light"
              size="lg"
              subtitle="Costume Design & Fashion"
            />
            <p className={styles.brandStatement}>
              Every stitch, silhouette, and textile study transformed into an
              interactive digital garment experience.
            </p>
          </div>
        </div>
      </aside>

      {/* Right Warm Ivory Authentication Panel */}
      <main className={styles.formPanel}>
        <motion.div
          className={styles.formCard}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* RIXA Brand Logo + Student Access Pill */}
          <div className={styles.topBrand}>
            <div className={styles.logoLockup}>
              <Image
                src="/images/rixa-logo.jpg"
                alt="RIXA Logo"
                width={108}
                height={52}
                priority
                unoptimized
                className={styles.rixaGraphicLogo}
              />
            </div>
            <span className={styles.accessBadge}>STUDENT ACCESS</span>
          </div>

          {/* Sign In / Sign Up Mode Switcher */}
          <div
            className={styles.modeTabs}
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              onClick={() => switchMode('signin')}
              className={`${styles.modeTab} ${
                !isSignup ? styles.modeTabActive : ''
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              onClick={() => switchMode('signup')}
              className={`${styles.modeTab} ${
                isSignup ? styles.modeTabActive : ''
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className={styles.headingGroup}>
            <h1 className={styles.heading}>
              {isSignup ? 'Join RIXA Studio' : 'Welcome Back'}
            </h1>
            <p className={styles.subheading}>
              {isSignup
                ? 'Create your CDF student studio account to begin.'
                : 'Continue your creative journey.'}
            </p>
          </div>

          {(!databaseConfigured || !authSecretConfigured) && !errorMessage ? (
            <div className={styles.noticeBanner} role="status">
              <AlertCircle size={17} strokeWidth={1.7} aria-hidden="true" />
              <span>
                {!databaseConfigured ? (
                  <>
                    Database connection is not configured. Add{' '}
                    <code>DATABASE_URL</code> and <code>AUTH_SECRET</code> to
                    your environment to enable{' '}
                    {isSignup ? 'registration' : 'sign-in'}.
                  </>
                ) : (
                  <>
                    <code>AUTH_SECRET</code> is not configured in server
                    environment variables. Add <code>AUTH_SECRET</code> in your
                    deployment settings to enable sign-in.
                  </>
                )}
              </span>
            </div>
          ) : null}

          {errorMessage ? (
            <div className={styles.errorBanner} role="alert">
              <AlertCircle size={17} strokeWidth={1.7} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {successMessage ? (
            <div className={styles.successBanner} role="status">
              <CheckCircle2 size={17} strokeWidth={1.7} aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          ) : null}

          <form
            onSubmit={isSignup ? handleSignUpSubmit : handleSignInSubmit}
            className={styles.form}
            noValidate
          >
            {isSignup ? (
              <div className={styles.fieldGroup}>
                <label htmlFor="full-name" className={styles.label}>
                  Student Full Name
                </label>
                <div className={styles.inputWrapper}>
                  <User
                    size={17}
                    strokeWidth={1.6}
                    className={styles.inputIcon}
                    aria-hidden="true"
                  />
                  <input
                    id="full-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                    className={styles.input}
                  />
                </div>
              </div>
            ) : null}

            <div className={styles.fieldGroup}>
              <label htmlFor="email" className={styles.label}>
                Studio Account Email
              </label>
              <div className={styles.inputWrapper}>
                <Mail
                  size={17}
                  strokeWidth={1.6}
                  className={styles.inputIcon}
                  aria-hidden="true"
                />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@cdf-studio.edu"
                  className={styles.input}
                />
              </div>
            </div>

            <div className={styles.fieldGroup}>
              <label htmlFor="password" className={styles.label}>
                Password
              </label>
              <div className={styles.inputWrapper}>
                <Lock
                  size={17}
                  strokeWidth={1.6}
                  className={styles.inputIcon}
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    isSignup
                      ? 'Minimum 8 characters'
                      : 'Enter your password'
                  }
                  className={`${styles.input} ${styles.passwordInput}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className={styles.togglePasswordBtn}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff size={17} strokeWidth={1.6} aria-hidden="true" />
                  ) : (
                    <Eye size={17} strokeWidth={1.6} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {isSignup ? (
              <div className={styles.fieldGroup}>
                <label htmlFor="confirm-password" className={styles.label}>
                  Confirm Password
                </label>
                <div className={styles.inputWrapper}>
                  <Lock
                    size={17}
                    strokeWidth={1.6}
                    className={styles.inputIcon}
                    aria-hidden="true"
                  />
                  <input
                    id="confirm-password"
                    name="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className={`${styles.input} ${styles.passwordInput}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className={styles.togglePasswordBtn}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirmation password'
                        : 'Show confirmation password'
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={17} strokeWidth={1.6} aria-hidden="true" />
                    ) : (
                      <Eye size={17} strokeWidth={1.6} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.optionsRow}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowRecoveryInfo((prev) => !prev)}
                  className={styles.forgotBtn}
                >
                  Forgot password?
                </button>
              </div>
            )}

            {!isSignup && showRecoveryInfo ? (
              <div
                className={styles.recoveryBox}
                role="region"
                aria-label="Password assistance"
              >
                <p>
                  Contact your CDF studio coordinator or department
                  administrator to reset your account password.
                </p>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className={styles.submitBtn}
            >
              <span>
                {isSubmitting
                  ? isSignup
                    ? 'Creating Student Account...'
                    : 'Verifying Access...'
                  : isSignup
                  ? 'Create Student Account'
                  : 'Sign In'}
              </span>
              <ArrowRight size={17} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </form>

          <div className={styles.switchPrompt}>
            {isSignup ? (
              <span>
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={styles.switchLink}
                >
                  Sign In
                </button>
              </span>
            ) : (
              <span>
                New CDF student?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={styles.switchLink}
                >
                  Create a Student Account
                </button>
              </span>
            )}
          </div>

          <p className={styles.policyNote}>
            Public registration provisions Student Atelier accounts only. Staff
            and Administrator accounts are provisioned exclusively by authorized
            administrators.
          </p>
        </motion.div>
      </main>
    </div>
  );
}
