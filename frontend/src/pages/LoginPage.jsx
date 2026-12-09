import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { useDispatch, useSelector } from "react-redux";
import * as yup from "yup";
import {
  clearPendingOtpSession,
  login,
  verifyOtp,
} from "../features/authSlice";
import toast from "react-hot-toast";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail } from "lucide-react";
import {
  hasUnsafeInput,
  validateEmailInput,
  validatePasswordInput,
} from "../lib/formValidation";

const getDashboardPath = (role) => {
  if (role === "super_admin") return "/super-admin";
  return "/";
};

const OTP_BYPASS_EMAIL = process.env.REACT_APP_TEST_USER;

function LoginPage() {
  const { user, isLoginLoading, pendingOtpSession, isOtpVerifying } =
    useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(60);
  const expiredHandledRef = useRef(false);

  const schema = yup.object().shape({
    email: yup
      .string()
      .required("Email is required")
      .test("safe-email", "Email contains unsupported characters", (value) => {
        const result = validateEmailInput(value);
        return result.ok;
      }),
    password: yup
      .string()
      .min(6, "Password must be at least 6 characters")
      .max(128, "Password must be at most 128 characters")
      .required("Password is required")
      .test(
        "safe-password",
        "Password contains unsupported characters",
        (value) => {
          const result = validatePasswordInput(value || "");
          return result.ok;
        },
      ),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
    mode: "onChange",
    reValidateMode: "onChange",
  });

  const otpSession = useMemo(() => pendingOtpSession, [pendingOtpSession]);
  const isOtpStep = !!otpSession?.challengeId;
  const emailValue = String(watch("email") || "")
    .trim()
    .toLowerCase();
  const isOtpBypassEmail = emailValue === OTP_BYPASS_EMAIL;

  useEffect(() => {
    if (user?.role) {
      navigate(getDashboardPath(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (!otpSession?.challengeId) {
      setOtp("");
      setSecondsLeft(60);
      expiredHandledRef.current = false;
      return;
    }

    const expiryTime =
      (otpSession.createdAt || Date.now()) +
      (otpSession.expiresIn || 60) * 1000;

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.ceil((expiryTime - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);

      if (remaining <= 0 && !expiredHandledRef.current) {
        expiredHandledRef.current = true;
        localStorage.removeItem("pendingOtpSession");
        dispatch(clearPendingOtpSession());
        setOtp("");
        toast.error("OTP expired. Please sign in again to request a new code.");
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [dispatch, otpSession]);

  useEffect(() => {
    if (!isOtpStep) {
      expiredHandledRef.current = false;
    }
  }, [isOtpStep]);

  const handleLogin = async (data) => {
    try {
      const emailCheck = validateEmailInput(data.email);
      if (!emailCheck.ok) {
        toast.error(emailCheck.message);
        return;
      }

      const passwordCheck = validatePasswordInput(data.password);
      if (!passwordCheck.ok) {
        toast.error(passwordCheck.message);
        return;
      }

      const result = await dispatch(login(data)).unwrap();

      if (result?.otpRequired) {
        toast.success(
          `One time OTP sent to ${result.maskedEmail || result.email}. It expires in 1 minute.`,
        );
        return;
      }

      const userRole = result?.user?.role;
      toast.success(`Welcome back, ${result?.user?.name || "User"}!`);
      navigate(getDashboardPath(userRole), {
        replace: true,
      });
    } catch (error) {
      console.error("Error in Login:", error);
      toast.error(error || "Login failed. Please try again.");
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpSession?.challengeId) {
      toast.error("OTP session expired. Please sign in again.");
      return;
    }

    if (secondsLeft <= 0) {
      toast.error("OTP expired. Please sign in again.");
      return;
    }

    if (!otp.trim()) {
      toast.error("Please enter the OTP");
      return;
    }

    if (hasUnsafeInput(otp)) {
      toast.error("OTP contains unsupported characters");
      return;
    }

    try {
      const result = await dispatch(
        verifyOtp({
          challengeId: otpSession.challengeId,
          otp: otp.trim(),
        }),
      ).unwrap();

      toast.success(`Welcome back, ${result?.user?.name || "User"}!`);
      navigate(getDashboardPath(result?.user?.role), {
        replace: true,
      });
    } catch (error) {
      console.error("Error in OTP verification:", error);
      toast.error(error || "OTP verification failed. Please try again.");
    }
  };

  const onSubmit = async (data) => {
    if (isOtpStep) {
      await handleVerifyOtp();
      return;
    }

    await handleLogin(data);
  };

  const fieldBase =
    "flex min-h-[48px] items-center gap-2.5 rounded-xl border bg-white px-3.5 transition focus-within:border-souq-teal focus-within:shadow-[0_0_0_3px_rgba(2,199,176,0.16)]";
  const inputBase =
    "min-w-0 flex-1 bg-transparent text-sm text-souq-ink outline-none placeholder:text-souq-muted !normal-case";

  return (
    <div className="min-h-dvh bg-souq-page p-3 sm:p-5">
      <div className="mx-auto flex min-h-[calc(100dvh-24px)] max-w-[1440px] overflow-hidden rounded-[28px] border border-souq-line bg-white sm:min-h-[calc(100dvh-40px)]">
        {/* LEFT: brand panel */}
        <section
          aria-hidden="true"
          className="relative hidden flex-1 basis-1/2 flex-col items-center justify-center gap-9 overflow-hidden p-11 lg:flex"
          style={{
            background:
              "radial-gradient(90% 60% at 10% 0%, rgba(2,199,176,.30), rgba(2,199,176,0) 70%), radial-gradient(90% 70% at 100% 100%, rgba(25,152,253,.30), rgba(25,152,253,0) 70%), #F3FBFB",
          }}
        >
          <div className="relative text-center">
            <div className="text-[44px] font-bold leading-[1.1] tracking-[-0.02em] text-souq-ink">
              Streamline
            </div>
            <div className="bg-souq-primary bg-clip-text text-[44px] font-bold leading-[1.15] tracking-[-0.02em] text-transparent">
              Your Inventory.
            </div>
            <p className="mx-auto mt-3.5 max-w-[400px] text-sm leading-[21px] text-souq-muted">
              Purchase, receive, store, sell and dispatch in one simple system.
              Always know what you have and what you owe.
            </p>
          </div>

          <div className="relative w-full max-w-[480px] rounded-[22px] border border-souq-line bg-white p-[18px] shadow-[0_24px_60px_rgba(25,152,253,0.14)]">
            <div className="mb-3.5 flex items-center justify-between">
              <span className="text-sm font-semibold">Dashboard</span>
              <span className="rounded-lg bg-souq-teal-wash px-2 py-1 text-[11px] font-semibold text-souq-teal-label">
                Main Warehouse
              </span>
            </div>
            <div className="flex gap-2.5">
              {[
                ["Profit", "bg-souq-teal-wash", "text-souq-teal-label"],
                ["Receivable", "bg-souq-blue-wash", "text-souq-blue-ink"],
                ["Payable", "bg-souq-violet-wash", "text-souq-violet-ink"],
              ].map(([label, bg, ink]) => (
                <div key={label} className={`flex-1 rounded-[14px] px-3.5 py-3 ${bg}`}>
                  <div className={`text-[11px] font-semibold ${ink}`}>{label}</div>
                  <div className="mt-1 h-2 w-3/4 rounded bg-white/80" />
                  <div className="mt-1.5 h-2 w-1/2 rounded bg-white/60" />
                </div>
              ))}
            </div>
            <div className="mt-3.5 rounded-[14px] border border-souq-divider px-3.5 py-3">
              <div className="text-xs font-semibold">Sales &amp; Purchases</div>
              <div className="mt-2.5 flex h-24 items-end gap-2 border-b border-souq-divider">
                {[
                  [40, 26],
                  [52, 34],
                  [34, 44],
                  [60, 38],
                  [48, 56],
                ].map(([a, b], i) => (
                  <div key={i} className="flex flex-1 items-end justify-center gap-[3px]">
                    <i className="block w-[9px] rounded-t-[3px] bg-souq-teal-border" style={{ height: a }} />
                    <i className="block w-[9px] rounded-t-[3px] bg-souq-violet-border" style={{ height: b }} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT: form */}
        <section className="flex flex-1 basis-1/2 flex-col px-5 py-7 sm:px-11">
          <div className="flex flex-1 items-center justify-center pb-10">
            <div className="flex w-full max-w-[420px] flex-col gap-[18px]">
              <div className="text-center">
                <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-souq-primary">
                  <KeyRound size={26} strokeWidth={2} color="#062B3F" aria-hidden="true" />
                </div>
                <h1 className="text-[28px] font-bold tracking-[-0.02em] text-souq-ink">
                  Welcome back
                </h1>
                <p className="mt-1.5 text-sm text-souq-muted">
                  Sign in to manage your stock, sales and purchases
                </p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-[18px]" noValidate>
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-[13px] font-medium text-souq-ink">
                    Email <span className="text-[#EE4445]">*</span>
                  </label>
                  <div className={`${fieldBase} ${errors.email ? "border-red-400" : "border-souq-line"}`}>
                    <Mail size={18} strokeWidth={2} className="shrink-0 text-souq-muted" aria-hidden="true" />
                    <input
                      id="email"
                      type="email"
                      {...register("email")}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      style={{ textTransform: "none" }}
                      className={inputBase}
                      placeholder="you@example.com"
                    />
                  </div>
                  {errors.email && (
                    <p className="souq-field-error">{errors.email.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="password" className="mb-1.5 block text-[13px] font-medium text-souq-ink">
                    Password <span className="text-[#EE4445]">*</span>
                  </label>
                  <div className={`${fieldBase} ${errors.password ? "border-red-400" : "border-souq-line"}`}>
                    <Lock size={18} strokeWidth={2} className="shrink-0 text-souq-muted" aria-hidden="true" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      {...register("password")}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      style={{ textTransform: "none" }}
                      className={inputBase}
                      placeholder="Enter your password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-souq-muted hover:bg-souq-control hover:text-souq-ink"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="souq-field-error">{errors.password.message}</p>
                  )}
                </div>

                {isOtpStep && (
                  <div>
                    <div className="mb-3 rounded-xl border border-souq-teal-border bg-souq-teal-wash px-4 py-3">
                      <p className="text-[13px] font-medium text-souq-ink-soft">
                        One time OTP sent to your email{" "}
                        <span className="font-semibold text-souq-teal-label">
                          {otpSession?.maskedEmail || otpSession?.email}
                        </span>
                      </p>
                    </div>

                    <div className="mb-1.5 flex items-center justify-between">
                      <label htmlFor="otp" className="block text-[13px] font-medium text-souq-ink">
                        OTP
                      </label>
                      <span
                        className={`souq-pill ${secondsLeft <= 0 ? "souq-pill-red" : "souq-pill-amber"}`}
                        style={{ minHeight: 24, paddingInline: 10 }}
                        role="timer"
                      >
                        {secondsLeft <= 0 ? "Expired" : `${secondsLeft}s`}
                      </span>
                    </div>
                    <div className={`${fieldBase} border-souq-line`}>
                      <input
                        id="otp"
                        type="text"
                        value={otp}
                        onChange={(e) =>
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        placeholder="Enter 6-digit OTP"
                        style={{ textTransform: "none" }}
                        className={`${inputBase} text-center tracking-[0.35em]`}
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end text-[13px]">
                  <Link to="/forgot-password" className="font-semibold text-souq-teal-label hover:underline">
                    Forgot password?
                  </Link>
                </div>

                <button
                  type="submit"
                  className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-souq-primary text-[15px] font-semibold text-souq-on-brand transition hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-souq-blue-ink disabled:cursor-not-allowed disabled:opacity-70"
                  disabled={
                    isLoginLoading ||
                    isOtpVerifying ||
                    (isOtpStep && secondsLeft <= 0)
                  }
                >
                  {isOtpStep
                    ? isOtpVerifying
                      ? "Verifying OTP..."
                      : "Verify and continue"
                    : isLoginLoading
                      ? isOtpBypassEmail
                        ? "Logging in..."
                        : "Getting OTP..."
                      : isOtpBypassEmail
                        ? "Login"
                        : "Get OTP"}
                  <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-souq-muted">
            <span>
              Developed by{" "}
              <a
                href="https://devsouq.com/"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-souq-ink hover:underline"
              >
                DevSouq Technologies
              </a>
            </span>
            <span>© {new Date().getFullYear()} All rights reserved</span>
          </div>
        </section>
      </div>
    </div>
  );
}

export default LoginPage;
