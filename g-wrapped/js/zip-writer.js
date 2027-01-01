/**
 * Zero-dependency PKZIP (Store / method 0) archive writer.
 * Works identically in modern browsers and Node.js.
 */

const UTF8_ENCODER = new TextEncoder();

// Precompute IEEE 802.3 CRC32 lookup table (polynomial 0xEDB88320).
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

/**
 * Compute IEEE 802.3 CRC32 checksum for a byte array.
 * @param {Uint8Array} bytes
 * @returns {number} unsigned 32-bit CRC32
 */
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toUint8Array(data) {
  if (data instanceof Uint8Array) {
    return data;
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  throw new TypeError('ZIP entry data must be a Uint8Array, ArrayBufferView, or ArrayBuffer.');
}

function toDosDateTime(dateInput) {
  const dt = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date();
  const year = Math.min(2107, Math.max(1980, dt.getFullYear()));
  const month = dt.getMonth() + 1;
  const day = dt.getDate();
  const hours = dt.getHours();
  const minutes = dt.getMinutes();
  const seconds = Math.floor(dt.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Create a valid PKZIP Store (uncompressed) archive as a Uint8Array.
 *
 * @param {Array<{ name: string, data: Uint8Array, date?: Date }>} entries
 * @returns {Uint8Array}
 */
export function createZipBytes(entries) {
  if (!Array.isArray(entries)) {
    throw new TypeError('createZipBytes expects an array of { name, data } entries.');
  }

  const normalized = entries.map((entry, idx) => {
    if (!entry || typeof entry.name !== 'string' || entry.name.trim() === '') {
      throw new TypeError(`ZIP entry at index ${idx} must have a non-empty string name.`);
    }
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBytes = UTF8_ENCODER.encode(cleanName);
    const dataBytes = toUint8Array(entry.data);
    const checksum = crc32(dataBytes);
    const { dosTime, dosDate } = toDosDateTime(entry.date);
    return {
      nameBytes,
      dataBytes,
      checksum,
      dosTime,
      dosDate,
    };
  });

  // Compute exact total archive length.
  let localSectionSize = 0;
  let centralDirSize = 0;
  for (const item of normalized) {
    localSectionSize += 30 + item.nameBytes.length + item.dataBytes.length;
    centralDirSize += 46 + item.nameBytes.length;
  }
  const eocdSize = 22;
  const totalSize = localSectionSize + centralDirSize + eocdSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  // Write local file headers + raw payloads.
  const localOffsets = [];
  let offset = 0;

  for (const item of normalized) {
    localOffsets.push(offset);
    const nameLen = item.nameBytes.length;
    const dataLen = item.dataBytes.length;

    // Local file header signature: PK\x03\x04
    view.setUint32(offset + 0, 0x04034b50, true);
    // Version needed to extract (2.0)
    view.setUint16(offset + 4, 20, true);
    // General purpose bit flag: bit 11 = UTF-8 filename encoding
    view.setUint16(offset + 6, 0x0800, true);
    // Compression method: 0 = Store (no compression)
    view.setUint16(offset + 8, 0, true);
    // Last mod file time & date
    view.setUint16(offset + 10, item.dosTime, true);
    view.setUint16(offset + 12, item.dosDate, true);
    // CRC-32
    view.setUint32(offset + 14, item.checksum, true);
    // Compressed & uncompressed size (identical for Store)
    view.setUint32(offset + 18, dataLen, true);
    view.setUint32(offset + 22, dataLen, true);
    // File name length & extra field length
    view.setUint16(offset + 26, nameLen, true);
    view.setUint16(offset + 28, 0, true);

    offset += 30;
    out.set(item.nameBytes, offset);
    offset += nameLen;
    out.set(item.dataBytes, offset);
    offset += dataLen;
  }

  // Write central directory file headers.
  const centralDirOffset = offset;

  for (let i = 0; i < normalized.length; i++) {
    const item = normalized[i];
    const nameLen = item.nameBytes.length;
    const dataLen = item.dataBytes.length;

    // Central file header signature: PK\x01\x02
    view.setUint32(offset + 0, 0x02014b50, true);
    // Version made by (Unix / 2.0) & version needed to extract (2.0)
    view.setUint16(offset + 4, 0x0314, true);
    view.setUint16(offset + 6, 20, true);
    // General purpose bit flag: bit 11 = UTF-8 filename encoding
    view.setUint16(offset + 8, 0x0800, true);
    // Compression method: 0 = Store
    view.setUint16(offset + 10, 0, true);
    // Last mod file time & date
    view.setUint16(offset + 12, item.dosTime, true);
    view.setUint16(offset + 14, item.dosDate, true);
    // CRC-32
    view.setUint32(offset + 16, item.checksum, true);
    // Compressed & uncompressed sizes
    view.setUint32(offset + 20, dataLen, true);
    view.setUint32(offset + 24, dataLen, true);
    // File name length, extra field length, file comment length
    view.setUint16(offset + 28, nameLen, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    // Disk number start, internal file attributes
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    // External file attributes (regular file 0644 << 16)
    view.setUint32(offset + 38, 0x81a40000, true);
    // Relative offset of local header
    view.setUint32(offset + 42, localOffsets[i], true);

    offset += 46;
    out.set(item.nameBytes, offset);
    offset += nameLen;
  }

  // Write End of Central Directory (EOCD) record: PK\x05\x06
  view.setUint32(offset + 0, 0x06054b50, true);
  // Number of this disk & disk where CD starts
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  // Entries on this disk & total entries
  view.setUint16(offset + 8, normalized.length, true);
  view.setUint16(offset + 10, normalized.length, true);
  // Size & offset of central directory
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  // ZIP file comment length
  view.setUint16(offset + 20, 0, true);

  return out;
}

/**
 * Create a valid PKZIP Store archive Blob (`type: 'application/zip'`).
 *
 * @param {Array<{ name: string, data: Uint8Array, date?: Date }>} entries
 * @returns {Blob}
 */
export function createZipBlob(entries) {
  const bytes = createZipBytes(entries);
  return new Blob([bytes], { type: 'application/zip' });
}
