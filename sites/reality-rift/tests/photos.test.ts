import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PhotoList, hasGpsMetadata } from "../core/contract/photos";

const photo = { file: "harbour-light.jpg", gallery: "light-shadow", caption: "A quiet grey morning.", alt: "A harbour at dawn." };

describe("photo list contract", () => {
  it("accepts the empty list", () => {
    expect(PhotoList.safeParse({ photos: [] }).success).toBe(true);
  });

  it("accepts data/photos.json", () => {
    const data = JSON.parse(readFileSync("data/photos.json", "utf8"));
    expect(PhotoList.safeParse(data).success).toBe(true);
  });

  it("accepts a well-formed photo", () => {
    expect(PhotoList.safeParse({ photos: [photo] }).success).toBe(true);
  });

  it("rejects a bad file name", () => {
    expect(PhotoList.safeParse({ photos: [{ ...photo, file: "Harbour Light.JPG" }] }).success).toBe(false);
  });

  it("rejects a duplicate file", () => {
    expect(PhotoList.safeParse({ photos: [photo, { ...photo, caption: "Another caption." }] }).success).toBe(false);
  });

  it("rejects an unknown gallery", () => {
    expect(PhotoList.safeParse({ photos: [{ ...photo, gallery: "space" }] }).success).toBe(false);
  });
});

/** Bytes of a TIFF header plus one IFD0 holding the given tags (value fields are zero). */
function tiff(le: boolean, tags: number[]): number[] {
  const u16 = (n: number) => (le ? [n & 0xff, (n >> 8) & 0xff] : [(n >> 8) & 0xff, n & 0xff]);
  const u32 = (n: number) => {
    const b = [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
    return le ? b.reverse() : b;
  };
  const header = le ? [0x49, 0x49, 0x2a, 0] : [0x4d, 0x4d, 0, 0x2a];
  const entries = tags.flatMap((tag) => [...u16(tag), ...u16(1), ...u32(1), 0, 0, 0, 0]);
  return [...header, ...u32(8), ...u16(tags.length), ...entries, ...u32(0)];
}

/** A JPEG: SOI, one APP1 "Exif" segment carrying the TIFF bytes, then SOS and EOI. */
function exifJpeg(tiffBytes: number[]): Uint8Array {
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiffBytes];
  const len = payload.length + 2;
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff, ...payload, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
}

describe("hasGpsMetadata", () => {
  it("is false for a minimal JPEG without EXIF", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
    expect(hasGpsMetadata(jpeg)).toBe(false);
  });

  it("is true for a little-endian EXIF block with a GPS IFD pointer", () => {
    expect(hasGpsMetadata(exifJpeg(tiff(true, [0x010f, 0x8825])))).toBe(true);
  });

  it("is false when IFD0 has only another tag", () => {
    expect(hasGpsMetadata(exifJpeg(tiff(true, [0x010f])))).toBe(false);
  });

  it("is true for a big-endian EXIF block with a GPS IFD pointer", () => {
    expect(hasGpsMetadata(exifJpeg(tiff(false, [0x010f, 0x8825])))).toBe(true);
  });
});
