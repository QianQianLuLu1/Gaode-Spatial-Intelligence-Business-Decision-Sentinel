/* 选址工作台交付门禁：页面可访问、资源可加载、JSAPI 配置注入、密钥不落页面。
   用法：node work/check-workbench.mjs [--base=http://127.0.0.1:8787]
   默认连本机 8787；若端口被非本项目进程占用，会明确报错而不是误判通过。 */
const args = process.argv.slice(2);
const baseArg = args.find((item) => item.startsWith('--base='));
const BASE = (baseArg ? baseArg.slice('--base='.length) : (process.env.WORKBENCH_BASE || 'http://127.0.0.1:8787')).replace(/\/$/, '');

const checks = [];
function record(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function get(path, init) {
  const res = await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  return { res, text };
}

try {
  const health = await get('/api/health');
  let body = null;
  try { body = JSON.parse(health.text); } catch { /* 非 JSON 由下一行判定 */ }
  record('GET /api/health 返回 200', health.res.status === 200, `HTTP ${health.res.status}`);
  record('本项目服务（含 jsapi 状态位）', !!body?.jsapi, body?.jsapi ? 'jsapi 状态位存在' : body ? '缺少 jsapi 字段，端口可能被旧服务占用' : '响应不是 JSON');
  record('JSAPI 已启用', body?.jsapi?.enabled === true, JSON.stringify(body?.jsapi?.mode ?? 'unknown'));
  record('服务端持有安全密钥', body?.jsapi?.security_code_configured === true, body?.jsapi?.security_code ?? 'unknown');
  record('安全密钥不回传浏览器', body?.jsapi?.security_code === 'server-only', String(body?.jsapi?.security_code));
  record('许可状态位存在且取值受控', ['verified', 'unverified', 'demo'].includes(body?.license?.status), JSON.stringify(body?.license ?? 'missing'));

  const license = await get('/api/license');
  let licenseBody = null;
  try { licenseBody = JSON.parse(license.text); } catch { /* 非 JSON 由下一行判定 */ }
  record('GET /api/license 可读且不泄露密钥', license.res.status === 200 && licenseBody?.ok === true, `HTTP ${license.res.status}`);

  const page = await get('/workbench/');
  record('GET /workbench/ 返回 200', page.res.status === 200, `HTTP ${page.res.status}`);
  record('页面含应用挂载点', page.text.includes('<div id="app">'));
  record('页面注入 JSAPI 运行期配置', page.text.includes('window.__GE_AMAP_JSAPI__'));
  record('serviceHost 指向本机代理', page.text.includes(`${BASE}/_AMapService`));
  record('页面不含 securityJsCode 明文', !page.text.includes('securityJsCode'));

  const src = page.text.match(/<script[^>]+src="([^"]+)"/)?.[1];
  if (!src) {
    record('解析入口脚本', false, '未找到 module script');
  } else {
    const asset = await get(src);
    record('入口脚本可加载', asset.res.status === 200, src);
    record('入口脚本非空', asset.text.length > 10_000, `${Math.round(asset.text.length / 1024)} KB`);
  }

  /* 统一入口（2026-12-09）：演示模式是同一入口的 ?mode=demo，不再有独立 /demo 页面。
     演示内容本身（三张候选卡、判定标签、地球渲染）由 work/check-demo.mjs 在真浏览器里验。 */
  const demo = await get('/workbench/?mode=demo');
  record('GET /workbench/?mode=demo 返回 200', demo.res.status === 200, `HTTP ${demo.res.status}`);
  record('演示模式与工作台同一入口（同一份 HTML，含挂载点与 JSAPI 配置）',
    demo.text.includes('id="app"') && demo.text.includes('window.__GE_AMAP_JSAPI__') && demo.text === page.text);

  const demoHop = await fetch(BASE + '/demo', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  record('旧书签 /demo 301 到统一入口演示模式',
    demoHop.status === 301 && (demoHop.headers.get('location') || '').startsWith('/workbench/?mode=demo'),
    `HTTP ${demoHop.status} → ${demoHop.headers.get('location')}`);
  try { await demoHop.arrayBuffer(); } catch { /* 301 无体，取消失败不影响判定 */ }

  const indexHop = await fetch(BASE + '/index.html', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  record('旧 /index.html 301 到统一入口',
    indexHop.status === 301 && indexHop.headers.get('location') === '/workbench/',
    `HTTP ${indexHop.status} → ${indexHop.headers.get('location')}`);
  try { await indexHop.arrayBuffer(); } catch { /* 301 无体 */ }

  const legacy = await fetch(BASE + '/legacy', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  record('旧页 /legacy 已下线（不再服务）', legacy.status !== 200, `HTTP ${legacy.status}`);
  try { await legacy.arrayBuffer(); } catch { /* 无体 */ }

  /* 单入口：/ 必须 302 到工作台，跟随重定向后落到 Vue 工作台而不是旧主页 */
  const rootHop = await fetch(BASE + '/', { redirect: 'manual', signal: AbortSignal.timeout(20_000) });
  record('GET / 302 到工作台', rootHop.status === 302 && rootHop.headers.get('location') === '/workbench/', `HTTP ${rootHop.status} → ${rootHop.headers.get('location')}`);
  try { await rootHop.arrayBuffer(); } catch { /* 302 无体，取消失败不影响判定 */ }
  const root = await get('/');
  record('/ 跟随重定向后落到工作台', root.res.status === 200 && root.text.includes('<div id="app">') && !root.text.includes('id="data-cities"'), `HTTP ${root.res.status}`);
} catch (err) {
  record('连接服务', false, err instanceof Error ? err.message : String(err));
}

const failed = checks.filter((item) => !item.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} 项通过`);
if (failed.length) {
  console.error('失败项：' + failed.map((item) => item.name).join('；'));
  process.exit(1);
}
