/** 图片搜索：本地压缩成可放进 chrome.storage 的 data URL，不上传任何服务器。 */
export interface SearchImage {
  dataUrl: string;
  name: string;
  type: string;
  width: number;
  height: number;
  bytes: number;
}

const IMAGE_TYPES = /^image\/(png|jpe?g|webp|gif|bmp|svg\+xml)$/i;

export function isImageFile(file: File): boolean {
  return IMAGE_TYPES.test(file.type) || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error ?? new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片解码失败'));
    image.src = src;
  });
}

function formatName(name: string, type: string): string {
  const base = (name || 'image').replace(/\.[^.]+$/, '');
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  return `${base}.${ext}`;
}

/** 最长边超过 1600 或体积超过 2.2MB 时在本地重编码，保留足够识图精度。 */
export async function prepareSearchImage(file: File): Promise<SearchImage> {
  const source = await readAsDataUrl(file);
  const image = await loadImage(source);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const needsReencode = file.size > 2_200_000 || scale < 1 || file.type === 'image/svg+xml' || file.type === 'image/gif';
  const type = file.type === 'image/png' && !needsReencode ? 'image/png' : 'image/jpeg';

  if (!needsReencode) {
    return { dataUrl: source, name: file.name, type: file.type, width, height, bytes: file.size };
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
    const context = canvas.getContext('2d');
  if (!context) throw new Error('当前浏览器无法处理图片');
  if (type === 'image/jpeg') {
    context.fillStyle = '#0B1322';
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);

  let dataUrl = canvas.toDataURL(type, 0.9);
  if (dataUrl.length > 4_200_000) dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  return {
    dataUrl,
    name: formatName(file.name, type),
    type,
    width,
    height,
    bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75),
  };
}

/** 历史快照：缩到 560px、JPEG 0.78，够看清又不会把加密历史撑爆。 */
export async function prepareHistoryImage(image: SearchImage): Promise<SearchImage> {
  const loaded = await loadImage(image.dataUrl);
  const maxSide = 560;
  const scale = Math.min(1, maxSide / Math.max(loaded.naturalWidth, loaded.naturalHeight));
  const width = Math.max(1, Math.round(loaded.naturalWidth * scale));
  const height = Math.max(1, Math.round(loaded.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return { ...image, width, height };
  context.fillStyle = '#0B1322';
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(loaded, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  return {
    ...image,
    dataUrl,
    name: formatName(image.name, 'image/jpeg'),
    type: 'image/jpeg',
    width,
    height,
    bytes: Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75),
  };
}

export function firstImageFrom(list: FileList | null): File | null {
  if (!list) return null;
  for (const file of Array.from(list)) {
    if (isImageFile(file)) return file;
  }
  return null;
}
