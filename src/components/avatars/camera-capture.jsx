"use client";

import { useEffect, useRef, useState } from "react";
import { CameraIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Live webcam preview; calls onCapture(file) with a JPEG snapshot. */
export function CameraCapture({ onCapture, onCancel }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState("starting"); // starting | ready | error
  const [error, setError] = useState("");

  useEffect(() => {
    let stream;
    let cancelled = false;

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        videoRef.current.srcObject = s;
        setStatus("ready");
      })
      .catch((err) => {
        setStatus("error");
        setError(
          err?.name === "NotAllowedError"
            ? "Camera access was blocked. Allow it in your browser settings, or upload a photo instead."
            : "Couldn't start the camera. Upload a photo instead.",
        );
      });

    if (!navigator.mediaDevices) {
      queueMicrotask(() => {
        setStatus("error");
        setError("This browser can't access a camera. Upload a photo instead.");
      });
    }

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    // Match the mirrored preview the user saw.
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (blob)
          onCapture(new File([blob], "camera.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square overflow-hidden rounded-3xl bg-muted">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="size-full -scale-x-100 object-cover"
        />
        {status !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
            {status === "starting" ? (
              <Loader2Icon className="size-5 animate-spin" />
            ) : (
              error
            )}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Back
        </Button>
        <Button onClick={capture} disabled={status !== "ready"}>
          <CameraIcon data-icon="inline-start" />
          Take picture
        </Button>
      </div>
    </div>
  );
}
