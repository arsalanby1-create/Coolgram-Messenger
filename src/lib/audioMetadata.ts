// Client-side embedded album cover & tag extractor (MP3 ID3v2, M4A/MP4 atoms, FLAC)
import { compressImageFile } from './media';

export interface ExtractedAudioMetadata {
  title: string;
  artist: string;
  coverData: string;
}

function decodeTextBytes(bytes: Uint8Array, encoding: number): string {
  if (bytes.length === 0) return '';
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  const slice = bytes.subarray(0, end);
  if (slice.length === 0) return '';

  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(slice).replace(/\0/g, '').trim();
    }
    if (encoding === 1) {
      // UTF-16 with BOM
      if (slice.length >= 2 && slice[0] === 0xff && slice[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(slice.subarray(2)).replace(/\0/g, '').trim();
      }
      if (slice.length >= 2 && slice[0] === 0xfe && slice[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(slice.subarray(2)).replace(/\0/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(slice).replace(/\0/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(slice).replace(/\0/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(slice).replace(/\0/g, '').trim();
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(slice).replace(/\0/g, '').trim();
  }
}

function readSyncSafeInt(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] & 0x7f) << 21) |
    ((buf[offset + 1] & 0x7f) << 14) |
    ((buf[offset + 2] & 0x7f) << 7) |
    (buf[offset + 3] & 0x7f)
  );
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function readUint24BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 16) | (buf[offset + 1] << 8) | buf[offset + 2]) >>> 0;
}

function removeUnsynchronisation(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let j = 0;
  for (let i = 0; i < bytes.length; i++) {
    out[j++] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  return out.subarray(0, j);
}

function guessImageMimeFromBytes(bytes: Uint8Array, declaredMime = ''): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  const clean = declaredMime.toLowerCase().trim();
  if (clean.startsWith('image/')) return clean;
  if (clean === 'jpg' || clean === 'jpeg') return 'image/jpeg';
  if (clean === 'png') return 'image/png';
  return 'image/jpeg';
}

async function compressExtractedCover(
  imageBytes: Uint8Array,
  mimeHint?: string
): Promise<string> {
  if (!imageBytes || imageBytes.length < 32) return '';
  try {
    const mime = guessImageMimeFromBytes(imageBytes, mimeHint);
    const safeBytes = new Uint8Array(imageBytes.byteLength);
    safeBytes.set(imageBytes);
    const file = new File([safeBytes], 'cover', { type: mime });
    const compressed = await compressImageFile(file, 220, 40000);
    return compressed.dataUrl.length <= 45000 ? compressed.dataUrl : '';
  } catch {
    return '';
  }
}

