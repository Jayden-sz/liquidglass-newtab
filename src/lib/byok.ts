/**
 * W5 §4.1 / §4.2 文本侧 BYOK：OpenAI-compatible Chat Completions（流式 + AbortController + 连接测试）。
 * 密钥默认只存 sessionStorage；用户显式“记住”才写 localStorage。任何导出都排除密钥。
 * 不内置服务商、不中转、不记录日志；请求只在用户确认预览后发出。
 */

export const BYOK_DEFAULT_ENDPOINT = 'https://api.deepseek.com/v1/chat/completions';
export const BYOK_DEFAULT_MODEL = 'deepseek-chat';
export type ByokAction = 'summarize' | 'translate' | 'explain' | 'extractTodos';

export interface ByokConfig {
  endpoint: string;
  model: string;
  apiKey: string;
  rememberKey: boolean;
}

export interface ByokMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const SESSION_KEY = 'lg.byok.key';
const LOCAL_KEY = 'lg.byok.key.local';

function safeSession(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function safeLocal(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function getStoredByokKey(remember: boolean): string {
  const session = safeSession()?.getItem(SESSION_KEY) || '';
  if (session) return session;
  if (remember) return safeLocal()?.getItem(LOCAL_KEY) || '';
  return '';
}

export function storeByokKey(key: string, remember: boolean): void {
  const trimmed = key.trim();
  const session = safeSession();
  const local = safeLocal();
  if (trimmed) session?.setItem(SESSION_KEY, trimmed);
  else session?.removeItem(SESSION_KEY);
  if (remember && trimmed) local?.setItem(LOCAL_KEY, trimmed);
  if (!remember) local?.removeItem(LOCAL_KEY);
}

export function clearByokKey(): void {
  safeSession()?.removeItem(SESSION_KEY);
  safeLocal()?.removeItem(LOCAL_KEY);
}

export function validateByokEndpoint(endpoint: string): string | null {
  try {
    const url = new URL(endpoint.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'invalid-protocol';
    if (url.username || url.password) return 'invalid-credentials';
    if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return 'https-required';
    return null;
  } catch {
    return 'invalid-url';
  }
}

export interface ChatChunk {
  content: string;
  done: boolean;
}

export async function streamByokChat(
  config: ByokConfig,
  messages: ByokMessage[],
  onDelta: (chunk: ChatChunk) => void,
  signal?: AbortSignal,
): Promise<string> {
  const endpointError = validateByokEndpoint(config.endpoint);
  if (endpointError) throw new Error(`endpoint:${endpointError}`);
  const key = config.apiKey.trim() || getStoredByokKey(config.rememberKey);
  if (!key) throw new Error('missing-key');
  const model = config.model.trim() || BYOK_DEFAULT_MODEL;
  const response = await fetch(config.endpoint.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.4 }),
    signal,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`http:${response.status}${detail ? ` ${detail.slice(0, 160)}` : ''}`);
  }
  if (!response.body) {
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> } | null;
    const text = data?.choices?.[0]?.message?.content || '';
    onDelta({ content: text, done: true });
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  let doneEmitted = false;
  const emitDone = (): void => {
    if (doneEmitted) return;
    doneEmitted = true;
    onDelta({ content: '', done: true });
  };
  const handleLine = (rawLine: string): void => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      emitDone();
      return;
    }
    try {
      const parsed = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }> };
      const piece = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
      if (piece) {
        full += piece;
        onDelta({ content: piece, done: false });
      }
    } catch {
      // 忽略非 JSON 保活行
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) handleLine(rawLine);
    }
    // 流结束时解码器可能还压着半个字符，且最后一行不一定带换行
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
  } finally {
    reader.releaseLock();
  }
  emitDone();
  return full;
}

export async function testByokConnection(config: ByokConfig, signal?: AbortSignal): Promise<string> {
  const reply = await streamByokChat(
    config,
    [
      { role: 'system', content: 'Reply with exactly: OK' },
      { role: 'user', content: 'ping' },
    ],
    () => undefined,
    signal,
  );
  return reply.trim().slice(0, 80) || 'OK';
}

export interface RedactionResult {
  text: string;
  redacted: string[];
}

/** 本地脱敏：邮箱、手机号、身份证、常见 Key 前缀；只用于发送前提示，不落盘。 */
export function redactSensitive(input: string): RedactionResult {
  const found: string[] = [];
  let text = input;
  const replace = (pattern: RegExp, label: string, replacer: (match: string) => string) => {
    text = text.replace(pattern, (match) => {
      found.push(label);
      return replacer(match);
    });
  };
  replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'email', () => '[email]');
  replace(/(?<!\d)(?:\+?86[-\s]?)?1[3-9]\d{9}(?!\d)/g, 'phone', () => '[phone]');
  replace(/(?<!\d)\d{17}[\dXx](?!\d)/g, 'id', () => '[id-number]');
  replace(/\b(?:sk|pk|ghp|gho|xox[baprs])[-_][A-Za-z0-9_-]{12,}\b/g, 'secret', () => '[secret]');
  return { text, redacted: [...new Set(found)] };
}

export function buildContextMessages(action: ByokAction, input: string, locale: 'zh-CN' | 'en-US'): ByokMessage[] {
  const zh = locale === 'zh-CN';
  const labels: Record<ByokAction, string> = {
    summarize: zh ? '请用中文简明摘要下面的内容，保留关键事实与数字：' : 'Summarize the following content concisely in English, keeping key facts and numbers:',
    translate: zh ? '请把下面的内容翻译成自然、符合语境的中文（勿逐字直译）：' : 'Translate the following content into natural, context-appropriate English (not word-for-word):',
    explain: zh ? '请用中文解释下面的内容，必要时给出例子：' : 'Explain the following content in English with examples when helpful:',
    extractTodos: zh ? '请从下面的内容中提取可执行待办，每行一条，以 - 开头：' : 'Extract actionable todos from the following content, one per line starting with -:',
  };
  return [
    { role: 'system', content: zh ? '你是本地新标签页里的写作与整理助手，只输出正文，不寒暄。' : 'You are a writing and organization assistant inside a local new-tab page. Output only the answer.' },
    { role: 'user', content: `${labels[action]}\n\n${input}` },
  ];
}

export function decodeByokError(error: unknown, locale: 'zh-CN' | 'en-US'): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('AbortError') || raw.includes('aborted')) return locale === 'zh-CN' ? '已取消请求' : 'Request cancelled';
  if (raw === 'missing-key') return locale === 'zh-CN' ? '还没有填写 API Key' : 'Enter an API key first';
  if (raw.startsWith('http:')) return locale === 'zh-CN' ? `请求失败（${raw.slice(5)}）` : `Request failed (${raw.slice(5)})`;
  if (raw.startsWith('endpoint:')) return locale === 'zh-CN' ? 'Endpoint 无效：仅支持 http/https，远程需 https' : 'Invalid endpoint: use http/https; remote requires https';
  if (raw.includes('Failed to fetch') || raw.includes('NetworkError')) {
    return locale === 'zh-CN' ? '网络请求失败：请确认地址允许跨域或已授权对应主机' : 'Network error: check CORS or the host permission';
  }
  return raw.slice(0, 160);
}