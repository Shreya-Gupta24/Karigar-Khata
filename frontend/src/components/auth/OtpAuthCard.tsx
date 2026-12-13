"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignIn, SignUp, useSignIn, useSignUp } from "@clerk/nextjs";
import { Mail, Phone, Scale, ShieldCheck, ArrowLeft } from "lucide-react";

type AuthMode = "sign-in" | "sign-up";
type AuthMethod = "phone" | "email";

interface OtpAuthCardProps {
  mode: AuthMode;
  initialMethod?: AuthMethod;
}

function normalizePhoneE164(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, "");
  if (cleaned.startsWith("+")) return cleaned;
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}

function formatClerkErrorMessage(err: {
  code?: string;
  message?: string;
  longMessage?: string;
}): string {
  const raw = err.longMessage || err.message || "Authentication failed.";
  const lower = raw.toLowerCase();
  if (
    lower.includes("phone_number") ||
    lower.includes("phone_code") ||
    lower.includes("not enabled") ||
    err.code === "form_param_unknown"
  ) {
    return `${raw} — Enable "Phone number" in Clerk Dashboard → User & authentication → Email, phone, username.`;
  }
  return raw;
}

export function OtpAuthCard({
  mode,
  initialMethod = "phone",
}: OtpAuthCardProps) {
  const router = useRouter();
  const { signIn, fetchStatus: signInFetchStatus } = useSignIn();
  const { signUp, fetchStatus: signUpFetchStatus } = useSignUp();

  const [method, setMethod] = useState<AuthMethod>(initialMethod);
  const [useClerkWidget, setUseClerkWidget] = useState(false);

  const [phoneInput, setPhoneInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [otpCode, setOtpCode] = useState("");

  const [step, setStep] = useState<"enter-identifier" | "verify-otp">(
    "enter-identifier"
  );
  const [activeFlow, setActiveFlow] = useState<AuthMode>(mode);
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLoading =
    busy || signInFetchStatus === "fetching" || signUpFetchStatus === "fetching";

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (method === "phone") {
      const e164 = normalizePhoneE164(phoneInput);
      if (!/^\+\d{8,15}$/.test(e164)) {
        setError(
          "Enter a valid 10-digit Indian mobile number or international number with country code (e.g., +919830011223)."
        );
        return;
      }

      setBusy(true);
      try {
        if (mode === "sign-in") {
          const res = await signIn.phoneCode.sendCode({ phoneNumber: e164 });
          if (!res.error) {
            setActiveFlow("sign-in");
            setSentTo(e164);
            setStep("verify-otp");
            return;
          }
          if (res.error.code === "form_identifier_not_found") {
            const upRes = await signUp.create({
              phoneNumber: e164,
              strategy: "phone_code",
            });
            if (upRes.error) {
              setError(formatClerkErrorMessage(upRes.error));
              return;
            }
            setActiveFlow("sign-up");
            setSentTo(e164);
            setStep("verify-otp");
            return;
          }
          setError(formatClerkErrorMessage(res.error));
          return;
        } else {
          const upRes = await signUp.create({
            phoneNumber: e164,
            strategy: "phone_code",
          });
          if (!upRes.error) {
            setActiveFlow("sign-up");
            setSentTo(e164);
            setStep("verify-otp");
            return;
          }
          if (upRes.error.code === "form_identifier_exists") {
            const inRes = await signIn.phoneCode.sendCode({
              phoneNumber: e164,
            });
            if (inRes.error) {
              setError(formatClerkErrorMessage(inRes.error));
              return;
            }
            setActiveFlow("sign-in");
            setSentTo(e164);
            setStep("verify-otp");
            return;
          }
          setError(formatClerkErrorMessage(upRes.error));
          return;
        }
      } finally {
        setBusy(false);
      }
    }

    // Email OTP flow
    const email = emailInput.trim();
    if (!email || !email.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "sign-in") {
        const res = await signIn.emailCode.sendCode({ emailAddress: email });
        if (!res.error) {
          setActiveFlow("sign-in");
          setSentTo(email);
          setStep("verify-otp");
          return;
        }
        if (res.error.code === "form_identifier_not_found") {
          const createRes = await signUp.create({ emailAddress: email });
          if (createRes.error) {
            setError(formatClerkErrorMessage(createRes.error));
            return;
          }
          const sendRes = await signUp.verifications.sendEmailCode();
          if (sendRes.error) {
            setError(formatClerkErrorMessage(sendRes.error));
            return;
          }
          setActiveFlow("sign-up");
          setSentTo(email);
          setStep("verify-otp");
          return;
        }
        setError(formatClerkErrorMessage(res.error));
        return;
      } else {
        const createRes = await signUp.create({ emailAddress: email });
        if (!createRes.error) {
          const sendRes = await signUp.verifications.sendEmailCode();
          if (sendRes.error) {
            setError(formatClerkErrorMessage(sendRes.error));
            return;
          }
          setActiveFlow("sign-up");
          setSentTo(email);
          setStep("verify-otp");
          return;
        }
        if (createRes.error.code === "form_identifier_exists") {
          const inRes = await signIn.emailCode.sendCode({ emailAddress: email });
          if (inRes.error) {
            setError(formatClerkErrorMessage(inRes.error));
            return;
          }
          setActiveFlow("sign-in");
          setSentTo(email);
          setStep("verify-otp");
          return;
        }
        setError(formatClerkErrorMessage(createRes.error));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const code = otpCode.trim();
    if (code.length < 4) {
      setError("Enter the 6-digit OTP code.");
      return;
    }

    setBusy(true);
    try {
      if (activeFlow === "sign-in") {
        const verifyRes =
          method === "phone"
            ? await signIn.phoneCode.verifyCode({ code })
            : await signIn.emailCode.verifyCode({ code });

        if (verifyRes.error) {
          setError(formatClerkErrorMessage(verifyRes.error));
          return;
        }

        if (signIn.status === "complete") {
          const fin = await signIn.finalize();
          if (fin.error) {
            setError(formatClerkErrorMessage(fin.error));
            return;
          }
          router.replace("/");
          return;
        }

        setError(
          `Sign-in requires additional step (${signIn.status ?? "unknown"}). Try the standard Clerk form below.`
        );
      } else {
        const verifyRes =
          method === "phone"
            ? await signUp.verifications.verifyPhoneCode({ code })
            : await signUp.verifications.verifyEmailCode({ code });

        if (verifyRes.error) {
          setError(formatClerkErrorMessage(verifyRes.error));
          return;
        }

        if (signUp.status === "complete") {
          const fin = await signUp.finalize();
          if (fin.error) {
            setError(formatClerkErrorMessage(fin.error));
            return;
          }
          router.replace("/onboarding");
          return;
        }

        setError(
          `Sign-up requires additional fields (${signUp.missingFields.join(", ") || signUp.status}). Try the standard Clerk form below.`
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setError(null);
    setBusy(true);
    try {
      if (activeFlow === "sign-in") {
        const res =
          method === "phone"
            ? await signIn.phoneCode.sendCode()
            : await signIn.emailCode.sendCode();
        if (res.error) setError(formatClerkErrorMessage(res.error));
      } else {
        const res =
          method === "phone"
            ? await signUp.verifications.sendPhoneCode()
            : await signUp.verifications.sendEmailCode();
        if (res.error) setError(formatClerkErrorMessage(res.error));
      }
    } finally {
      setBusy(false);
    }
  }

  function resetStep(nextMethod?: AuthMethod) {
    if (nextMethod) setMethod(nextMethod);
    setStep("enter-identifier");
    setOtpCode("");
    setError(null);
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900 flex flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2 text-stone-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white">
              <Scale className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight">
              Karigar Khata
            </span>
          </Link>
          <Link
            href={mode === "sign-in" ? "/sign-up" : "/sign-in"}
            className="text-xs font-semibold text-amber-800 hover:underline"
          >
            {mode === "sign-in"
              ? "New user? Create Khata"
              : "Already have a Khata? Sign In"}
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 lg:px-8">
        {useClerkWidget ? (
          <div className="mx-auto w-full max-w-md space-y-4">
            <button
              type="button"
              onClick={() => setUseClerkWidget(false)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Phone OTP / Email OTP
            </button>
            <div className="flex justify-center">
              {mode === "sign-in" ? (
                <SignIn routing="path" path="/sign-in" />
              ) : (
                <SignUp routing="path" path="/sign-up" />
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left info panel (desktop context) */}
            <div className="order-2 space-y-5 lg:order-1 lg:col-span-6">
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                Built for Bowbazar &amp; Indian Jewellery Workshops
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
                Transparent gold tracking for both Shop Counter &amp; Bench.
              </h2>
              <p className="text-sm leading-relaxed text-stone-600">
                Sign in securely with your mobile number OTP or email address.
                Both the Jeweller and Karigar share one immutable timeline with
                photo &amp; voice proof.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="text-xs font-bold text-amber-800">
                    For Karigars (No Email Needed)
                  </div>
                  <p className="mt-1 text-xs text-stone-600">
                    Verify weights in Bengali, Hindi, or English and build your
                    portable Work Passport.
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <div className="text-xs font-bold text-emerald-700">
                    For Jewellers
                  </div>
                  <p className="mt-1 text-xs text-stone-600">
                    Voice-to-ledger gold issues, wedding deadline alerts, and
                    refiner scrap batch splits.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Auth Card (appears first on mobile) */}
            <div className="order-1 mx-auto w-full max-w-md lg:order-2 lg:col-span-6 lg:max-w-lg">
              <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              <span>Two-Party Verified Gold Ledger</span>
            </div>
            <h1 className="mt-2 text-xl font-bold text-stone-900">
              {mode === "sign-in"
                ? "Sign in to Karigar Khata"
                : "Create your Karigar Khata"}
            </h1>
            <p className="mt-1 text-xs text-stone-600">
              Karigars can sign in with just their mobile number OTP — no email
              address required.
            </p>

            {/* Method Tabs */}
            <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => resetStep("phone")}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  method === "phone"
                    ? "bg-white text-amber-800 shadow-xs border border-amber-200"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Phone className="h-3.5 w-3.5" />
                Phone OTP
              </button>
              <button
                type="button"
                onClick={() => resetStep("email")}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  method === "email"
                    ? "bg-white text-amber-800 shadow-xs border border-amber-200"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Email OTP
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {step === "enter-identifier" ? (
              <form onSubmit={handleSendOtp} className="mt-5 space-y-4">
                {method === "phone" ? (
                  <div>
                    <label
                      htmlFor="auth-phone"
                      className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Mobile Number (India +91)
                    </label>
                    <div className="mt-1.5 flex items-center rounded-xl border border-stone-300 bg-white focus-within:border-amber-600">
                      <span className="border-r border-stone-200 bg-stone-50 px-3 py-3 font-mono text-sm font-semibold text-stone-600 rounded-l-xl">
                        +91
                      </span>
                      <input
                        id="auth-phone"
                        type="tel"
                        inputMode="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="9830011223"
                        className="w-full px-3.5 py-3 font-mono text-base text-stone-900 focus:outline-none rounded-r-xl"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-stone-500">
                      Enter 10 digits (automatically prefixed with +91) or full
                      country code starting with +.
                    </p>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                    />
                  </div>
                )}

                <div id="clerk-captcha" />

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[48px] rounded-xl bg-amber-700 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {isLoading ? "Sending OTP..." : "Send Verification OTP"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  OTP sent to{" "}
                  <strong className="font-mono">{sentTo}</strong>.
                </div>

                <div>
                  <label
                    htmlFor="auth-otp"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Enter 6-Digit OTP
                  </label>
                  <input
                    id="auth-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-center font-mono text-xl font-bold tracking-[0.35em] text-stone-900 focus:border-amber-600 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {isLoading ? "Verifying..." : "Verify & Continue"}
                </button>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => resetStep()}
                    className="font-semibold text-stone-600 hover:text-stone-900 cursor-pointer"
                  >
                    Change {method === "phone" ? "number" : "email"}
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void handleResend()}
                    className="font-semibold text-amber-800 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    Resend OTP
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 border-t border-stone-100 pt-4 text-center">
              <button
                type="button"
                onClick={() => setUseClerkWidget(true)}
                className="text-xs font-medium text-stone-500 hover:text-stone-800 underline cursor-pointer"
              >
                Use standard Clerk {mode === "sign-in" ? "sign-in" : "sign-up"}{" "}
                widget instead
              </button>
            </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
