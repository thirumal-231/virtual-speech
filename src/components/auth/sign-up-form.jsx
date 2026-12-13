"use client";

import { useState } from "react";
import Link from "next/link";
import { useSignUp } from "@clerk/nextjs";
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

export function SignUpForm() {
  const { signUp, errors, fetchStatus } = useSignUp();
  const finalize = useFinalize();
  const [verifying, setVerifying] = useState(false);
  const busy = fetchStatus === "fetching";

  async function handleSubmit(formData) {
    const { error } = await signUp.password({
      emailAddress: formData.get("email"),
      password: formData.get("password"),
      firstName: formData.get("firstName") || undefined,
      lastName: formData.get("lastName") || undefined,
    });
    if (error) return;
    if (signUp.status === "complete") return finalize(signUp);

    const { error: sendError } = await signUp.verifications.sendEmailCode();
    if (!sendError) setVerifying(true);
  }

  async function handleVerify(formData) {
    const { error } = await signUp.verifications.verifyEmailCode({
      code: formData.get("code"),
    });
    if (!error && signUp.status === "complete") await finalize(signUp);
  }

  function startOver() {
    signUp.reset();
    setVerifying(false);
  }

  if (verifying) {
    return (
      <AuthCard
        title="Verify your email"
        description={`We sent a 6-digit code to ${signUp.emailAddress ?? "your email"}.`}
        footer={
          <Button type="button" variant="link" size="sm" onClick={startOver}>
            Use a different email
          </Button>
        }
      >
        <form onSubmit={onSubmit(handleVerify)} className="grid gap-4">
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
          <Button type="submit" disabled={busy}>Verify and continue</Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => signUp.verifications.sendEmailCode()}
          >
            Send a new code
          </Button>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      description="Get started with Virtual Speech."
      footer={
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <SocialButtons resource={signUp} disabled={busy} />
      <Divider />
      <form onSubmit={onSubmit(handleSubmit)} className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="firstName"
            label="First name"
            autoComplete="given-name"
            error={errors.fields.firstName}
          />
          <Field
            id="lastName"
            label="Last name"
            autoComplete="family-name"
            error={errors.fields.lastName}
          />
        </div>
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          required
          error={errors.fields.emailAddress}
        />
        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          error={errors.fields.password}
        />
        <GlobalErrors errors={errors} />
        {/* Clerk's bot protection renders its CAPTCHA here when needed. */}
        <div id="clerk-captcha" />
        <Button type="submit" disabled={busy}>Create account</Button>
      </form>
    </AuthCard>
  );
}