function parseId3v2(buf: Uint8Array): {
  title: string;
  artist: string;
  coverBytes: Uint8Array | null;
  coverMime: string;
} {
  let title = '';
  let artist = '';
  let coverBytes: Uint8Array | null = null;
  let coverMime = 'image/jpeg';

  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) {
    return { title, artist, coverBytes, coverMime };
  }

  const version = buf[3];
  const flags = buf[5];
  const tagSize = readSyncSafeInt(buf, 6);
  const tagEnd = Math.min(buf.length, 10 + tagSize);
  let pos = 10;

  const globalUnsync = version >= 3 && (flags & 0x80) !== 0;

  // Skip ID3v2.3 / v2.4 extended header if present
  if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize =
      version >= 4 ? readSyncSafeInt(buf, pos) : readUint32BE(buf, pos) + 4;
    if (extSize > 0 && pos + extSize <= tagEnd) {
      pos += extSize;
    }
  }

  while (pos < tagEnd) {
    if (version === 2) {
      if (pos + 6 > tagEnd) break;
      const frameId = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2]);
      if (buf[pos] === 0) break;
      const frameSize = readUint24BE(buf, pos + 3);
      pos += 6;
      if (frameSize <= 0 || pos + frameSize > tagEnd) break;
      const frameData = buf.subarray(pos, pos + frameSize);
      pos += frameSize;

      if (frameId === 'TT2' && !title && frameData.length > 1) {
        title = decodeTextBytes(frameData.subarray(1), frameData[0]);
      } else if (frameId === 'TP1' && !artist && frameData.length > 1) {
        artist = decodeTextBytes(frameData.subarray(1), frameData[0]);
      } else if (frameId === 'PIC' && !coverBytes && frameData.length > 7) {
        const encoding = frameData[0];
        const fmt = String.fromCharCode(frameData[1], frameData[2], frameData[3]).toLowerCase();
        let idx = 5; // skip encoding + 3-byte format + picture type
        if (encoding === 1 || encoding === 2) {
          while (idx + 1 < frameData.length && !(frameData[idx] === 0 && frameData[idx + 1] === 0)) {
            idx += 2;
          }
          idx += 2;
        } else {
          while (idx < frameData.length && frameData[idx] !== 0) idx++;
          idx += 1;
        }
        if (idx < frameData.length) {
          coverBytes = frameData.subarray(idx);
          coverMime = fmt;
        }
      }
      continue;
    }

    if (pos + 10 > tagEnd) break;
    if (buf[pos] === 0) break;
    const frameId = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
    const frameSize =
      version >= 4 ? readSyncSafeInt(buf, pos + 4) : readUint32BE(buf, pos + 4);
    const frameFlags2 = buf[pos + 9];
    pos += 10;
    if (frameSize <= 0 || pos + frameSize > tagEnd) break;

    let frameData = buf.subarray(pos, pos + frameSize);
    pos += frameSize;

    const frameUnsync = version >= 4 && (frameFlags2 & 0x02) !== 0;
    const hasDataLenIndicator = version >= 4 && (frameFlags2 & 0x01) !== 0;
    if (hasDataLenIndicator && frameData.length > 4) {
      frameData = frameData.subarray(4);
    }
    if (globalUnsync || frameUnsync) {
      frameData = removeUnsynchronisation(frameData);
    }

    if (frameId === 'TIT2' && !title && frameData.length > 1) {
      title = decodeTextBytes(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TPE1' && !artist && frameData.length > 1) {
      artist = decodeTextBytes(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'APIC' && !coverBytes && frameData.length > 4) {
      const encoding = frameData[0];
      let idx = 1;
      while (idx < frameData.length && frameData[idx] !== 0) idx++;
      const mime = new TextDecoder('latin1').decode(frameData.subarray(1, idx));
      idx += 1; // null after mime
      idx += 1; // picture type
      if (encoding === 1 || encoding === 2) {
        while (idx + 1 < frameData.length && !(frameData[idx] === 0 && frameData[idx + 1] === 0)) {
          idx += 2;
        }
        idx += 2;
      } else {
        while (idx < frameData.length && frameData[idx] !== 0) idx++;
        idx += 1;
      }
      if (idx < frameData.length) {
        coverBytes = frameData.subarray(idx);
        coverMime = mime;
      }
    }
  }

  return { title, artist, coverBytes, coverMime };
}

