import { Suspense } from "react";
import { currentUser } from "@clerk/nextjs/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

async function Welcome() {
  const user = await currentUser();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome, {user?.firstName ?? "there"} 👋</CardTitle>
        <CardDescription>
          {user?.primaryEmailAddress?.emailAddress}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        This page is protected by Clerk. Only signed-in users can see it.
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  return (
    <div className="mx-auto w-full max-w-5xl p-6">
      <h1 className="mb-6 text-2xl font-semibold">Dashboard</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Welcome />
      </Suspense>
    </div>
  );
}
