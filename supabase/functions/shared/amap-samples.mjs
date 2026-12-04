/* 高德冻结样例的重放与覆盖校验（Node / 单文件预览共用）。
   现有 shared/samples.mjs 只按 URL 签名匹配（GET 上游），而 MCP 是 POST /mcp + JSON-RPC body：
   同一端点承载全部工具，工具与参数只在 body 里。因此高德样例独立成一套「工具名 + 规范化参数」
   精确匹配的重放器，不改动 samples.mjs（它是天气/汇率/气候/GE 的共用事实源）。

   匹配语义：只做精确命中，不做最近邻/模糊猜测；未命中即“无数据”，由调用方返回不可达语义，
   不得为了让演示好看而合成或推算观测值。

   工厂形式便于预览构建 toString() 内联：函数体自包含，不引用模块级变量。 */

export function createAmapSampleReplay(manifest, readSample, canon) {
  const rows = (manifest && Array.isArray(manifest.tools)) ? manifest.tools : [];
  const capturedAt = (manifest && typeof manifest.captured_at === 'string') ? manifest.captured_at : null;

  function keyOf(row) {
    if (typeof row.args_key === 'string' && row.args_key) return row.args_key;
    return canon(row.args || {});
  }

  /** 精确命中：工具名全等 + 规范化参数全等 */
  function lookup(tool, args) {
    if (!tool) return null;
    const want = canon(args || {});
    for (const row of rows) {
      if (row.tool !== tool) continue;
      if (keyOf(row) === want) return row;
    }
    return null;
  }

  /** 该工具是否有任意一条样例（POI 详情这类 id 依赖上游返回时用于覆盖校验） */
  function anyFor(tool) {
    return rows.find((row) => row.tool === tool) || null;
  }

  async function replay(tool, args) {
    const row = lookup(tool, args);
    if (!row) return null;
    try {
      const raw = await readSample(row.file);
      if (raw == null) return null;
      return { row, raw };
    } catch {
      return null;
    }
  }

  function describe() {
    return { captured_at: capturedAt, count: rows.length, tools: [...new Set(rows.map((row) => row.tool))] };
  }

  return { lookup, anyFor, replay, describe, capturedAt, rows };
}

/** 对照必录清单校验 manifest，返回缺失清单（空数组 = 覆盖完备） */
export function amapCoverageGaps(manifest, required, canon) {
  const rows = (manifest && Array.isArray(manifest.tools)) ? manifest.tools : [];
  const gaps = [];
  for (const req of required || []) {
    const hit = rows.filter((row) => row.tool === req.tool);
    if (!hit.length) { gaps.push(req.tool + ': 无任何样例'); continue; }
    if (req.args == null) continue; /* 只要求有任意一条（如 POI 详情的 id 依赖上游） */
    const want = canon(req.args);
    if (!hit.some((row) => (typeof row.args_key === 'string' && row.args_key
      ? row.args_key === want : canon(row.args || {}) === want))) {
      gaps.push(req.tool + ': 缺参数 ' + want);
    }
  }
  return gaps;
}