function parseFlac(buf: Uint8Array): {
  title: string;
  artist: string;
  coverBytes: Uint8Array | null;
  coverMime: string;
} {
  let title = '';
  let artist = '';
  let coverBytes: Uint8Array | null = null;
  let coverMime = 'image/jpeg';

  if (
    buf.length < 8 ||
    buf[0] !== 0x66 ||
    buf[1] !== 0x4c ||
    buf[2] !== 0x61 ||
    buf[3] !== 0x43
  ) {
    return { title, artist, coverBytes, coverMime };
  }

  let pos = 4;
  while (pos + 4 <= buf.length) {
    const header = buf[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = readUint24BE(buf, pos + 1);
    pos += 4;
    if (pos + blockLen > buf.length) break;
    const block = buf.subarray(pos, pos + blockLen);
    pos += blockLen;

    if (blockType === 4 && block.length > 8) {
      // VORBIS_COMMENT (little-endian lengths)
      const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
      let cPos = 0;
      const vendorLen = view.getUint32(cPos, true);
      cPos += 4 + vendorLen;
      if (cPos + 4 <= block.length) {
        const count = view.getUint32(cPos, true);
        cPos += 4;
        for (let i = 0; i < count && cPos + 4 <= block.length; i++) {
          const len = view.getUint32(cPos, true);
          cPos += 4;
          if (cPos + len > block.length) break;
          const comment = new TextDecoder('utf-8').decode(block.subarray(cPos, cPos + len));
          cPos += len;
          const eq = comment.indexOf('=');
          if (eq > 0) {
            const key = comment.slice(0, eq).toUpperCase();
            const val = comment.slice(eq + 1).trim();
            if (key === 'TITLE' && !title) title = val;
            if (key === 'ARTIST' && !artist) artist = val;
          }
        }
      }
    } else if (blockType === 6 && !coverBytes && block.length > 32) {
      // METADATA_BLOCK_PICTURE
      let pPos = 4; // picture type
      const mimeLen = readUint32BE(block, pPos);
      pPos += 4;
      if (pPos + mimeLen + 4 <= block.length) {
        coverMime = new TextDecoder('latin1').decode(block.subarray(pPos, pPos + mimeLen));
        pPos += mimeLen;
        const descLen = readUint32BE(block, pPos);
        pPos += 4 + descLen + 16; // skip width, height, depth, indexed colors
        if (pPos + 4 <= block.length) {
          const dataLen = readUint32BE(block, pPos);
          pPos += 4;
          if (pPos + dataLen <= block.length) {
            coverBytes = block.subarray(pPos, pPos + dataLen);
          }
        }
      }
    }

    if (isLast) break;
  }

  return { title, artist, coverBytes, coverMime };
}

function parseMp4Ilst(buf: Uint8Array, start: number, end: number): {
  title: string;
  artist: string;
  coverBytes: Uint8Array | null;
  coverMime: string;
} {
  let title = '';
  let artist = '';
  let coverBytes: Uint8Array | null = null;
  let coverMime = 'image/jpeg';

  let pos = start;
  while (pos + 8 <= end) {
    const size = readUint32BE(buf, pos);
    if (size < 8 || pos + size > end) break;
    const atom = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);

    if (atom === 'moov' || atom === 'udta' || atom === 'ilst') {
      const sub = parseMp4Ilst(buf, pos + 8, pos + size);
      if (!title && sub.title) title = sub.title;
      if (!artist && sub.artist) artist = sub.artist;
      if (!coverBytes && sub.coverBytes) {
        coverBytes = sub.coverBytes;
        coverMime = sub.coverMime;
      }
    } else if (atom === 'meta' && pos + 12 < pos + size) {
      const sub = parseMp4Ilst(buf, pos + 12, pos + size);
      if (!title && sub.title) title = sub.title;
      if (!artist && sub.artist) artist = sub.artist;
      if (!coverBytes && sub.coverBytes) {
        coverBytes = sub.coverBytes;
        coverMime = sub.coverMime;
      }
    } else if ((atom === '\xa9nam' || atom === '\xa9ART' || atom === 'covr') && pos + 16 < pos + size) {
      // Search child 'data' box inside tag box
      let cPos = pos + 8;
      while (cPos + 16 <= pos + size) {
        const cSize = readUint32BE(buf, cPos);
        if (cSize < 16 || cPos + cSize > pos + size) break;
        const cAtom = String.fromCharCode(
          buf[cPos + 4],
          buf[cPos + 5],
          buf[cPos + 6],
          buf[cPos + 7]
        );
        if (cAtom === 'data') {
          const payload = buf.subarray(cPos + 16, cPos + cSize);
          if (atom === '\xa9nam' && !title) {
            title = new TextDecoder('utf-8').decode(payload).trim();
          } else if (atom === '\xa9ART' && !artist) {
            artist = new TextDecoder('utf-8').decode(payload).trim();
          } else if (atom === 'covr' && !coverBytes) {
            const typeFlag = buf[cPos + 11];
            coverMime = typeFlag === 14 ? 'image/png' : 'image/jpeg';
            coverBytes = payload;
          }
          break;
        }
        cPos += cSize;
      }
    }

    pos += size;
  }

  return { title, artist, coverBytes, coverMime };
}

