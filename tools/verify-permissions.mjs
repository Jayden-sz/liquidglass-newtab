/**
 * 构建前一致性校验：manifest.json 与 permissions-ledger.json、_locales、README 必须对得上。
 * 任何一项不一致就以非零退出码终止构建，避免「代码改了、披露没改」。
 *
 *   node tools/verify-permissions.mjs
 */
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkReadme } from './render-ledger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));
const readText = async (rel) => readFile(path.join(ROOT, rel), 'utf8');

const errors = [];
const fail = (message) => errors.push(message);
const sameSet = (a, b) => a.length === b.length && a.every((item) => b.includes(item));
const sorted = (list) => [...list].sort();

const manifest = await readJson('public/manifest.json');
const ledger = await readJson('permissions-ledger.json');

/* ---------- 1. 权限清单 ---------- */
const checkList = (name, manifestList, ledgerList, label) => {
  const m = sorted(Array.isArray(manifestList) ? manifestList : []);
  const l = sorted(ledgerList.map((item) => item.id ?? item.origin));
  if (!sameSet(m, l)) {
    fail(
      `${name} 与台账不一致：manifest=[${m.join(', ')}] ledger=[${l.join(', ')}]（${label}）`,
    );
  }
  const dup = l.filter((item, index) => l.indexOf(item) !== index);
  if (dup.length) fail(`${name} 在台账里有重复项：${dup.join(', ')}`);
};

checkList('permissions', manifest.permissions, ledger.permissions, '默认权限');
checkList('optional_permissions', manifest.optional_permissions, ledger.optionalPermissions, '可选权限');
checkList('host_permissions', manifest.host_permissions, ledger.hostPermissions, '默认主机权限');
checkList(
  'optional_host_permissions',
  manifest.optional_host_permissions,
  ledger.optionalHostPermissions,
  '可选主机权限',
);

/* ---------- 2. 内容脚本：必须是动态注册 ---------- */
if (Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0) {
  fail('manifest.content_scripts 不应再包含静态注入；AI 桥改为 optional_host_permissions + 动态注册');
}
const cs = ledger.contentScripts;
if (!cs || cs.registration !== 'dynamic') fail('台账 contentScripts.registration 必须是 dynamic');
if (cs) {
  const optionalPerms = ledger.optionalPermissions.map((item) => item.id);
  for (const need of cs.requiresPermissions ?? []) {
    if (!optionalPerms.includes(need)) fail(`contentScripts 依赖的 ${need} 必须在 optionalPermissions 中声明`);
  }
  for (const file of cs.files ?? []) {
    try {
      await access(path.join(ROOT, 'public', file));
    } catch {
      fail(`contentScripts 文件不存在：public/${file}`);
    }
  }
  const optionalOrigins = ledger.optionalHostPermissions.map((item) => item.origin);
  for (const origin of cs.origins ?? []) {
    if (!optionalOrigins.includes(origin)) fail(`contentScripts 注入站点 ${origin} 不在 optional_host_permissions 中`);
  }
  const aiOrigins = ledger.optionalHostPermissions.filter((item) => item.group === 'ai').map((item) => item.origin);
  if (!sameSet(sorted(cs.origins ?? []), sorted(aiOrigins))) {
    fail('contentScripts.origins 必须与台账里 group=ai 的可选主机权限完全一致');
  }
}

