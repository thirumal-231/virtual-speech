"use client";

import { HandleSSOCallback } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

// Google/GitHub redirect back here. Clerk finishes the OAuth flow, then we
// send the user on (or back to sign-in/sign-up if more info is needed).
export default function SSOCallbackPage() {
  const router = useRouter();

  return (
    <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
      Signing you in…
      <HandleSSOCallback
        navigateToApp={({ session, decorateUrl }) => {
          if (session?.currentTask) {
            console.warn("Pending session task:", session.currentTask);
          }
          const url = decorateUrl("/dashboard");
          if (url.startsWith("http")) window.location.href = url;
          else router.push(url);
        }}
        navigateToSignIn={() => router.push("/sign-in")}
        navigateToSignUp={() => router.push("/sign-up")}
      />
    </div>
  );
}
