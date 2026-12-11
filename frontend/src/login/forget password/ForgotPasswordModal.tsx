import React, { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Check
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import './ForgotPasswordModal.css';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetSuccess?: () => void;
}

type Step = 'request' | 'verify' | 'new_password' | 'success';

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  isOpen,
  onClose,
  onResetSuccess
}) => {
  // Step navigation
  const [step, setStep] = useState<Step>('request');

  // Form input states
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // UI state
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Countdown timer for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Reset form when modal closes or opens
  useEffect(() => {
    if (!isOpen) {
      setTimeout(() => {
        setStep('request');
        setEmail('');
        setPhone('');
        setCode('');
        setNewPassword('');
        setConfirmPassword('');
        setErrorMessage(null);
        setResetToken(null);
      }, 250);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Real-time validations
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const isPasswordValid = newPassword.length >= 6;

  // 1. Submit email & phone to check in DB and receive OTP code
  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage('Please enter your registered email ID.');
      return;
    }

    if (!phone.trim()) {
      setErrorMessage('Please enter your registered mobile number.');
      return;
    }

    setLoading(true);

    try {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        reset_token: string;
      }>('/auth/forgot-password/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), phone: phone.trim() })
      });

      setResetToken(res.reset_token);
      setCode('');
      setResendCooldown(45);
      setStep('verify');
    } catch (err: any) {
      setErrorMessage(err.message || 'Verification failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Verify 6-digit OTP code sent to email
  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!code.trim() || code.trim().length !== 6) {
      setErrorMessage('Please enter the complete 6-digit verification code.');
      return;
    }

    if (!resetToken) {
      setErrorMessage('Verification session expired. Please start over.');
      setStep('request');
      return;
    }

    setLoading(true);

    try {
      await apiRequest('/auth/forgot-password/verify', {
        method: 'POST',
        body: JSON.stringify({ reset_token: resetToken, code: code.trim() })
      });

      setStep('new_password');
    } catch (err: any) {
      setErrorMessage(err.message || 'Invalid verification code. Please check your email.');
    } finally {
      setLoading(false);
    }
  };

  // Resend code trigger
  const handleResendCode = async () => {
    if (resendCooldown > 0 || !email || !phone) return;
    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        reset_token: string;
      }>('/auth/forgot-password/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), phone: phone.trim() })
      });

      setResetToken(res.reset_token);
      setCode('');
      setResendCooldown(45);
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to resend code right now.');
    } finally {
      setLoading(false);
    }
  };

  // 3. Set and save new password in DB
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!newPassword) {
      setErrorMessage('Please enter your new password.');
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage('New password must have at least 6 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please verify both fields.');
      return;
    }

    if (!resetToken) {
      setErrorMessage('Session expired. Please request a new code.');
      setStep('request');
      return;
    }

    setLoading(true);

    try {
      await apiRequest('/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({ reset_token: resetToken, new_password: newPassword })
      });

      setStep('success');
      if (onResetSuccess) {
        onResetSuccess();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fpm-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="fpm-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="fpm-top-glow" />

        {/* Close Button */}
        <button
          type="button"
          className="fpm-close-btn"
          onClick={onClose}
          aria-label="Close modal"
        >
          <X size={18} />
        </button>

        {/* Progress Dot Indicator */}
        <div className="fpm-step-pills">
          <div className={`fpm-step-dot ${step === 'request' ? 'active' : 'completed'}`} />
          <div className={`fpm-step-dot ${step === 'verify' ? 'active' : step === 'new_password' || step === 'success' ? 'completed' : ''}`} />
          <div className={`fpm-step-dot ${step === 'new_password' ? 'active' : step === 'success' ? 'completed' : ''}`} />
        </div>

        {/* ==============================================================
            STEP 1: IDENTITY VERIFICATION (EMAIL & PHONE)
            ============================================================== */}
        {step === 'request' && (
          <>
            <div className="fpm-header">
              <div className="fpm-icon-wrap">
                <KeyRound size={28} />
              </div>
              <h2 className="fpm-title">Forgot Password?</h2>
              <p className="fpm-subtitle">
                Enter your registered institutional email ID and mobile number to verify your account in the system.
              </p>
            </div>

            {errorMessage && (
              <div className="fpm-alert error" role="alert">
                <AlertCircle size={18} className="fpm-alert-icon" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleRequestCode} className="fpm-form" noValidate>
              <div className="fpm-field">
                <label className="fpm-label" htmlFor="fpm-email">
                  <span>Registered Email ID</span>
                </label>
                <div className="fpm-input-box">
                  <span className="fpm-input-icon">
                    <Mail size={17} />
                  </span>
                  <input
                    id="fpm-email"
                    type="email"
                    className="fpm-input"
                    placeholder="e.g. yashtomar12345y@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div className="fpm-field">
                <label className="fpm-label" htmlFor="fpm-phone">
                  <span>Registered Mobile Number</span>
                </label>
                <div className="fpm-input-box">
                  <span className="fpm-input-icon">
                    <Phone size={17} />
                  </span>
                  <input
                    id="fpm-phone"
                    type="tel"
                    className="fpm-input"
                    placeholder="e.g. 8375007604"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="fpm-submit-btn"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <div className="fpm-spinner" />
                    <span>Checking Database & Sending Code...</span>
                  </>
                ) : (
                  <>
                    <span>Send Verification Code</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>
          </>
        )}

        {/* ==============================================================
            STEP 2: ENTER VERIFICATION CODE SENT TO EMAIL
            ============================================================== */}
        {step === 'verify' && (
          <>
            <div className="fpm-header">
              <div className="fpm-icon-wrap">
                <ShieldCheck size={28} />
              </div>
              <h2 className="fpm-title">Enter Email Code</h2>
              <p className="fpm-subtitle">
                We sent a 6-digit security code to <span className="fpm-highlight-email">{email}</span>.
              </p>
            </div>

            {errorMessage && (
              <div className="fpm-alert error" role="alert">
                <AlertCircle size={18} className="fpm-alert-icon" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleVerifyCode} className="fpm-form" noValidate>
              <div className="fpm-field">
                <label className="fpm-label" htmlFor="fpm-code">
                  <span>6-Digit Security Code</span>
                </label>
                <div className="fpm-input-box">
                  <input
                    id="fpm-code"
                    type="text"
                    maxLength={6}
                    className="fpm-input fpm-otp-input"
                    placeholder="••••••"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    autoComplete="one-time-code"
                    autoFocus
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="fpm-submit-btn"
                disabled={loading || code.trim().length !== 6}
              >
                {loading ? (
                  <>
                    <div className="fpm-spinner" />
                    <span>Verifying Code...</span>
                  </>
                ) : (
                  <>
                    <span>Verify Code & Continue</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>

              <div className="fpm-secondary-row">
                <button
                  type="button"
                  className="fpm-text-btn"
                  onClick={() => setStep('request')}
                >
                  <ArrowLeft size={14} style={{ display: 'inline', marginRight: 4 }} />
                  Change Email / Phone
                </button>

                <button
                  type="button"
                  className="fpm-text-btn"
                  onClick={handleResendCode}
                  disabled={resendCooldown > 0 || loading}
                >
                  {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend Code'}
                </button>
              </div>
            </form>
          </>
        )}

        {/* ==============================================================
            STEP 3: NEW PASSWORD CREATION
            ============================================================== */}
        {step === 'new_password' && (
          <>
            <div className="fpm-header">
              <div className="fpm-icon-wrap">
                <Sparkles size={28} />
              </div>
              <h2 className="fpm-title">Set New Password</h2>
              <p className="fpm-subtitle">
                Enter your new password below. It will replace your old password immediately in the database.
              </p>
            </div>

            {errorMessage && (
              <div className="fpm-alert error" role="alert">
                <AlertCircle size={18} className="fpm-alert-icon" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleResetPassword} className="fpm-form" noValidate>
              <div className="fpm-field">
                <label className="fpm-label" htmlFor="fpm-new-pwd">
                  <span>New Password</span>
                </label>
                <div className="fpm-input-box">
                  <span className="fpm-input-icon">
                    <Lock size={17} />
                  </span>
                  <input
                    id="fpm-new-pwd"
                    type={showPassword ? 'text' : 'password'}
                    className="fpm-input"
                    placeholder="At least 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    autoFocus
                    required
                  />
                  <button
                    type="button"
                    className="fpm-eye-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="fpm-field">
                <label className="fpm-label" htmlFor="fpm-confirm-pwd">
                  <span>Confirm New Password</span>
                </label>
                <div className="fpm-input-box">
                  <span className="fpm-input-icon">
                    <Lock size={17} />
                  </span>
                  <input
                    id="fpm-confirm-pwd"
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="fpm-input"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="fpm-eye-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {passwordsMatch && (
                  <span className="fpm-match-hint fpm-match-ok">
                    <Check size={13} strokeWidth={3} />
                    <span>Passwords match</span>
                  </span>
                )}
                {passwordsMismatch && (
                  <span className="fpm-match-hint fpm-match-err">
                    <AlertCircle size={13} />
                    <span>Passwords do not match</span>
                  </span>
                )}
              </div>

              <button
                type="submit"
                className="fpm-submit-btn"
                disabled={loading || !isPasswordValid || !passwordsMatch}
              >
                {loading ? (
                  <>
                    <div className="fpm-spinner" />
                    <span>Updating Password in Database...</span>
                  </>
                ) : (
                  <>
                    <span>Save New Password & Finish</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>
          </>
        )}

        {/* ==============================================================
            STEP 4: SUCCESS CONFIRMATION
            ============================================================== */}
        {step === 'success' && (
          <div className="fpm-success-box">
            <div className="fpm-icon-wrap success">
              <CheckCircle2 size={36} />
            </div>
            <h2 className="fpm-title">Password Reset Complete!</h2>
            <p className="fpm-success-sub">
              Your new password has been stored successfully in the database. You can now sign in using your registration number and new password.
            </p>

            <button
              type="button"
              className="fpm-submit-btn"
              onClick={onClose}
            >
              <span>Back to Sign In</span>
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