/* ---------- 3. 网络端点覆盖所有主机权限 ---------- */
const endpointOrigins = new Set(ledger.networkEndpoints.map((item) => item.origin));
const declaredOriginOf = (pattern) => {
  try {
    return new URL(pattern.replace(/\*$/, '')).origin;
  } catch {
    return pattern;
  }
};
for (const item of [...ledger.hostPermissions, ...ledger.optionalHostPermissions]) {
  const origin = declaredOriginOf(item.origin);
  if (!endpointOrigins.has(origin)) fail(`主机 ${item.origin} 没有对应的网络端点说明`);
  if (!item.service || !(item.purpose?.['zh-CN'] && item.purpose?.['en-US'])) {
    fail(`台账条目 ${item.origin} 缺少 service 或双语 purpose`);
  }
}
const allDeclaredOrigins = new Set(
  [...ledger.hostPermissions, ...ledger.optionalHostPermissions].map((item) => declaredOriginOf(item.origin)),
);
for (const endpoint of ledger.networkEndpoints) {
  if (!allDeclaredOrigins.has(endpoint.origin)) {
    fail(`网络端点 ${endpoint.origin} 没有声明在 host_permissions / optional_host_permissions 中`);
  }
  if (!endpoint.when?.['zh-CN'] || !endpoint.data?.['zh-CN']) fail(`网络端点 ${endpoint.origin} 缺少 when / data 说明`);
}
for (const item of ledger.permissions) {
  if (!item.purpose?.['zh-CN'] || !item.purpose?.['en-US']) fail(`权限 ${item.id} 缺少双语 purpose`);
}
for (const item of ledger.optionalPermissions) {
  if (!item.purpose?.['zh-CN'] || !item.degrade?.['zh-CN']) fail(`可选权限 ${item.id} 缺少 purpose / degrade 说明`);
}

/* ---------- 4. _locales 与 manifest 名称/描述 ---------- */
for (const locale of ['zh_CN', 'en']) {
  try {
    const messages = await readJson(`public/_locales/${locale}/messages.json`);
    for (const key of ['extName', 'extDescription']) {
      if (!messages[key]?.message) fail(`_locales/${locale}/messages.json 缺少 ${key}`);
    }
  } catch {
    fail(`缺少 public/_locales/${locale}/messages.json`);
  }
}
if (manifest.name !== '__MSG_extName__') fail('manifest.name 应使用 __MSG_extName__');
if (manifest.description !== '__MSG_extDescription__') fail('manifest.description 应使用 __MSG_extDescription__');
if (manifest.default_locale !== 'zh_CN') fail('manifest.default_locale 应为 zh_CN');
if (manifest.version !== ledger.extensionVersion) {
  fail(`manifest.version (${manifest.version}) 与台账 extensionVersion (${ledger.extensionVersion}) 不一致`);
}

/* ---------- 5. README 与界面旧文案 ---------- */
const readmeCheck = await checkReadme();
if (!readmeCheck.ok) fail(readmeCheck.reason);

const legacyPhrases = ['只有两个请求', '只有两个', '仅两个域名', '申请四项权限', '十一张卡片', '442 KB', '42 KB', '105/105', '106 项'];
for (const file of ['README.md', 'src/components/SettingsSheet.tsx', 'src/components/WelcomeDialog.tsx']) {
  const text = await readText(file);
  for (const phrase of legacyPhrases) {
    if (text.includes(phrase)) fail(`${file} 仍包含过时文案「${phrase}」`);
  }
}

/* ---------- 6. 许可证 ---------- */
if (!ledger.license || ledger.license.project !== 'MIT') fail('台账 license.project 应为 MIT');
try {
  const license = await readText('LICENSE');
  if (!license.includes('MIT License')) fail('LICENSE 不是 MIT License');
} catch {
  fail('缺少 LICENSE 文件');
}
try {
  const notices = await readText('THIRD_PARTY_NOTICES.md');
  if (!notices.includes('MIT')) fail('THIRD_PARTY_NOTICES.md 缺少许可证声明');
  for (const dep of ['react', 'react-dom', 'framer-motion', 'zustand']) {
    if (!notices.toLowerCase().includes(dep)) fail(`THIRD_PARTY_NOTICES.md 缺少依赖 ${dep}`);
  }
} catch {
  fail('缺少 THIRD_PARTY_NOTICES.md');
}

if (errors.length) {
  console.error(`[verify-permissions] 发现 ${errors.length} 个问题：`);
  for (const message of errors) console.error('  - ' + message);
  process.exit(1);
}

const summary = [
  `默认权限 ${ledger.permissions.length} 项`,
  `可选权限 ${ledger.optionalPermissions.length} 项`,
  `默认主机 ${ledger.hostPermissions.length} 个`,
  `可选主机 ${ledger.optionalHostPermissions.length} 个`,
  `动态内容脚本站点 ${cs.origins.length} 个`,
  `网络端点 ${ledger.networkEndpoints.length} 个`,
  `存储位置 ${ledger.storage.length} 处`,
];
console.log('[verify-permissions] 通过：' + summary.join('，'));