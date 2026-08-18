const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const ROOT = 'D:/Steam/steamapps/common/PathOfIdle';

function makeVaOff(dll) {
  const pe = dll.readUInt32LE(0x3C);
  const numSections = dll.readUInt16LE(pe + 6);
  const sizeOpt = dll.readUInt16LE(pe + 20);
  const imageBase = dll.readBigUInt64LE(pe + 24 + 24);
  const sectionStart = pe + 24 + sizeOpt;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const o = sectionStart + i * 40;
    sections.push({
      va: dll.readUInt32LE(o + 12),
      vsize: dll.readUInt32LE(o + 8),
      rawSize: dll.readUInt32LE(o + 16),
      rawPtr: dll.readUInt32LE(o + 20),
    });
  }
  return function vaOff(va) {
    const rva = Number(va - imageBase);
    for (const s of sections) {
      if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) {
        return s.rawPtr + (rva - s.va);
      }
    }
    return -1;
  };
}

function getStr(meta, stringOff, stringSize, idx) {
  if (idx < 0 || idx >= stringSize) return '';
  let i = stringOff + idx;
  const out = [];
  while (i < meta.length && meta[i] !== 0) {
    out.push(meta[i]);
    i++;
  }
  return Buffer.from(out).toString('utf8');
}

/** Map InitializeArray field-handle tokens (usage=4) to metadata blobs. */
function makeInitHelper(dll, meta) {
  const vaOff = makeVaOff(dll);
  const stringOff = meta.readUInt32LE(8 + 2 * 8);
  const stringSize = meta.readUInt32LE(8 + 2 * 8 + 4);
  const fieldsOff = meta.readUInt32LE(8 + 11 * 8);
  const typeDefsOff = meta.readUInt32LE(8 + 19 * 8);
  const typeDefsSize = meta.readUInt32LE(8 + 19 * 8 + 4);
  const dataOff = meta.readUInt32LE(8 + 8 * 8);
  const dataSize = meta.readUInt32LE(8 + 8 * 8 + 4);
  const typeDefSize = 88;

  let pidStart = 0;
  let pidCount = 0;
  const typeCount = typeDefsSize / typeDefSize;
  for (let i = 0; i < typeCount; i++) {
    const o = typeDefsOff + i * typeDefSize;
    const name = getStr(meta, stringOff, stringSize, meta.readInt32LE(o));
    if (name !== '<PrivateImplementationDetails>') continue;
    const fieldStart = meta.readInt32LE(o + 32);
    const fieldCount = meta.readUInt16LE(o + 68);
    if (fieldCount > pidCount) {
      pidStart = fieldStart;
      pidCount = fieldCount;
    }
  }

  function pidHash(idx) {
    if (idx < 0 || idx >= pidCount) return null;
    const o = fieldsOff + (pidStart + idx) * 12;
    const name = getStr(meta, stringOff, stringSize, meta.readInt32LE(o));
    return name && name.length >= 16 ? name.toLowerCase() : null;
  }

  function tokenFromVa(va) {
    const off = vaOff(va);
    if (off < 0) return 0;
    const tok = Number(dll.readBigUInt64LE(off) & 0xffffffffn);
    if (((tok >>> 29) & 7) !== 4) return 0;
    return tok >>> 0;
  }

  function tokenHash(tok) {
    if (!tok) return null;
    return pidHash((tok & 0x1ffffffe) >>> 1);
  }

  const blobCache = new Map();
  function findBlob(hash, byteLen) {
    if (!hash || !byteLen) return null;
    const key = hash + ':' + byteLen;
    if (blobCache.has(key)) return blobCache.get(key);
    const end = dataOff + dataSize;
    for (let p = dataOff; p + byteLen <= end; p += 4) {
      const h = crypto.createHash('sha256').update(meta.subarray(p, p + byteLen)).digest('hex');
      if (h === hash) {
        const ints = [];
        const floats = [];
        for (let i = 0; i < byteLen / 4; i++) {
          ints.push(meta.readInt32LE(p + i * 4));
          floats.push(meta.readFloatLE(p + i * 4));
        }
        const hit = { off: p, ints, floats };
        blobCache.set(key, hit);
        return hit;
      }
    }
    blobCache.set(key, null);
    return null;
  }

  function resolveToken(tok, byteLen) {
    return findBlob(tokenHash(tok), byteLen);
  }

  return {
    pidStart,
    pidCount,
    dataOff,
    dataSize,
    tokenFromVa,
    tokenHash,
    resolveToken,
    findBlob,
  };
}

module.exports = { makeInitHelper, makeVaOff };