async function scanMp4MoovFromFile(file: File): Promise<{
  title: string;
  artist: string;
  coverBytes: Uint8Array | null;
  coverMime: string;
}> {
  let offset = 0;
  let steps = 0;
  while (offset + 8 <= file.size && steps < 40) {
    steps++;
    const hdr = new Uint8Array(await file.slice(offset, offset + 16).arrayBuffer());
    let size = readUint32BE(hdr, 0);
    const atom = String.fromCharCode(hdr[4], hdr[5], hdr[6], hdr[7]);
    if (size === 1 && hdr.length === 16) {
      const hi = readUint32BE(hdr, 8);
      const lo = readUint32BE(hdr, 12);
      size = hi * 4294967296 + lo;
    } else if (size === 0) {
      size = file.size - offset;
    }
    if (size < 8) break;

    if (atom === 'moov') {
      const cap = Math.min(size, 4 * 1024 * 1024);
      const moovBuf = new Uint8Array(await file.slice(offset, offset + cap).arrayBuffer());
      return parseMp4Ilst(moovBuf, 0, moovBuf.length);
    }
    offset += size;
  }
  return { title: '', artist: '', coverBytes: null, coverMime: 'image/jpeg' };
}

export async function extractAudioMetadata(file: File): Promise<ExtractedAudioMetadata> {
  try {
    const headLen = Math.min(file.size, 3 * 1024 * 1024);
    const headBuf = new Uint8Array(await file.slice(0, headLen).arrayBuffer());

    // 1. Check MP3 / ID3v2
    if (headBuf.length >= 10 && headBuf[0] === 0x49 && headBuf[1] === 0x44 && headBuf[2] === 0x33) {
      const tagSize = readSyncSafeInt(headBuf, 6);
      const needed = 10 + tagSize;
      const fullTagBuf =
        needed > headBuf.length && needed <= 10 * 1024 * 1024
          ? new Uint8Array(await file.slice(0, needed).arrayBuffer())
          : headBuf;
      const parsed = parseId3v2(fullTagBuf);
      const coverData = parsed.coverBytes
        ? await compressExtractedCover(parsed.coverBytes, parsed.coverMime)
        : '';
      return {
        title: parsed.title.slice(0, 120),
        artist: parsed.artist.slice(0, 80),
        coverData,
      };
    }

    // 2. Check FLAC
    if (
      headBuf.length >= 8 &&
      headBuf[0] === 0x66 &&
      headBuf[1] === 0x4c &&
      headBuf[2] === 0x61 &&
      headBuf[3] === 0x43
    ) {
      const parsed = parseFlac(headBuf);
      const coverData = parsed.coverBytes
        ? await compressExtractedCover(parsed.coverBytes, parsed.coverMime)
        : '';
      return {
        title: parsed.title.slice(0, 120),
        artist: parsed.artist.slice(0, 80),
        coverData,
      };
    }

    // 3. Check MP4 / M4A (ftyp box)
    if (
      headBuf.length >= 12 &&
      headBuf[4] === 0x66 &&
      headBuf[5] === 0x74 &&
      headBuf[6] === 0x79 &&
      headBuf[7] === 0x70
    ) {
      const parsed = await scanMp4MoovFromFile(file);
      const coverData = parsed.coverBytes
        ? await compressExtractedCover(parsed.coverBytes, parsed.coverMime)
        : '';
      return {
        title: parsed.title.slice(0, 120),
        artist: parsed.artist.slice(0, 80),
        coverData,
      };
    }
  } catch {
    // Non-fatal fallback to filename parsing without cover
  }

  return { title: '', artist: '', coverData: '' };
}
