"use client";

import { useEffect, useRef, useState } from "react";
import {
  CameraIcon,
  CheckCircle2Icon,
  ImageUpIcon,
  Loader2Icon,
  PlusIcon,
  RefreshCwIcon,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CameraCapture } from "./camera-capture";
import { CopyIdButton } from "./copy-id-button";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export function CreateAvatarDialog({ onCreated, onOpenPersona }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon data-icon="inline-start" />
        Create avatar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {/* Unmounted on close, so every open starts fresh. */}
          <CreateAvatarWizard
            onCreated={onCreated}
            onClose={() => setOpen(false)}
            onOpenPersona={(avatar) => {
              setOpen(false);
              onOpenPersona(avatar);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

const STEPS = ["Photo & name", "Create", "Done"];

function StepIndicator({ current }) {
  return (
    <ol className="flex items-center gap-2 text-xs">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-full border text-[10px] font-semibold",
              i < current && "border-primary bg-primary text-primary-foreground",
              i === current && "border-primary text-primary",
              i > current && "text-muted-foreground",
            )}
          >
            {i + 1}
          </span>
          <span
            className={cn(
              i === current ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {label}
          </span>
          {i < STEPS.length - 1 && <span className="h-px w-4 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function CreateAvatarWizard({ onCreated, onClose, onOpenPersona }) {
  const fileInputRef = useRef(null);
  const [mode, setMode] = useState("details"); // details | camera | done
  const [name, setName] = useState("");
  const [photo, setPhoto] = useState(null); // { file, url }
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);
  const [dragging, setDragging] = useState(false);

  // Free the preview URL when it is replaced or the wizard closes.
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);

  function choosePhoto(file) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError("Please choose a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Photo must be 5 MB or smaller.");
      return;
    }
    setError("");
    setPhoto({ file, url: URL.createObjectURL(file) });
    setMode("details");
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (!photo) return;
    if (!name.trim()) {
      setError("Give your avatar a name.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const body = new FormData();
      body.set("name", name.trim());
      body.set("image", photo.file);
      const res = await fetch("/api/avatars", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't create the avatar.");
      setCreated(data.avatar);
      setMode("done");
      onCreated(data.avatar);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === "done" && created) {
    return (
      <>
        <DialogHeader>
          <StepIndicator current={2} />
          <DialogTitle className="mt-4 flex items-center gap-2">
            <CheckCircle2Icon className="size-5 text-primary" />
            Avatar created
          </DialogTitle>
          <DialogDescription>
            {created.name} has been added to your avatars.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-4 rounded-3xl bg-muted/60 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={created.imageUrl}
            alt={created.name}
            className="size-20 rounded-2xl object-cover"
          />
          <div className="min-w-0 space-y-1.5">
            <p className="truncate font-medium">{created.name}</p>
            <div className="flex items-center gap-1">
              <code className="rounded-lg bg-background px-2 py-1 font-mono text-xs">
                {created.id}
              </code>
              <CopyIdButton id={created.id} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenPersona(created)}>
            Create persona
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form onSubmit={handleCreate} className="contents">
      <DialogHeader>
        <StepIndicator current={photo ? 1 : 0} />
        <DialogTitle className="mt-4">Create avatar</DialogTitle>
        <DialogDescription>
          Choose a photo or take a picture, then give your avatar a name.
        </DialogDescription>
      </DialogHeader>

      {mode === "camera" ? (
        <CameraCapture
          onCapture={choosePhoto}
          onCancel={() => setMode("details")}
        />
      ) : (
        <div className="flex flex-col gap-5">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED.join(",")}
            className="hidden"
            onChange={(e) => {
              choosePhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {photo ? (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                alt="Selected photo"
                className="size-28 rounded-3xl object-cover ring-1 ring-foreground/10"
              />
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <RefreshCwIcon data-icon="inline-start" />
                  Change photo
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setMode("camera")}
                >
                  <CameraIcon data-icon="inline-start" />
                  Retake
                </Button>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                choosePhoto(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "grid grid-cols-2 gap-3 rounded-3xl border border-dashed p-3 transition-colors",
                dragging && "border-primary bg-primary/5",
              )}
            >
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-2 rounded-2xl bg-muted/60 px-4 py-8 text-sm font-medium transition-colors hover:bg-muted"
              >
                <ImageUpIcon className="size-6 text-muted-foreground" />
                Choose a photo
                <span className="text-xs font-normal text-muted-foreground">
                  or drop it here
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMode("camera")}
                className="flex flex-col items-center gap-2 rounded-2xl bg-muted/60 px-4 py-8 text-sm font-medium transition-colors hover:bg-muted"
              >
                <CameraIcon className="size-6 text-muted-foreground" />
                Take a picture
                <span className="text-xs font-normal text-muted-foreground">
                  use your camera
                </span>
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="avatar-name">Avatar name</Label>
            <Input
              id="avatar-name"
              value={name}
              maxLength={60}
              placeholder="e.g. Professional me"
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
            />
          </div>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {mode !== "camera" && (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {photo && (
            <Button type="submit" disabled={submitting || !name.trim()}>
              {submitting && (
                <Loader2Icon data-icon="inline-start" className="animate-spin" />
              )}
              Create avatar
            </Button>
          )}
        </DialogFooter>
      )}
    </form>
  );
}
