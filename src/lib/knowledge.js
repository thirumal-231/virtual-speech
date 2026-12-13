// Knowledge-base upload rules. Shared by client and server.

// Extension -> stored MIME type.
export const KNOWLEDGE_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  log: "text/plain",
};
export const KNOWLEDGE_ACCEPT = Object.keys(KNOWLEDGE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");
// Kept under the proxy's 10 MB request-body buffer.
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENTS = 20;

export function fileExtension(filename) {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}
