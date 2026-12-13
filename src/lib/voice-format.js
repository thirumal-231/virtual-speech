// Display helpers for VoiceStudio voices. Shared by client and server.

const KIND_LABELS = { clone: "Cloned voice", design: "Designed voice" };

/** Name to show for a voice, including voices VoiceStudio can't provide. */
export function voiceName(voice) {
  if (!voice) return null;
  if (voice.name) return voice.name;
  return voice.status === "offline" ? "VoiceStudio offline" : "Voice unavailable";
}

/** One-line description: kind · language, or why the voice is unavailable. */
export function voiceDetails(voice) {
  if (!voice) return "";
  if (voice.status === "offline") return "Open VoiceStudio to use this voice.";
  if (voice.status === "missing") return "Not in VoiceStudio anymore. Choose another voice.";
  return [
    voice.isDemo ? "Demo voice" : KIND_LABELS[voice.kind] ?? "Voice",
    voice.language,
  ]
    .filter(Boolean)
    .join(" · ");
}
