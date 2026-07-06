import fs from "fs/promises";
import path from "path";
import { uploadLimits } from "@/lib/env";
import { demoUploadRules } from "@/lib/demo-content";

export type FileMetadata = {
  file?: File;
  kind: "image" | "video" | "document";
  extension: string;
  mimeType: string;
  sizeBytes: number;
};

export type DetectedFile = FileMetadata;

const accepted = demoUploadRules;
const bannedInnerExtensions = [".php", ".phtml", ".phar", ".js", ".html", ".sh", ".bash", ".exe", ".dll", ".cgi"];
const mp4Brands = ["isom", "iso2", "avc1", "mp41", "mp42", "M4V ", "qt  "];
const maxSignatureBytes = 64;

const imageSignatures = [
  { kind: "image" as const, mime: "image/jpeg", ext: [".jpg", ".jpeg"], magic: [0xff, 0xd8, 0xff] },
  { kind: "image" as const, mime: "image/png", ext: [".png"], magic: [0x89, 0x50, 0x4e, 0x47] },
  { kind: "image" as const, mime: "image/gif", ext: [".gif"], ascii: "GIF8" },
  { kind: "image" as const, mime: "image/webp", ext: [".webp"], asciiAt: { offset: 8, text: "WEBP" } },
];

function hasMagic(bytes: Uint8Array, expected: number[]) {
  return expected.every((byte, index) => bytes[index] === byte);
}

function hasAscii(bytes: Uint8Array, text: string, offset = 0) {
  return text.split("").every((char, index) => bytes[index + offset] === char.charCodeAt(0));
}

function hasSuspiciousInnerExtension(fileName: string) {
  const lowered = fileName.toLowerCase();
  const ext = path.extname(lowered);
  const remainder = lowered.slice(0, lowered.length - ext.length);
  return bannedInnerExtensions.some((value) => remainder.endsWith(value));
}

function detectVideo(bytes: Uint8Array, extension: string, declaredMime: string) {
  if (extension === ".webm" && hasMagic(bytes, [0x1a, 0x45, 0xdf, 0xa3]) && declaredMime === "video/webm") {
    return { kind: "video" as const, mimeType: "video/webm", extension };
  }

  if (bytes.length >= 12 && hasAscii(bytes, "ftyp", 4)) {
    const brand = Buffer.from(bytes.slice(8, 12)).toString("ascii");
    if (extension === ".mov" && declaredMime === "video/quicktime" && (brand === "qt  " || mp4Brands.includes(brand))) {
      return { kind: "video" as const, mimeType: "video/quicktime", extension };
    }
    if (extension === ".mp4" && declaredMime === "video/mp4" && mp4Brands.includes(brand)) {
      return { kind: "video" as const, mimeType: "video/mp4", extension };
    }
  }

  return null;
}

function detectDocument(bytes: Uint8Array, extension: string, declaredMime: string) {
  if (extension === ".pdf" && declaredMime === "application/pdf" && hasAscii(bytes, "%PDF")) {
    return { kind: "document" as const, mimeType: "application/pdf", extension };
  }
  return null;
}

export function guessMimeType(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();
  switch (extension) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".mp4":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".mov":
      return "video/quicktime";
    case ".pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

function detectBySignature(fileName: string, mimeType: string, sizeBytes: number, bytes: Uint8Array) {
  const extension = path.extname(fileName).toLowerCase();
  if (hasSuspiciousInnerExtension(fileName)) {
    return { errors: [`${fileName}: file name contains a blocked double extension.`], metadata: null as FileMetadata | null };
  }

  const imageMatch = imageSignatures.find((signature) => {
    if (signature.magic) return hasMagic(bytes, signature.magic);
    if (signature.ascii) return hasAscii(bytes, signature.ascii);
    if (signature.asciiAt) return hasAscii(bytes, signature.asciiAt.text, signature.asciiAt.offset);
    return false;
  });

  let detected: Omit<FileMetadata, "sizeBytes"> | null = null;
  if (imageMatch && accepted.acceptedImages.includes(mimeType) && imageMatch.ext.includes(extension)) {
    detected = { kind: "image", extension, mimeType };
  } else {
    detected = detectVideo(bytes, extension, mimeType) || detectDocument(bytes, extension, mimeType);
  }

  if (!detected) {
    return { errors: [`${fileName}: unsupported or invalid file type.`], metadata: null as FileMetadata | null };
  }

  const maxMb =
    detected.kind === "image" ? uploadLimits.imageMb : detected.kind === "video" ? uploadLimits.videoMb : uploadLimits.documentMb;
  if (sizeBytes > maxMb * 1024 * 1024) {
    return { errors: [`${fileName}: exceeds ${maxMb}MB limit.`], metadata: null as FileMetadata | null };
  }

  return {
    errors: [],
    metadata: {
      kind: detected.kind,
      extension,
      mimeType: detected.mimeType,
      sizeBytes,
    } satisfies FileMetadata,
  };
}

async function readFileHead(file: File) {
  return new Uint8Array(await file.slice(0, maxSignatureBytes).arrayBuffer());
}

export async function inspectFiles(files: File[]) {
  const errors: string[] = [];
  const metadata: FileMetadata[] = [];

  if (files.length > uploadLimits.filesPerSubmission) {
    errors.push(`Please upload no more than ${uploadLimits.filesPerSubmission} files.`);
  }

  for (const file of files) {
    const head = await readFileHead(file);
    const result = detectBySignature(file.name, file.type, file.size, head);
    if (result.errors.length || !result.metadata) {
      errors.push(...result.errors);
      continue;
    }
    metadata.push({ ...result.metadata, file });
  }

  return { errors, metadata };
}

export function inspectFileBuffer(input: { fileName: string; mimeType: string; sizeBytes: number; bytes: Uint8Array }) {
  return detectBySignature(input.fileName, input.mimeType, input.sizeBytes, input.bytes);
}

export async function inspectStoredFile(input: { fileName: string; mimeType: string; filePath: string; sizeBytes: number }) {
  const handle = await fs.open(input.filePath, "r");
  try {
    const buffer = Buffer.alloc(maxSignatureBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxSignatureBytes, 0);
    const result = detectBySignature(input.fileName, input.mimeType, input.sizeBytes, buffer.subarray(0, bytesRead));
    return result;
  } finally {
    await handle.close();
  }
}

inspectStoredFile.guessMimeType = guessMimeType;
