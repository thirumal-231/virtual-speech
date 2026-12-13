"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AudioLinesIcon,
  FileTextIcon,
  Loader2Icon,
  PlusIcon,
  UserRoundIcon,
  VenetianMaskIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { voiceName } from "@/lib/voice-format";

export function PersonasView() {
  const [personas, setPersonas] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ready | error

  function load() {
    return fetch("/api/personas")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        setPersonas(data.personas);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Personas</h1>
          <p className="text-sm text-muted-foreground">
            Give your avatars a voice, personality and knowledge.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/dashboard/build" />}>
          <PlusIcon data-icon="inline-start" />
          New persona
        </Button>
      </div>

      {status === "loading" && (
        <div className="flex justify-center py-12 text-muted-foreground">
          <Loader2Icon className="size-5 animate-spin" />
        </div>
      )}
      {status === "error" && (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed px-6 py-12 text-center">
          <p className="text-sm font-medium">Couldn&apos;t load your personas</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setStatus("loading");
              load();
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {status === "ready" && personas.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed px-6 py-16 text-center">
          <VenetianMaskIcon className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">No personas yet</p>
          <p className="text-sm text-muted-foreground">
            Build one to give an avatar a prompt, a voice and a knowledge base.
          </p>
        </div>
      )}
      {status === "ready" && personas.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {personas.map((persona) => (
            <li key={persona.id}>
              <PersonaCard persona={persona} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PersonaCard({ persona }) {
  return (
    <Link
      href={`/dashboard/build/${persona.id}`}
      className="group flex w-full flex-col overflow-hidden rounded-3xl bg-card text-left ring-1 ring-foreground/5 transition hover:shadow-md hover:ring-primary/40 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      {persona.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={persona.avatar.imageUrl}
          alt={persona.avatar.name}
          loading="lazy"
          className="aspect-square w-full object-cover transition group-hover:scale-[1.02]"
        />
      ) : (
        <div className="flex aspect-square w-full items-center justify-center bg-muted">
          <UserRoundIcon className="size-8 text-muted-foreground" />
        </div>
      )}
      <div className="flex flex-col gap-1.5 p-3">
        <span className="truncate text-sm font-medium">{persona.name}</span>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1">
            <AudioLinesIcon className="size-3 shrink-0" />
            <span className="truncate">{voiceName(persona.voice) ?? "No voice"}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <FileTextIcon className="size-3" />
            {persona.documentCount}
          </span>
        </div>
      </div>
    </Link>
  );
}
