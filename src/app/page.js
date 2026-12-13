import { Suspense } from "react";
import Link from "next/link";
import { Show, SignUpButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Virtual Speech</h1>
      <p className="max-w-md text-muted-foreground">
        Next.js + Clerk authentication + shadcn/ui.
      </p>
      <Suspense fallback={<div className="h-10" />}>
        <Show when="signed-out">
          <SignUpButton>
            <Button size="lg">Get started</Button>
          </SignUpButton>
        </Show>
        <Show when="signed-in">
          <Button
            size="lg"
            nativeButton={false}
            render={<Link href="/dashboard" />}
          >
            Go to dashboard
          </Button>
        </Show>
      </Suspense>
    </div>
  );
}
