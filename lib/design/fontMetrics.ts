// A font file's horizontal advances, for measuring text without a browser (design:check's fit). Reads TTF/OTF and
// WOFF2 (the files the canvas loads, so both agree): cmap (format 4, the BMP) and hmtx. No kerning or shaping, which
// moves a line by a pixel or two at most. Pure: give it the file's bytes. Relative imports only (design:check runs it).
import { brotliDecompressSync } from 'zlib';

export type FontMetrics = { upm: number; advance: (codePoint: number) => number; has: (codePoint: number) => boolean };

type Tables = Record<string, Buffer>;

function sfntTables(b: Buffer): Tables {
  const n = b.readUInt16BE(4), t: Tables = {};
  for (let i = 0; i < n; i++) {
    const tag = b.toString('latin1', 12 + i * 16, 16 + i * 16);
    const off = b.readUInt32BE(20 + i * 16), len = b.readUInt32BE(24 + i * 16);
    t[tag] = b.subarray(off, off + len);
  }
  return t;
}

const WOFF2_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ',
  'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC',
  'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat',
  'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

function woff2Tables(b: Buffer): Tables {
  const n = b.readUInt16BE(12), compressedLen = b.readUInt32BE(20);
  let p = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const x = b[p++]; v = v * 128 + (x & 0x7f); if (!(x & 0x80)) return v; } throw new Error('woff2: bad length'); };
  const dir: { tag: string; len: number; transformed: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const flags = b[p++], known = flags & 0x3f, version = flags >> 6;
    const tag = known === 63 ? b.toString('latin1', p, (p += 4)) : WOFF2_TAGS[known];
    const origLen = base128();
    // glyf/loca: version 0 is the transform; every other table: version 0 is none (hmtx 1 = transformed)
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    dir.push({ tag, len: transformed ? base128() : origLen, transformed });
  }
  const data = brotliDecompressSync(b.subarray(p, p + compressedLen));
  const t: Tables = {};
  let off = 0;
  for (const d of dir) {
    if (!d.transformed) t[d.tag] = data.subarray(off, off + d.len);
    else if (d.tag === 'hmtx') throw new Error('woff2: transformed hmtx is not supported');
    off += d.len;
  }
  return t;
}

export function readFont(bytes: Buffer): FontMetrics {
  const t = bytes.toString('latin1', 0, 4) === 'wOF2' ? woff2Tables(bytes) : sfntTables(bytes);
  const { head, hhea, hmtx, cmap } = t;
  if (!head || !hhea || !hmtx || !cmap) throw new Error('font: missing head/hhea/hmtx/cmap');
  const upm = head.readUInt16BE(18), longs = hhea.readUInt16BE(34);
  let sub: Buffer | null = null;
  for (let i = 0, n = cmap.readUInt16BE(2); i < n; i++) {
    const pid = cmap.readUInt16BE(4 + i * 8), eid = cmap.readUInt16BE(6 + i * 8), off = cmap.readUInt32BE(8 + i * 8);
    if ((pid === 3 && eid === 1) || pid === 0) { if (cmap.readUInt16BE(off) === 4) { sub = cmap.subarray(off); if (pid === 3) break; } }
  }
  if (!sub) throw new Error('font: no format 4 cmap');
  const s = sub, segX2 = s.readUInt16BE(6), ends = 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
  const glyph = (cp: number) => {
    if (cp > 0xffff) return 0;
    for (let i = 0; i < segX2; i += 2) {
      if (cp > s.readUInt16BE(ends + i)) continue;
      const start = s.readUInt16BE(starts + i);
      if (cp < start) return 0;
      const delta = s.readInt16BE(deltas + i), ro = s.readUInt16BE(ranges + i);
      if (!ro) return (cp + delta) & 0xffff;
      const g = s.readUInt16BE(ranges + i + ro + 2 * (cp - start));
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
  const cache = new Map<number, number>();
  return {
    upm,
    has: (cp) => glyph(cp) !== 0,
    advance: (cp) => {
      let a = cache.get(cp);
      if (a === undefined) cache.set(cp, (a = hmtx.readUInt16BE(4 * Math.min(glyph(cp), longs - 1))));
      return a;
    },
  };
}
