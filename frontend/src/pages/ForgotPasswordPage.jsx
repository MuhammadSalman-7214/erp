import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  clearPasswordResetSession,
  requestPasswordReset,
  resetPassword,
} from "../features/authSlice";
import { ArrowRight, KeyRound, Lock, Mail } from "lucide-react";
import AuthShell, { AuthField, AUTH_SUBMIT } from "../Components/AuthShell";

const ForgotPasswordPage = () => {
  const RESET_CODE_EXPIRY_SECONDS = 5 * 60;
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { pendingPasswordResetSession, isForgotPasswordLoading, isResetPasswordLoading } =
    useSelector((state) => state.auth);

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const expiredHandledRef = useRef(false);

  const resetSession = useMemo(
    () => pendingPasswordResetSession,
    [pendingPasswordResetSession],
  );
  const isResetStep = !!resetSession?.challengeId;

  const formatTimeLeft = (totalSeconds) => {
    const safeSeconds = Math.max(0, totalSeconds || 0);
    const minutes = Math.floor(safeSeconds / 60);
    const seconds = safeSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  };

  useEffect(() => {
    if (resetSession?.email) {
      setEmail(resetSession.email);
    }
  }, [resetSession]);

  useEffect(() => {
    if (!resetSession?.challengeId) {
      setSecondsLeft(0);
      expiredHandledRef.current = false;
      return;
    }

    const expiryTime =
      (resetSession.createdAt || Date.now()) +
      (resetSession.expiresIn || RESET_CODE_EXPIRY_SECONDS) * 1000;

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.ceil((expiryTime - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);

      if (remaining <= 0 && !expiredHandledRef.current) {
        expiredHandledRef.current = true;
        localStorage.removeItem("pendingPasswordResetSession");
        dispatch(clearPasswordResetSession());
        setOtp("");
        setPassword("");
        setConfirmPassword("");
        toast.error("Reset code expired. Please request a new one.");
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [dispatch, resetSession]);

  const handleRequestReset = async (event) => {
    event.preventDefault();

    if (!email.trim()) {
      toast.error("Please enter your email");
      return;
    }

    try {
      const result = await dispatch(
        requestPasswordReset({ email: email.trim() }),
      ).unwrap();

      toast.success(
        result?.challengeId
          ? `Reset code sent to ${result.maskedEmail || result.email}.`
          : "If an account exists, a reset code has been sent.",
      );
    } catch (error) {
      toast.error(error || "Unable to request password reset");
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();

    if (!resetSession?.challengeId) {
      toast.error("Reset session expired. Please request a new code.");
      return;
    }

    if (secondsLeft <= 0) {
      toast.error("Reset code expired. Please request a new code.");
      return;
    }

    if (!otp.trim()) {
      toast.error("Please enter the reset code");
      return;
    }

    if (!password || password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    try {
      await dispatch(
        resetPassword({
          challengeId: resetSession.challengeId,
          otp: otp.trim(),
          password,
          confirmPassword,
        }),
      ).unwrap();

      toast.success("Password reset successfully. Please log in.");
      dispatch(clearPasswordResetSession());
      navigate("/login", { replace: true });
    } catch (error) {
      toast.error(error || "Unable to reset password");
    }
  };

  const handleBackToLogin = () => {
    localStorage.removeItem("pendingPasswordResetSession");
    dispatch(clearPasswordResetSession());
    setEmail("");
    setOtp("");
    setPassword("");
    setConfirmPassword("");
    setSecondsLeft(0);
    expiredHandledRef.current = false;
    navigate("/login");
  };

  return (
    <AuthShell
      icon={KeyRound}
      title="Forgot password"
      subtitle="Request a reset code and create a new password in a secure step."
      footer={
        <button type="button" onClick={handleBackToLogin} className="text-center text-[13px] font-semibold text-souq-teal-label hover:underline">
          Back to login
        </button>
      }
    >
      {!isResetStep ? (
        <form onSubmit={handleRequestReset} className="flex flex-col gap-[18px]" noValidate>
          <AuthField
            id="fp-email"
            label="Email"
            icon={Mail}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <button type="submit" disabled={isForgotPasswordLoading} className={AUTH_SUBMIT}>
            {isForgotPasswordLoading ? "Sending code..." : "Send reset code"}
            <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="flex flex-col gap-[18px]" noValidate>
          <div className="rounded-xl border border-souq-teal-border bg-souq-teal-wash px-4 py-3">
            <p className="text-[13px] font-medium text-souq-ink-soft">
              Reset code sent to{" "}
              <span className="font-semibold text-souq-teal-label">{resetSession?.maskedEmail || resetSession?.email}</span>
            </p>
          </div>
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-souq-muted">Code expires in</span>
            <span
              className={`souq-pill ${secondsLeft <= 0 ? "souq-pill-red" : "souq-pill-amber"}`}
              style={{ minHeight: 24, paddingInline: 10 }}
              role="timer"
            >
              {secondsLeft <= 0 ? "Expired" : formatTimeLeft(secondsLeft)}
            </span>
          </div>
          <AuthField
            id="fp-otp"
            label="Reset code"
            type="text"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="Enter 6-digit code"
            inputClassName="text-center tracking-[0.35em]"
          />
          <AuthField
            id="fp-password"
            label="New password"
            icon={Lock}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter new password"
          />
          <AuthField
            id="fp-confirm"
            label="Confirm password"
            icon={Lock}
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
          />
          <button type="submit" disabled={isResetPasswordLoading} className={AUTH_SUBMIT}>
            {isResetPasswordLoading ? "Resetting..." : "Reset password"}
            <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </form>
      )}
    </AuthShell>
  );
};

export default ForgotPasswordPage;
