/** 极简 ID3v2 读取：只取标题、艺术家、专辑和内嵌封面，够本地歌单用，不引第三方解析器。 */

export interface Id3Tags {
  title?: string;
  artist?: string;
  album?: string;
  cover?: Blob;
}

const synchsafe = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] & 0x7f) << 21) |
  ((bytes[offset + 1] & 0x7f) << 14) |
  ((bytes[offset + 2] & 0x7f) << 7) |
  (bytes[offset + 3] & 0x7f);

const uint32 = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;

function decodeText(bytes: Uint8Array, encoding: number): string {
  if (!bytes.length) return '';
  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(bytes).replace(/\0+$/, '').trim();
    }
    if (encoding === 1) {
      const little = bytes[0] === 0xff && bytes[1] === 0xfe;
      return new TextDecoder(little ? 'utf-16le' : 'utf-16be').decode(bytes).replace(/\0+$/, '').trim();
    }
    if (encoding === 2) return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/, '').trim();
    return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/, '').trim();
  } catch {
    return '';
  }
}

/** 编码 1/2 的字符串以两个 0 字节结束，其余以一个 0 字节结束 */
function splitAtNull(bytes: Uint8Array, start: number, wide: boolean): { value: Uint8Array; next: number } {
  let index = start;
  if (wide) {
    while (index + 1 < bytes.length) {
      if (bytes[index] === 0 && bytes[index + 1] === 0) {
        return { value: bytes.slice(start, index), next: index + 2 };
      }
      index += 2;
    }
    return { value: bytes.slice(start), next: bytes.length };
  }
  while (index < bytes.length) {
    if (bytes[index] === 0) return { value: bytes.slice(start, index), next: index + 1 };
    index += 1;
  }
  return { value: bytes.slice(start), next: bytes.length };
}

export async function readId3(file: File): Promise<Id3Tags> {
  const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (head.length < 10 || String.fromCharCode(head[0], head[1], head[2]) !== 'ID3') return {};
  const major = head[3];
  if (major < 2 || major > 4) return {};
  const tagSize = synchsafe(head, 6);
  if (!tagSize || tagSize > 12 * 1024 * 1024) return {};
  const bytes = new Uint8Array(await file.slice(10, Math.min(file.size, 10 + tagSize)).arrayBuffer());
  const tags: Id3Tags = {};
  let offset = 0;

  while (offset + (major === 2 ? 6 : 10) <= bytes.length) {
    const idLength = major === 2 ? 3 : 4;
    const headerLength = major === 2 ? 6 : 10;
    const id = String.fromCharCode(...bytes.slice(offset, offset + idLength));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const size =
      major === 2
        ? (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
        : major === 4
          ? synchsafe(bytes, offset + 4)
          : uint32(bytes, offset + 4);
    const bodyStart = offset + headerLength;
    const bodyEnd = Math.min(bytes.length, bodyStart + size);
    if (size <= 0 || bodyEnd <= bodyStart) break;
    const body = bytes.slice(bodyStart, bodyEnd);

    if (id === 'TIT2' || id === 'TT2') tags.title = decodeText(body.slice(1), body[0]) || tags.title;
    else if (id === 'TPE1' || id === 'TP1') tags.artist = decodeText(body.slice(1), body[0]) || tags.artist;
    else if (id === 'TALB' || id === 'TAL') tags.album = decodeText(body.slice(1), body[0]) || tags.album;
    else if (id === 'APIC' || id === 'PIC') {
      const encoding = body[0];
      let cursor = 1;
      let mime = 'image/jpeg';
      if (id === 'PIC') {
        const format = String.fromCharCode(body[1], body[2], body[3]).toUpperCase();
        mime = format === 'PNG' ? 'image/png' : 'image/jpeg';
        cursor = 4;
      } else {
        const split = splitAtNull(body, cursor, false);
        mime = new TextDecoder('iso-8859-1').decode(split.value).trim() || 'image/jpeg';
        cursor = split.next;
      }
      cursor += 1; // picture type
      const description = splitAtNull(body, cursor, encoding === 1 || encoding === 2);
      cursor = description.next;
      if (cursor < body.length) {
        const picture = body.slice(cursor);
        if (picture.length > 32) tags.cover = new Blob([picture], { type: mime });
      }
    }

    offset = bodyEnd;
  }
  return tags;
}