"use client";

import { useState } from "react";
import Link from "next/link";
import { useSignIn } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import {
  AuthCard,
  Divider,
  Field,
  GlobalErrors,
  SocialButtons,
  onSubmit,
  useFinalize,
} from "./auth-shared";

// Pick the second factor to use: an authenticator app if the user has one,
// otherwise a code by email or SMS. New-device checks ("client trust") only
// offer email or phone codes.
function pickSecondFactor(signIn) {
  const strategies = (signIn.supportedSecondFactors ?? []).map((f) => f.strategy);
  for (const s of ["totp", "email_code", "phone_code"]) {
    if (strategies.includes(s)) return s;
  }
  return null;
}

async function sendSecondFactorCode(signIn) {
  const strategy = pickSecondFactor(signIn);
  if (strategy === "email_code") return signIn.mfa.sendEmailCode();
  if (strategy === "phone_code") return signIn.mfa.sendPhoneCode();
}

export function SignInForm() {
  const { signIn, errors, fetchStatus } = useSignIn();
  const finalize = useFinalize();
  const [email, setEmail] = useState("");
  const [resetting, setResetting] = useState(false);
  const busy = fetchStatus === "fetching";

  // Anything after a successful step: finish, or move on to a second factor.
  async function afterStep() {
    if (signIn.status === "complete") {
      await finalize(signIn);
    } else if (
      signIn.status === "needs_second_factor" ||
      signIn.status === "needs_client_trust"
    ) {
      await sendSecondFactorCode(signIn);
    }
  }

  async function handlePassword(formData) {
    const { error } = await signIn.password({
      emailAddress: formData.get("email"),
      password: formData.get("password"),
    });
    if (!error) await afterStep();
  }

  async function handleSecondFactor(formData) {
    const code = formData.get("code");
    const strategy = pickSecondFactor(signIn);
    const { error } =
      strategy === "totp"
        ? await signIn.mfa.verifyTOTP({ code })
        : strategy === "phone_code"
          ? await signIn.mfa.verifyPhoneCode({ code })
          : await signIn.mfa.verifyEmailCode({ code });
    if (!error) await afterStep();
  }

  async function startReset() {
    const { error } = await signIn.create({ identifier: email });
    if (error) return;
    const { error: sendError } = await signIn.resetPasswordEmailCode.sendCode();
    if (!sendError) setResetting(true);
  }

  async function handleResetCode(formData) {
    await signIn.resetPasswordEmailCode.verifyCode({ code: formData.get("code") });
  }

  async function handleNewPassword(formData) {
    const { error } = await signIn.resetPasswordEmailCode.submitPassword({
      password: formData.get("password"),
    });
    if (!error) {
      setResetting(false);
      await afterStep();
    }
  }

  function startOver() {
    signIn.reset();
    setResetting(false);
  }

  const backButton = (
    <Button type="button" variant="link" size="sm" onClick={startOver}>
      Back to sign in
    </Button>
  );

  // --- Step: choose a new password (after a reset code was verified) ---
  if (signIn.status === "needs_new_password") {
    return (
      <AuthCard footer={backButton} title="Set a new password" description="Choose a password you haven't used before.">
        <form onSubmit={onSubmit(handleNewPassword)} className="grid gap-4">
          <Field
            id="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            autoFocus
            error={errors.fields.password}
          />
          <GlobalErrors errors={errors} />
          <Button type="submit" disabled={busy}>Reset password</Button>
        </form>
      </AuthCard>
    );
  }

  // --- Step: second factor / new-device verification ---
  if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") {
    const strategy = pickSecondFactor(signIn);
    const description =
      strategy === "totp"
        ? "Enter the 6-digit code from your authenticator app."
        : signIn.status === "needs_client_trust"
          ? "You're signing in from a new device. We sent a code to confirm it's you."
          : "We sent you a verification code.";
    return (
      <AuthCard footer={backButton} title="Verify it's you" description={description}>
        <form onSubmit={onSubmit(handleSecondFactor)} className="grid gap-4">
          <Field
            id="code"
            label="Verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
            error={errors.fields.code}
          />
          <GlobalErrors errors={errors} />
          <Button type="submit" disabled={busy}>Verify</Button>
          {strategy !== "totp" && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => sendSecondFactorCode(signIn)}
            >
              Send a new code
            </Button>
          )}
        </form>
      </AuthCard>
    );
  }

  // --- Step: enter the password reset code ---
  if (resetting) {
    return (
      <AuthCard footer={backButton} title="Check your email" description={`We sent a reset code to ${email}.`}>
        <form onSubmit={onSubmit(handleResetCode)} className="grid gap-4">
          <Field
            id="code"
            label="Reset code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
            error={errors.fields.code}
          />
          <GlobalErrors errors={errors} />
          <Button type="submit" disabled={busy}>Continue</Button>
        </form>
      </AuthCard>
    );
  }

  // --- Step: email + password ---
  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to your Virtual Speech account."
      footer={
        <p className="text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href="/sign-up" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign up
          </Link>
        </p>
      }
    >
      <SocialButtons resource={signIn} disabled={busy} />
      <Divider />
      <form onSubmit={onSubmit(handlePassword)} className="grid gap-4">
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.fields.identifier}
        />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          error={errors.fields.password}
          action={
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
              disabled={!email || busy}
              title={email ? undefined : "Enter your email first"}
              onClick={startReset}
            >
              Forgot password?
            </button>
          }
        />
        <GlobalErrors errors={errors} />
        <Button type="submit" disabled={busy}>Sign in</Button>
      </form>
    </AuthCard>
  );
}
