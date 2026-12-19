/**
 * 权限台账渲染器：README 的「权限与网络」区块由 permissions-ledger.json 生成。
 *
 *   node tools/render-ledger.mjs          重写 README 中的台账区块
 *   node tools/render-ledger.mjs --check  只校验 README 是否与台账一致（不一致退出码 1）
 *
 * 设置页与欢迎层在运行时直接 import 同一份 JSON，这里保证文档同源。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEDGER_PATH = path.join(ROOT, 'permissions-ledger.json');
export const README_PATH = path.join(ROOT, 'README.md');
export const START_MARK = '<!-- LEDGER:START -->';
export const END_MARK = '<!-- LEDGER:END -->';

const zh = (value) => (typeof value === 'string' ? value : value?.['zh-CN'] ?? value?.['en-US'] ?? '');
const code = (value) => '`' + String(value).replace(/\|/g, '\\|') + '`';

export function renderLedgerBlock(ledger) {
  const lines = [];
  lines.push('### 默认权限（安装时申请）');
  lines.push('');
  lines.push('| 权限 | 说明 |');
  lines.push('| --- | --- |');
  for (const item of ledger.permissions) {
    lines.push(`| ${code(item.id)} | ${zh(item.purpose)} |`);
  }
  lines.push('');
  lines.push('### 可选权限（使用时才申请，可拒绝）');
  lines.push('');
  lines.push('| 权限 | 用途 | 拒绝后 |');
  lines.push('| --- | --- | --- |');
  for (const item of ledger.optionalPermissions) {
    lines.push(
      `| ${code(item.id)} | ${zh(item.purpose)}${item.tradeoff ? ` ${zh(item.tradeoff)}` : ''} | ${zh(item.degrade)} |`,
    );
  }
  lines.push('');
  lines.push('### 默认主机权限（安装时申请）');
  lines.push('');
  lines.push('| 主机 | 服务 | 用途 |');
  lines.push('| --- | --- | --- |');
  for (const item of ledger.hostPermissions) {
    lines.push(`| ${code(item.origin)} | ${item.service} | ${zh(item.purpose)} |`);
  }
  lines.push('');
  lines.push('### 可选主机权限（首次使用对应功能时申请）');
  lines.push('');
  lines.push('| 主机 | 服务 | 分组 | 用途 |');
  lines.push('| --- | --- | --- | --- |');
  for (const item of ledger.optionalHostPermissions) {
    lines.push(`| ${code(item.origin)} | ${item.service} | ${item.group} | ${zh(item.purpose)} |`);
  }
  lines.push('');
  lines.push('### 内容脚本（动态注册）');
  lines.push('');
  const cs = ledger.contentScripts;
  lines.push(
    `- 脚本：${cs.files.map(code).join('、')}，${code(cs.runAt)}，注册 id ${code(cs.id)}，方式：${code(cs.registration)}，依赖可选权限 ${cs.requiresPermissions.map(code).join('、')}。`,
  );
  lines.push(`- 注入站点（${cs.origins.length} 个，均在可选主机权限内）：${cs.origins.map(code).join('、')}`);
  lines.push(`- 用途：${zh(cs.purpose)}`);
  lines.push(`- 取舍：${zh(cs.tradeoff)}`);
  lines.push('');
  lines.push('### 网络端点');
  lines.push('');
  lines.push('| 端点 | 服务 | 路径 | 何时请求 | 发送内容 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const item of ledger.networkEndpoints) {
    lines.push(
      `| ${code(item.origin)} | ${item.service} | ${code(item.endpoint)} | ${zh(item.when)} | ${zh(item.data)} |`,
    );
  }
  lines.push('');
  lines.push('### 本地存储位置');
  lines.push('');
  lines.push('| 位置 | 键 / 仓库 | 内容 |');
  lines.push('| --- | --- | --- |');
  for (const item of ledger.storage) {
    lines.push(`| ${code(item.location)} | ${item.keys.map(code).join('、')} | ${zh(item.what)} |`);
  }
  lines.push('');
  lines.push(`> 以上清单由 ${code('permissions-ledger.json')} 生成（${code('node tools/render-ledger.mjs')}），构建前由 ${code('tools/verify-permissions.mjs')} 校验与 manifest 一致；设置页与首装欢迎层渲染的是同一份台账。`);
  return lines.join('\n');
}

export function replaceBlock(readme, block) {
  const start = readme.indexOf(START_MARK);
  const end = readme.indexOf(END_MARK);
  if (start === -1 || end === -1 || end < start) return null;
  return readme.slice(0, start) + START_MARK + '\n' + block + '\n' + END_MARK + readme.slice(end + END_MARK.length);
}

export async function checkReadme() {
  const ledger = JSON.parse(await readFile(LEDGER_PATH, 'utf8'));
  const readme = await readFile(README_PATH, 'utf8');
  const expected = replaceBlock(readme, renderLedgerBlock(ledger));
  if (expected == null) return { ok: false, reason: 'README 缺少 LEDGER 标记区块' };
  if (expected !== readme) return { ok: false, reason: 'README 权限区块与台账不一致，请运行 node tools/render-ledger.mjs' };
  return { ok: true };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes('--check');
  const ledger = JSON.parse(await readFile(LEDGER_PATH, 'utf8'));
  if (check) {
    const result = await checkReadme();
    if (!result.ok) {
      console.error(`[ledger] ${result.reason}`);
      process.exit(1);
    }
    console.log('[ledger] README 与台账一致');
  } else {
    const readme = await readFile(README_PATH, 'utf8');
    const next = replaceBlock(readme, renderLedgerBlock(ledger));
    if (next == null) {
      console.error('[ledger] README 里找不到 LEDGER:START / LEDGER:END 标记');
      process.exit(1);
    }
    await writeFile(README_PATH, next, 'utf8');
    console.log('[ledger] 已用 permissions-ledger.json 重写 README 权限区块');
  }
}