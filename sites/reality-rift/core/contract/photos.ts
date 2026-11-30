/**
 * Photo list contract: data/photos.json. The owner adds photos by dropping the file into
 * public/photos/ and adding one entry here. The build checks the list against this
 * contract and checks every file for GPS metadata (scripts/validate-data.ts).
 */
import { z } from "zod";
import { GalleryId } from "./schema-v2";

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length > 0, { message: "must not be blank" });

export const Photo = z
  .object({
    /** File name inside public/photos/: lower case, digits and dashes. */
    file: z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpe?g|png|webp)$/, {
      message: "lower-case file name ending in .jpg, .jpeg, .png or .webp",
    }),
    gallery: GalleryId,
    /** A feeling or a note on the composition, never where or when it was taken. */
    caption: text(140),
    /** What the photo shows, for screen readers. */
    alt: text(200),
  })
  .strict();

export const PhotoList = z
  .object({ photos: z.array(Photo).max(300) })
  .strict()
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    list.photos.forEach((p, i) => {
      if (seen.has(p.file)) ctx.addIssue({ code: "custom", path: ["photos", i, "file"], message: `listed twice: ${p.file}` });
      seen.add(p.file);
    });
  });

export type Photo = z.infer<typeof Photo>;
export type PhotoList = z.infer<typeof PhotoList>;

/**
 * True when image bytes carry EXIF GPS data (a GPS IFD pointer, tag 0x8825, in IFD0).
 * Looks for the EXIF block in JPEG (APP1), PNG (eXIf) and WebP (EXIF) files.
 */
export function hasGpsMetadata(bytes: Uint8Array): boolean {
  const tiff = findTiff(bytes);
  if (tiff < 0) return false;
  const le = bytes[tiff] === 0x49; // "II" little endian, "MM" big endian
  const u16 = (o: number) => (le ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1]);
  const u32 = (o: number) =>
    le
      ? (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0
      : ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 > bytes.length) return false;
  const count = u16(ifd0);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > bytes.length) break;
    if (u16(entry) === 0x8825) return true;
  }
  return false;
}

/** Offset of the TIFF header ("II*\0" or "MM\0*") of the EXIF block, or -1. */
function findTiff(b: Uint8Array): number {
  const isTiff = (o: number) =>
    o + 8 <= b.length &&
    ((b[o] === 0x49 && b[o + 1] === 0x49 && b[o + 2] === 0x2a && b[o + 3] === 0) ||
      (b[o] === 0x4d && b[o + 1] === 0x4d && b[o + 2] === 0 && b[o + 3] === 0x2a));
  // JPEG: APP1 segment starting with "Exif\0\0".
  if (b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 4 <= b.length && b[o] === 0xff) {
      const marker = b[o + 1];
      const len = (b[o + 2] << 8) | b[o + 3];
      if (marker === 0xe1 && b[o + 4] === 0x45 && b[o + 5] === 0x78 && b[o + 6] === 0x69 && b[o + 7] === 0x66) {
        return isTiff(o + 10) ? o + 10 : -1;
      }
      if (marker === 0xda) break; // start of scan: no more metadata
      o += 2 + len;
    }
    return -1;
  }
  // PNG (eXIf chunk) and WebP (EXIF chunk): scan for the chunk name, then the TIFF header.
  for (let o = 0; o + 12 < b.length; o++) {
    const png = b[o] === 0x65 && b[o + 1] === 0x58 && b[o + 2] === 0x49 && b[o + 3] === 0x66; // eXIf
    const webp = b[o] === 0x45 && b[o + 1] === 0x58 && b[o + 2] === 0x49 && b[o + 3] === 0x46; // EXIF
    if (png || webp) {
      for (const skip of [4, 8, 10]) if (isTiff(o + skip)) return o + skip;
    }
  }
  return -1;
}
