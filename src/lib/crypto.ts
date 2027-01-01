/**
 * 搜索历史的本地加密：AES-GCM + 本机随机密钥。
 * 密钥同样存在 chrome.storage.local —— 这属于「静态混淆」：
 * 它防的是明文落盘、防随手看一眼，不防能读扩展存储的本机攻击者。
 * 这一点在 README 里写清楚了，不做夸大宣传。
 */
import { storageGet, storageSet, storageRemove } from './storage';

const KEY_SLOT = 'lg.history.key';
const DATA_SLOT = 'lg.history.cipher';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
};

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const hasSubtle = (): boolean =>
  typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.subtle.importKey === 'function';

async function createKey(): Promise<CryptoKey> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const exported = await crypto.subtle.exportKey('raw', key);
  await storageSet({ [KEY_SLOT]: toBase64(new Uint8Array(exported)) });
  return key;
}

let keyInFlight: Promise<CryptoKey | null> | null = null;

async function resolveKey(): Promise<CryptoKey | null> {
  const stored = (await storageGet([KEY_SLOT]))[KEY_SLOT];
  if (typeof stored !== 'string' || stored.length === 0) return createKey();

  try {
    return await crypto.subtle.importKey('raw', fromBase64(stored), { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ]);
  } catch {
    // 密钥槽位损坏（被截断或不是合法 base64）时旧密文已经解不开，换一把新钥匙让之后的保存继续可用
    return createKey();
  }
}

/** 并发保存/读取共享同一次建钥或导入，避免各自生成密钥互相覆盖槽位；完成后不缓存，外部轮换密钥仍能生效 */
function getKey(): Promise<CryptoKey | null> {
  if (!hasSubtle()) return Promise.resolve(null);
  if (!keyInFlight) {
    keyInFlight = resolveKey().finally(() => {
      keyInFlight = null;
    });
  }
  return keyInFlight;
}

export async function encryptHistory<T>(value: T): Promise<void> {
  const key = await getKey();
  if (!key) {
    // 极老内核不支持 WebCrypto：退化为明文 JSON，但仍然只在本机
    await storageSet({ [DATA_SLOT]: JSON.stringify({ plain: value }) });
    return;
  }
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  await storageSet({
    [DATA_SLOT]: JSON.stringify({
      v: 1,
      iv: toBase64(iv),
      data: toBase64(new Uint8Array(cipher)),
    }),
  });
}

export async function decryptHistory<T>(fallback: T): Promise<T> {
  const raw = (await storageGet([DATA_SLOT]))[DATA_SLOT];
  if (typeof raw !== 'string' || raw.length === 0) return fallback;
  try {
    const payload = JSON.parse(raw) as { iv?: string; data?: string; plain?: T };
    if (payload.plain !== undefined) return payload.plain;
    if (!payload.iv || !payload.data) return fallback;
    const key = await getKey();
    if (!key) return fallback;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(payload.iv) },
      key,
      fromBase64(payload.data),
    );
    return JSON.parse(decoder.decode(plain)) as T;
  } catch {
    // 密钥不匹配或数据损坏：当作空历史，不阻塞页面
    return fallback;
  }
}

export async function clearEncryptedHistory(): Promise<void> {
  await storageRemove([DATA_SLOT]);
}
