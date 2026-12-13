"use client";

import { useState } from "react";
import { Loader2Icon, Trash2Icon, VenetianMaskIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { CopyIdButton } from "./copy-id-button";

export function AvatarDetailsSheet({
  avatar,
  onOpenChange,
  onUpdated,
  onDeleted,
  onOpenPersona,
}) {
  return (
    <Sheet open={!!avatar} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md">
        {avatar && (
          // Keyed so the form resets when a different avatar is opened.
          <AvatarDetails
            key={avatar.id}
            avatar={avatar}
            onUpdated={onUpdated}
            onDeleted={onDeleted}
            onOpenPersona={onOpenPersona}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function AvatarDetails({ avatar, onUpdated, onDeleted, onOpenPersona }) {
  const [name, setName] = useState(avatar.name);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const trimmed = name.trim();
  const dirty = trimmed !== avatar.name;

  async function save(e) {
    e.preventDefault();
    if (!trimmed) {
      setError("Avatar name is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/avatars/${avatar.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't save changes.");
      onUpdated(data.avatar);
      toast.success("Avatar updated");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${avatar.name}"? This can't be undone.`))
      return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/avatars/${avatar.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      onDeleted(avatar.id);
      toast.success("Avatar deleted");
    } catch {
      setError("Couldn't delete the avatar.");
      setDeleting(false);
    }
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>Avatar details</SheetTitle>
        <SheetDescription>Edit your avatar and set up its persona.</SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar.imageUrl}
          alt={avatar.name}
          className="aspect-square w-full rounded-3xl object-cover ring-1 ring-foreground/10"
        />

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">
            Avatar ID
          </span>
          <div className="flex items-center gap-1">
            <code className="rounded-lg bg-muted px-2 py-1 font-mono text-xs">
              {avatar.id}
            </code>
            <CopyIdButton id={avatar.id} />
          </div>
        </div>

        <form onSubmit={save} className="flex flex-col gap-2">
          <Label htmlFor="edit-avatar-name">Name</Label>
          <div className="flex gap-2">
            <Input
              id="edit-avatar-name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
            />
            <Button type="submit" disabled={!dirty || saving}>
              {saving && (
                <Loader2Icon data-icon="inline-start" className="animate-spin" />
              )}
              Save
            </Button>
          </div>
        </form>

        <div className="flex flex-col gap-3 rounded-3xl bg-muted/60 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Persona</span>
            {avatar.personaId ? (
              <Badge>Linked</Badge>
            ) : (
              <Badge variant="outline">Not created</Badge>
            )}
          </div>
          {avatar.personaId ? (
            <Button variant="outline" onClick={() => onOpenPersona(avatar)}>
              <VenetianMaskIcon data-icon="inline-start" />
              View persona
            </Button>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                Give this avatar a voice and personality by creating a persona.
              </p>
              <Button onClick={() => onOpenPersona(avatar)}>
                <VenetianMaskIcon data-icon="inline-start" />
                Create persona
              </Button>
            </>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Created {new Date(avatar.createdAt).toLocaleString()}
        </p>

        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>

      <SheetFooter>
        <Button variant="destructive" onClick={remove} disabled={deleting}>
          {deleting ? (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          ) : (
            <Trash2Icon data-icon="inline-start" />
          )}
          Delete avatar
        </Button>
      </SheetFooter>
    </>
  );
}
