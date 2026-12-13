"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SparklesIcon, UserRoundIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AvatarDetailsSheet } from "./avatar-details-sheet";
import { CreateAvatarDialog } from "./create-avatar-dialog";

// Predefined (stock) avatars shown to everyone. None yet.
const PREDEFINED_AVATARS = [];

export function AvatarsView() {
  const router = useRouter();
  const [avatars, setAvatars] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [selectedId, setSelectedId] = useState(null);

  function load() {
    return fetch("/api/avatars")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        setAvatars(data.avatars);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }

  useEffect(() => {
    load();
  }, []);

  const selected = avatars.find((a) => a.id === selectedId) ?? null;

  function openPersona(avatar) {
    setSelectedId(null);
    router.push(
      avatar.personaId
        ? `/dashboard/build/${encodeURIComponent(avatar.personaId)}`
        : `/dashboard/build?avatarId=${encodeURIComponent(avatar.id)}`,
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Avatars</h1>
          <p className="text-sm text-muted-foreground">
            Create avatars from a photo, then bring them to life with a persona.
          </p>
        </div>
        <CreateAvatarDialog
          onCreated={(avatar) => setAvatars((list) => [avatar, ...list])}
          onOpenPersona={openPersona}
        />
      </div>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-muted-foreground">
          Predefined avatars
        </h2>
        {PREDEFINED_AVATARS.length === 0 ? (
          <EmptyState
            icon={SparklesIcon}
            title="No predefined avatars yet"
            description="Ready-made avatars will appear here."
          />
        ) : null}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-medium text-muted-foreground">
          My avatars{status === "ready" && ` (${avatars.length})`}
        </h2>
        {status === "loading" && (
          <div className="flex justify-center py-12 text-muted-foreground">
            <Loader2Icon className="size-5 animate-spin" />
          </div>
        )}
        {status === "error" && (
          <EmptyState
            icon={UserRoundIcon}
            title="Couldn't load your avatars"
            action={
              <Button variant="outline" size="sm" onClick={load}>
                Try again
              </Button>
            }
          />
        )}
        {status === "ready" && avatars.length === 0 && (
          <EmptyState
            icon={UserRoundIcon}
            title="You haven't created any avatars"
            description='Click "Create avatar" to make your first one from a photo.'
          />
        )}
        {status === "ready" && avatars.length > 0 && (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {avatars.map((avatar) => (
              <li key={avatar.id}>
                <AvatarCard
                  avatar={avatar}
                  onClick={() => setSelectedId(avatar.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <AvatarDetailsSheet
        avatar={selected}
        onOpenChange={(open) => !open && setSelectedId(null)}
        onUpdated={(updated) =>
          setAvatars((list) =>
            list.map((a) => (a.id === updated.id ? updated : a)),
          )
        }
        onDeleted={(id) => {
          setSelectedId(null);
          setAvatars((list) => list.filter((a) => a.id !== id));
        }}
        onOpenPersona={openPersona}
      />
    </div>
  );
}

function AvatarCard({ avatar, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full flex-col overflow-hidden rounded-3xl bg-card text-left ring-1 ring-foreground/5 transition hover:ring-primary/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatar.imageUrl}
        alt={avatar.name}
        loading="lazy"
        className="aspect-square w-full object-cover transition group-hover:scale-[1.02]"
      />
      <div className="flex flex-col gap-1.5 p-3">
        <span className="truncate text-sm font-medium">{avatar.name}</span>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {avatar.id}
          </span>
          {!avatar.personaId && (
            <Badge variant="outline" className="shrink-0">
              No persona
            </Badge>
          )}
        </div>
      </div>
    </button>
  );
}

function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed px-6 py-10 text-center">
      <Icon className="size-6 text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
      {action}
    </div>
  );
}
