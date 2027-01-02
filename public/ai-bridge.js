/**
 * LiquidGlass AI 桥：在 DeepSeek / 豆包 / 文心一言 / 腾讯元宝 / Kimi / 千问 运行。
 * 新标签页把图文写进 chrome.storage.local，这里读取后填入站内输入框并发送。
 * 每条 pending 独立成键，多站同搜时多个标签页不会互相覆盖；不读取会话内容。
 */
(() => {
  const LEGACY_KEY = 'lg.aiPending';
  const KEY_PREFIX = 'lg.aiPending.';
  const TAB_KEY = 'lg.aiPendingTab';
  const params = new URLSearchParams(location.search);
  const paramPendingId = params.get('lg_pending');
  const paramTarget = params.get('lg_target') || '';

  // 有些站点会把根路径 302 到 /chat，查询参数可能丢；用 sessionStorage 把
  // 当前标签页的 pending 接力过去。sessionStorage 按标签页隔离，不会串站。
  function readTabPending() {
    try {
      const raw = sessionStorage.getItem(TAB_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  function writeTabPending(value) {
    try {
      sessionStorage.setItem(TAB_KEY, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  }
  function clearTabPending() {
    try {
      sessionStorage.removeItem(TAB_KEY);
    } catch {
      /* ignore */
    }
  }

  const tabPending = readTabPending();
  const pendingId = paramPendingId || (tabPending && tabPending.id) || '';
  const target = paramTarget || (tabPending && tabPending.target) || '';
  if (paramPendingId) writeTabPending({ id: paramPendingId, target: paramTarget });
  if (!pendingId) return;
  const ownKey = `${KEY_PREFIX}${pendingId}`;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const readPending = () =>
    new Promise((resolve) => {
      try {
        chrome.storage.local.get([ownKey, LEGACY_KEY], (result) => {
          const own = result && result[ownKey];
          if (own && own.id === pendingId) {
            resolve({ pending: own, key: ownKey });
            return;
          }
          const legacy = result && result[LEGACY_KEY];
          if (legacy && !Array.isArray(legacy) && legacy.id === pendingId) {
            resolve({ pending: legacy, key: LEGACY_KEY });
            return;
          }
          resolve(null);
        });
      } catch {
        resolve(null);
      }
    });

  const clearPending = (key) =>
    new Promise((resolve) => {
      try {
        chrome.storage.local.remove(key, resolve);
      } catch {
        resolve();
      }
    });

  function cleanUrl() {
    try {
      const next = new URL(location.href);
      next.searchParams.delete('lg_pending');
      next.searchParams.delete('lg_target');
      history.replaceState(null, '', next.pathname + (next.search ? next.search : '') + next.hash);
    } catch {
      /* ignore */
    }
  }

  function finishTab() {
    clearTabPending();
    cleanUrl();
  }

  function visible(node) {
    if (!(node instanceof HTMLElement)) return false;
    const rect = node.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return false;
    const style = getComputedStyle(node);
    return style.visibility !== 'hidden' && style.display !== 'none' && style.pointerEvents !== 'none';
  }

  /**
   * 站点专属选择器放在前面：Kimi 是 Lexical、千问是自绘 sender、元宝是通用 textarea。
   * 找不到专属结构时再退回通用选择器，站点改版不会直接失联。
   */
  const TARGET_INPUT_SELECTORS = {
    kimi: [
      'div.chat-input-editor[contenteditable="true"]',
      '[data-lexical-editor="true"][contenteditable="true"]',
      '[contenteditable="true"][role="textbox"]',
    ],
    yuanbao: [
      'textarea:not([disabled])',
      'div[contenteditable="true"]',
      '[role="textbox"]',
    ],
    qianwen: [
      '.t-chat__sender div[contenteditable="true"]',
      '.t-chat-sender div[contenteditable="true"]',
      '[class*="sender"] div[contenteditable="true"]',
      '[class*="input"] div[contenteditable="true"]',
    ],
  };

  const COMMON_INPUT_SELECTORS = [
    'textarea:not([disabled])',
    'div[contenteditable="true"]',
    '[role="textbox"]',
    '[placeholder*="发送"]',
    '[placeholder*="问点"]',
    '[placeholder*="问"]',
  ];

  function findInput() {
    const selectors = [...(TARGET_INPUT_SELECTORS[target] || []), ...COMMON_INPUT_SELECTORS];
    let best = null;
    let bestArea = 0;
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (!visible(node)) continue;
        const rect = node.getBoundingClientRect();
        if (rect.top < 60) continue;
        const area = rect.width * rect.height;
        if (area > bestArea) {
          best = node;
          bestArea = area;
        }
      }
      if (best) break;
    }
    return best;
  }

  async function waitForInput(timeout = 12000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const input = findInput();
      if (input) return input;
      await sleep(80);
    }
    return null;
  }

  function setNativeValue(element, value) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value');
    if (descriptor && descriptor.set) descriptor.set.call(element, value);
    else element.value = value;
    element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: value }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setText(element, value) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      setNativeValue(element, value);
      return;
    }
    element.focus();
    let inserted = false;
    try {
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
      inserted = document.execCommand('insertText', false, value);
    } catch {
      inserted = false;
    }
    if (inserted && (element.textContent || '').includes(value)) return;
    element.textContent = '';
    const paragraph = document.createElement('p');
    paragraph.textContent = value;
    element.appendChild(paragraph);
    element.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: value }));
    element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: value }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function pressEnter(element) {
    const targets = [element, document.activeElement, document.body].filter(Boolean);
    for (const node of targets) {
      for (const type of ['keydown', 'keypress', 'keyup']) {
        node.dispatchEvent(
          new KeyboardEvent(type, {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
          }),
        );
      }
    }
  }

  const TARGET_SEND_SELECTORS = {
    kimi: [
      'button[type="submit"]',
      'button[aria-label*="发送"]',
      'button[aria-label*="Send"]',
      '[role="button"][aria-label*="发送"]',
      '[role="button"][aria-label*="Send"]',
      'button[class*="send"]',
      '[class*="send"] button',
    ],
    yuanbao: [
      'button[type="submit"]',
      'button[aria-label*="发送"]',
      'button[title*="发送"]',
      '[role="button"][aria-label*="发送"]',
      '[class*="send"] button',
      '[class*="send-btn"]',
    ],
    qianwen: [
      'button[type="submit"]',
      'button[aria-label*="发送"]',
      'button[title*="发送"]',
      '[class*="send"] button',
      '[class*="send-btn"]',
    ],
  };

  const COMMON_SEND_SELECTORS = [
    'button[type="submit"]',
    'button[aria-label*="发送"]',
    'button[aria-label*="Send"]',
    '[role="button"][aria-label*="发送"]',
    '[role="button"][aria-label*="Send"]',
    'button[data-testid*="send"]',
    '[class*="send-btn"]',
    '[class*="send_button"]',
    '[class*="send-button"]',
  ];

  function findSendButton(input) {
    const selectors = [...(TARGET_SEND_SELECTORS[target] || []), ...COMMON_SEND_SELECTORS];
    const inputRect = input.getBoundingClientRect();
    const candidates = [];
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (!visible(node)) continue;
        if (node.hasAttribute('disabled') || node.getAttribute('aria-disabled') === 'true') continue;
        candidates.push(node);
      }
    }
    candidates.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const da = Math.abs(ra.right - inputRect.right) + Math.abs(ra.bottom - inputRect.bottom);
      const db = Math.abs(rb.right - inputRect.right) + Math.abs(rb.bottom - inputRect.bottom);
      return da - db;
    });
    return candidates[0] || null;
  }

  function click(node) {
    const rect = node.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, view: window, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      const EventCtor = type.startsWith('pointer') && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
      node.dispatchEvent(new EventCtor(type, base));
    }
    if (typeof node.click === 'function') node.click();
  }

  async function dataUrlToFile(dataUrl, name, type) {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    return new File([blob], name || 'image.png', { type: type || blob.type || 'image/png' });
  }

  function previewCount() {
    return document.querySelectorAll(
      'img[src^="blob:"], img[src^="data:image"], [class*="attachment"] img, [class*="upload"] img, [class*="file-item"], [class*="fileItem"], [data-testid*="attachment"], [data-testid*="upload"]',
    ).length;
  }

  async function waitForPreview(before, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (previewCount() > before) return true;
      await sleep(50);
    }
    return false;
  }

  const DEFAULT_IMAGE_WAIT_BY_TARGET = { deepseek: 5000 };
  const IMAGE_WAIT_MIN = 0;
  const IMAGE_WAIT_MAX = 15000;

  function resolveImageWaitMs(pending) {
    const rawWait = pending ? pending.imageWaitMs : undefined;
    if (rawWait !== undefined && rawWait !== null && rawWait !== '') {
      const explicit = Number(rawWait);
      if (Number.isFinite(explicit) && explicit >= 0) {
        return Math.min(IMAGE_WAIT_MAX, Math.max(IMAGE_WAIT_MIN, Math.round(explicit)));
      }
    }
    return DEFAULT_IMAGE_WAIT_BY_TARGET[target] || 2800;
  }

  /** 上传中常见标记；只收窄到进度条和明确的上传类名，避免把页面加载动画当上传 */
  function uploadBusy() {
    const selectors = [
      '[role="progressbar"]',
      '[data-uploading="true"]',
      '[class*="uploading"]',
      '[class*="upload-progress"]',
      '[class*="attachment"][class*="loading"]',
    ];
    return selectors.some((selector) =>
      Array.from(document.querySelectorAll(selector)).some((node) => visible(node)),
    );
  }

  async function waitForUploadSettled(settleUntil, extraGrace = 1800) {
    const hardEnd = settleUntil + extraGrace;
    while (Date.now() < settleUntil || (Date.now() < hardEnd && uploadBusy())) {
      await sleep(120);
    }
  }

  async function waitForSendButton(input, timeout = 3500) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const button = findSendButton(input);
      if (button || !uploadBusy()) return button;
      await sleep(120);
    }
    return findSendButton(input);
  }

  function findFileInput() {
    const inputs = Array.from(document.querySelectorAll('input[type="file"]')).filter(
      (node) => !node.disabled,
    );
    const scored = inputs
      .map((node) => {
        const accept = String(node.getAttribute('accept') || '').toLowerCase();
        const score = accept.includes('image') ? 2 : accept === '' ? 1 : 0;
        return { node, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);
    return scored[0]?.node || null;
  }

  async function attachImage(input, file) {
    // 严格单一路径：只要站点存在图片文件输入，就只走文件输入，绝不再补一次 paste。
    const before = previewCount();
    const fileInput = findFileInput();
    if (fileInput) {
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        fileInput.files = transfer.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await waitForPreview(before, 900);
        return true;
      } catch {
        /* 文件输入不可用时才退回 paste */
      }
    }

    const pasteBefore = previewCount();
    const dt = new DataTransfer();
    dt.items.add(file);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
    try {
      if (event.clipboardData !== dt) Object.defineProperty(event, 'clipboardData', { value: dt });
    } catch {
      /* ignore */
    }
    input.focus();
    input.dispatchEvent(event);
    return waitForPreview(pasteBefore, 900);
  }

  async function activateWorkMode() {
    if (target !== 'doubao-work') return false;
    const nodes = Array.from(document.querySelectorAll('button, [role="tab"], [role="button"], a'));
    const work = nodes.find((node) => {
      const text = (node.textContent || '').replace(/\s+/g, '').trim();
      return (text === '工作' || text === '工作模式') && visible(node);
    });
    if (!work) return false;
    click(work);
    await sleep(320);
    return true;
  }

  async function run() {
    const record = await readPending();
    if (!record || !record.pending || record.pending.id !== pendingId) {
      finishTab();
      return;
    }
    const pending = record.pending;
    if (!pending.createdAt || Date.now() - pending.createdAt > 5 * 60 * 1000) {
      await clearPending(record.key);
      finishTab();
      return;
    }

    let input = await waitForInput();
    if (!input) {
      await clearPending(record.key);
      finishTab();
      return;
    }

    // 工作模式：找到输入框后再点标签，避免在页面还没挂载时空等
    if (await activateWorkMode()) {
      input = findInput() || input;
    }

    let imageSettleUntil = 0;
    if (pending.image && pending.image.dataUrl) {
      try {
        const file = await dataUrlToFile(pending.image.dataUrl, pending.image.name, pending.image.type);
        await attachImage(input, file);
        const waitMs = resolveImageWaitMs(pending);
        // 预览出现只代表前端接住文件；DeepSeek 等站点还要把文件传完才能发送
        imageSettleUntil = Date.now() + waitMs;
      } catch {
        /* 图片失败时仍然发送文字 */
      }
    }

    const text = String(pending.query || (pending.image ? '请描述并分析这张图片。' : '')).trim();
    if (text) {
      setText(input, text);
      // Lexical / ProseMirror 需要一帧把编辑器状态同步到发送按钮
      await sleep(180);
    }

    if (imageSettleUntil > 0) {
      await waitForUploadSettled(imageSettleUntil);
    }

    const button = await waitForSendButton(input);
    if (button) click(button);
    else pressEnter(input);

    await sleep(260);
    const stillThere = input.textContent || input.value || '';
    if (text && stillThere.includes(text) && !button) pressEnter(input);

    await sleep(360);
    await clearPending(record.key);
    finishTab();
  }

  setTimeout(() => {
    void run();
  }, 60);
})();