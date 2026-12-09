import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { signup } from "../features/authSlice";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import toast from "react-hot-toast";
import { ArrowRight, Eye, EyeOff, Lock, Mail, User, UserPlus } from "lucide-react";
import {
  validateEmailInput,
  validatePasswordInput,
  validateTextInput,
} from "../lib/formValidation";
import AuthShell, { AuthField, AUTH_SUBMIT } from "../Components/AuthShell";

const getDashboardPath = (role) => {
  if (role === "super_admin") return "/super-admin";
  return "/";
};

function SignupPage() {
  const { user, isUserSignup } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const schema = yup.object().shape({
    name: yup
      .string()
      .required("Name is required")
      .test("safe-name", "Name contains unsupported characters", (value) => {
        const result = validateTextInput(value, "Name", {
          required: true,
          minLength: 2,
          maxLength: 80,
        });
        return result.ok;
      }),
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
      .test("safe-password", "Password contains unsupported characters", (value) => {
        const result = validatePasswordInput(value || "");
        return result.ok;
      }),
    // role: yup.string().required("Role is required"),
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: yupResolver(schema),
    mode: "onChange",
    reValidateMode: "onChange",
  });

  const onSubmit = async (data) => {
    try {
      const result = await dispatch(signup(data)).unwrap();

      // Redirect based on role after successful signup
      const userRole =
        result?.savedUser?.role || result?.user?.role || data.role;
      toast.success(
        `Account created successfully! Welcome, ${result?.savedUser?.name || result?.user?.name || data.name}!`,
      );
      navigate(getDashboardPath(userRole));
    } catch (error) {
      toast.error(error || "Signup failed. Please try again.");
    }
  };

  // Redirect if already logged in
  useEffect(() => {
    if (user?.role) {
      navigate(getDashboardPath(user.role));
    }
  }, [user, navigate]);

  return (
    <AuthShell
      icon={UserPlus}
      title="Create your account"
      subtitle="Start managing your stock, sales and purchases"
      footer={
        <p className="text-center text-[13px] text-souq-muted">
          Already have an account?
          <Link to="/login" className="ml-1 font-semibold text-souq-teal-label hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-[18px]" noValidate>
        <AuthField id="name" label="Name" icon={User} type="text" placeholder="Your name" error={errors.name?.message} {...register("name")} />
        <AuthField id="email" label="Email" icon={Mail} type="email" placeholder="you@example.com" error={errors.email?.message} {...register("email")} />
        <AuthField
          id="password"
          label="Password"
          icon={Lock}
          type={showPassword ? "text" : "password"}
          placeholder="Enter your password"
          error={errors.password?.message}
          {...register("password")}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-souq-muted hover:bg-souq-control hover:text-souq-ink"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
            </button>
          }
        />
        <button type="submit" className={AUTH_SUBMIT} disabled={isUserSignup}>
          {isUserSignup ? "Signing up..." : "Sign up"}
          <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </form>
    </AuthShell>
  );
}

export default SignupPage;
