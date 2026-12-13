import { Suspense } from "react";
import { PersonaBuilder } from "@/components/personas/persona-builder";

export const metadata = { title: "Build persona · Virtual Speech" };

export default function BuildPage() {
  return (
    <Suspense>
      <PersonaBuilder />
    </Suspense>
  );
}
