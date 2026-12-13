// Catalog of voices a persona can speak with. Shared by client and server.
// Swap or extend this list when a real TTS provider is wired up.
export const VOICES = [
  { id: "vc_aria", name: "Aria", gender: "Female", accent: "American", tone: "Warm, conversational" },
  { id: "vc_james", name: "James", gender: "Male", accent: "American", tone: "Calm, confident" },
  { id: "vc_olivia", name: "Olivia", gender: "Female", accent: "British", tone: "Clear, professional" },
  { id: "vc_henry", name: "Henry", gender: "Male", accent: "British", tone: "Deep, authoritative" },
  { id: "vc_maya", name: "Maya", gender: "Female", accent: "Indian", tone: "Friendly, upbeat" },
  { id: "vc_arjun", name: "Arjun", gender: "Male", accent: "Indian", tone: "Measured, articulate" },
  { id: "vc_chloe", name: "Chloe", gender: "Female", accent: "Australian", tone: "Bright, energetic" },
  { id: "vc_leo", name: "Leo", gender: "Male", accent: "Australian", tone: "Relaxed, casual" },
  { id: "vc_sam", name: "Sam", gender: "Neutral", accent: "American", tone: "Even, neutral" },
];

export function getVoice(id) {
  return VOICES.find((v) => v.id === id) ?? null;
}
