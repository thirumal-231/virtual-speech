"use client";

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const DEFAULT_REDIRECT = "/dashboard";

// Where to send the user after auth. Honors ?redirect_url= (set by the proxy
// when an unauthenticated user hits a protected page), but only same-origin paths.
export function useRedirectTarget() {
  const searchParams = useSearchParams();
  const raw = searchParams.get("redirect_url");
  if (!raw) return DEFAULT_REDIRECT;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return DEFAULT_REDIRECT;
    return url.pathname + url.search + url.hash;
  } catch {
    return DEFAULT_REDIRECT;
  }
}

// Returns a function that activates the session on a completed sign-in/sign-up
// resource and navigates to the redirect target.
export function useFinalize() {
  const router = useRouter();
  const destination = useRedirectTarget();

  return useCallback(
    (resource) =>
      resource.finalize({
        navigate: ({ session, decorateUrl }) => {
          if (session?.currentTask) {
            // Session tasks (e.g. forced password reset, choose organization)
            // aren't enabled for this app yet. Handle them here if you turn them on.
            console.warn("Pending session task:", session.currentTask);
          }
          // decorateUrl may return an absolute URL (Safari ITP support).
          const url = decorateUrl(destination);
          if (url.startsWith("http")) window.location.href = url;
          else router.push(url);
        },
      }),
    [router, destination],
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
    </svg>
  );
}

const PROVIDERS = [
  { strategy: "oauth_google", label: "Google", Icon: GoogleIcon },
  { strategy: "oauth_github", label: "GitHub", Icon: GitHubIcon },
];

// `resource` is either signIn or signUp; both expose sso().
export function SocialButtons({ resource, disabled }) {
  const destination = useRedirectTarget();
  return (
    <div className="grid grid-cols-2 gap-2">
      {PROVIDERS.map(({ strategy, label, Icon }) => (
        <Button
          key={strategy}
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() =>
            resource.sso({
              strategy,
              redirectUrl: destination,
              redirectCallbackUrl: "/sso-callback",
            })
          }
        >
          <Icon />
          {label}
        </Button>
      ))}
    </div>
  );
}

export function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function Field({ id, label, error, action, ...inputProps }) {
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      <Input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...inputProps}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error.longMessage ?? error.message}
        </p>
      )}
    </div>
  );
}

export function GlobalErrors({ errors }) {
  if (!errors?.global?.length) return null;
  return (
    <div role="alert" className="rounded-2xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {errors.global.map((e, i) => (
        <p key={i}>{e.longMessage ?? e.message}</p>
      ))}
    </div>
  );
}

export function AuthCard({ title, description, footer, children }) {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="text-center">
        <CardTitle className="text-xl">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
      {footer && <CardFooter className="justify-center">{footer}</CardFooter>}
    </Card>
  );
}

// Wrap a FormData handler for onSubmit. (A React 19 form `action` would reset
// every field after submit, wiping the user's input when Clerk returns an error.)
export function onSubmit(handler) {
  return (event) => {
    event.preventDefault();
    handler(new FormData(event.currentTarget));
  };
}
