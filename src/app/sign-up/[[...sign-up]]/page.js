import { Suspense } from "react";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata = { title: "Sign up · Virtual Speech" };

export default function SignUpPage() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Suspense>
        <SignUpForm />
      </Suspense>
    </div>
  );
}
