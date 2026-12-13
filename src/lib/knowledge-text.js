import "server-only";
import { extractText as extractPdfText } from "unpdf";
import mammoth from "mammoth";

// Turns uploaded knowledge files into plain text and splits it into chunks
// small enough to embed (nomic-embed-text reads up to 2048 tokens; chunks of
// ~1200 characters stay far below that and keep retrieval precise).

export const CHUNK_CHARS = 1200;
export const CHUNK_OVERLAP = 200;

/** The file type can't be indexed (e.g. legacy .doc). */
export class UnsupportedDocumentError extends Error {
  constructor(message) {
    super(message);
    this.code = "unsupported_document";
  }
}

/**
 * Returns { kind, text } where kind is "csv" or "text". Throws
 * UnsupportedDocumentError for types we can't read.
 */
export async function extractDocumentText({ mime, data }) {
  const buffer = Buffer.from(data);
  switch (mime) {
    case "application/pdf": {
      const { text } = await extractPdfText(new Uint8Array(buffer));
      return { kind: "text", text: text.join("\n\n") };
    }
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
      const { value } = await mammoth.extractRawText({ buffer });
      return { kind: "text", text: value };
    }
    case "application/msword":
      throw new UnsupportedDocumentError(
        "Legacy .doc files can't be indexed. Save it as .docx or PDF and upload again.",
      );
    case "application/json": {
      const raw = buffer.toString("utf8");
      try {
        return { kind: "text", text: JSON.stringify(JSON.parse(raw), null, 2) };
      } catch {
        return { kind: "text", text: raw };
      }
    }
    case "text/csv":
      return { kind: "csv", text: buffer.toString("utf8") };
    default:
      return { kind: "text", text: buffer.toString("utf8") };
  }
}

function normalize(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Splits text that is longer than `max` at the best boundary available:
// sentence ends, then whitespace, then a hard cut.
function splitLong(text, max) {
  const parts = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("? "),
      window.lastIndexOf("! "),
      window.lastIndexOf("\n"),
    );
    if (cut < max * 0.5) cut = window.lastIndexOf(" ");
    if (cut < max * 0.5) cut = max - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Packs units (paragraphs, rows) into chunks of at most `size` characters,
// carrying the tail of each chunk into the next for context.
function pack(units, { size, overlap, joiner, header = "" }) {
  const budget = size - header.length;
  const pieces = units.flatMap((u) => (u.length > budget ? splitLong(u, budget) : [u]));
  const chunks = [];
  let current = [];
  let length = 0;

  for (const piece of pieces) {
    if (length > 0 && length + joiner.length + piece.length > budget) {
      chunks.push(header + current.join(joiner));
      // Keep trailing units that fit in the overlap budget.
      const carried = [];
      let carriedLength = 0;
      for (let i = current.length - 1; i >= 0; i--) {
        const add = current[i].length + joiner.length;
        if (carriedLength + add > overlap) break;
        carried.unshift(current[i]);
        carriedLength += add;
      }
      // Drop the overlap if it would push this chunk over budget.
      const fits = carriedLength + joiner.length + piece.length <= budget;
      current = fits ? carried : [];
      length = fits ? carriedLength : 0;
    }
    current.push(piece);
    length += (length > 0 ? joiner.length : 0) + piece.length;
  }
  if (current.length) chunks.push(header + current.join(joiner));
  return chunks;
}

/** Splits extracted text into chunks ready to embed. */
export function chunkDocument({ kind, text }, { size = CHUNK_CHARS, overlap = CHUNK_OVERLAP } = {}) {
  const clean = normalize(text);
  if (!clean) return [];

  if (kind === "csv") {
    // Repeat the header row in every chunk so each one is self-describing.
    const [head, ...rows] = clean.split("\n").filter((l) => l.trim());
    if (rows.length === 0) return splitLong(head, size);
    if (head.length > size / 2) return pack([head, ...rows], { size, overlap: 0, joiner: "\n" });
    return pack(rows, { size, overlap: 0, joiner: "\n", header: `${head}\n` });
  }

  const paragraphs = clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return pack(paragraphs, { size, overlap, joiner: "\n\n" });
}
