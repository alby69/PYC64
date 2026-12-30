import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processSdkRequest, runPipeline, hexDump } from './src/compiler/engine.js';
import {
  C64_GAME_ENGINE_MODULES,
  C64_GAME_ENGINE_ROUTINES,
  C64_GAME_ENGINE_ALL_ROUTINES,
  createC64GameEnginePreset,
  generateC64DslWrappers,
} from './src/compiler/c64EngineBridge.js';
import {
  convertGridToC64Sprite,
  convertMelodyToSidData,
  convertPngToC64Sprite,
  convertTiledMapToRle,
} from './src/compiler/assetPipeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

let compiledCount = 0;
let totalCompileTimeMs = 0;

// In-memory workspace files seeded from disk examples
const workspaceFiles = new Map<string, string>();

async function loadInitialExamples() {
  const candidates: Array<{ name: string; filePath: string }> = [
    { name: 'test_python.c64', filePath: path.join(__dirname, 'test_python.c64') },
  ];

  const examplesDir = path.join(__dirname, 'examples');
  try {
    const entries = await fs.readdir(examplesDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && (entry.name.endsWith('.c64') || entry.name.endsWith('.asm'))) {
        candidates.push({
          name: `examples/${entry.name}`,
          filePath: path.join(examplesDir, entry.name),
        });
      }
    }
  } catch {
    // examples dir optional
  }

  for (const item of candidates) {
    try {
      const content = await fs.readFile(item.filePath, 'utf-8');
      workspaceFiles.set(item.name, content);
    } catch {
      // ignore missing file
    }
  }
}

async function startServer() {
  await loadInitialExamples();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health & Metrics (ported from pyc64c/api_server.py)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/metrics', (_req, res) => {
    res.json({
      status: 'healthy',
      compiled_count: compiledCount,
      average_compile_time_ms:
        compiledCount > 0 ? Number((totalCompileTimeMs / compiledCount).toFixed(2)) : 0.0,
    });
  });

  // SDK / Compiler endpoint (ported from pyc64c/api_server.py)
  app.post('/compile', (req, res) => {
    const sdkResponse = processSdkRequest(req.body || {});
    compiledCount += 1;
    totalCompileTimeMs += sdkResponse?.metrics?.compile_time_ms || 0;
    res.json(sdkResponse);
  });

  // IDE compile endpoint returning full listing + hex + labels for the Web TUI
  app.post('/api/ide/compile', (req, res) => {
    const { source_code = '', options = {} } = req.body || {};
    const engineRes = runPipeline(String(source_code), {
      generate_symbols: true,
      ...options,
    });
    compiledCount += 1;
    totalCompileTimeMs += engineRes.metrics.compile_time_ms || 0;

    res.json({
      success: engineRes.success,
      prg_base64: engineRes.prg ? Buffer.from(engineRes.prg).toString('base64') : null,
      prg_size: engineRes.metrics.binary_size_bytes || 0,
      basic_code: engineRes.basic_code,
      acme_asm: engineRes.acme_asm,
      listing: engineRes.listing,
      source_map: engineRes.source_map,
      labels: engineRes.labels,
      symbols: engineRes.symbols,
      external_imports: engineRes.external_imports,
      hex_lines: engineRes.prg ? hexDump(engineRes.prg) : [],
      metrics: engineRes.metrics,
      diagnostics: engineRes.diagnostics,
    });
  });

  // Shared memory map contract for C64GameEngine integration
  app.get('/api/engine/memory-map', async (_req, res) => {
    try {
      const mapPath = path.join(__dirname, 'docs', 'engine_memory_map.json');
      const raw = await fs.readFile(mapPath, 'utf-8');
      res.type('application/json').send(raw);
    } catch {
      res.status(404).json({ error: 'Engine memory map contract not found' });
    }
  });

  // C64GameEngine module inventory, ABI preset & Level-3 DSL wrappers
  app.get('/api/engine/bridge', (_req, res) => {
    const preset = createC64GameEnginePreset();
    res.json({
      modules: C64_GAME_ENGINE_MODULES,
      routines: C64_GAME_ENGINE_ROUTINES,
      extended_routines: C64_GAME_ENGINE_ALL_ROUTINES,
      manifest: preset,
      dsl_wrappers_c64: generateC64DslWrappers(preset),
    });
  });

  // Integrated Asset Pipeline conversion endpoint (PNG/Grid -> Sprite, Tiled -> RLE, Notes -> SID)
  app.post('/api/assets/convert', async (req, res) => {
    try {
      const { type, name, mode, data, png_base64, speed_frames, loop } = req.body || {};
      if (type === 'sprite_png') {
        const buf = Uint8Array.from(Buffer.from(String(png_base64 || ''), 'base64'));
        const result = await convertPngToC64Sprite(buf, { name, mode });
        res.json({ ok: true, result });
        return;
      }
      if (type === 'sprite_grid') {
        const result = convertGridToC64Sprite(String(data || ''), { name, mode });
        res.json({ ok: true, result });
        return;
      }
      if (type === 'tilemap') {
        const result = convertTiledMapToRle(data, { name });
        res.json({ ok: true, result });
        return;
      }
      if (type === 'sid') {
        const result = convertMelodyToSidData(data, {
          name,
          speedFrames: typeof speed_frames === 'number' ? speed_frames : 6,
          loop: typeof loop === 'boolean' ? loop : true,
        });
        res.json({ ok: true, result });
        return;
      }
      res.status(400).json({ ok: false, error: `Unsupported asset conversion type: ${String(type)}` });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // Workspace file browser endpoints
  app.get('/api/files', (_req, res) => {
    const files = Array.from(workspaceFiles.entries()).map(([name, content]) => ({
      name,
      size: content.length,
      content,
    }));
    res.json({ files });
  });

  app.post('/api/files', (req, res) => {
    const { name, content } = req.body || {};
    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Filename is required' });
      return;
    }
    const cleanName = name.replace(/^\/+/, '');
    workspaceFiles.set(cleanName, String(content ?? ''));
    res.json({ ok: true, name: cleanName });
  });

  app.delete('/api/files', (req, res) => {
    const name = String(req.query.name || '');
    if (!name || !workspaceFiles.has(name)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    workspaceFiles.delete(name);
    res.json({ ok: true });
  });

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PYC64 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PYC64 server:', err);
  process.exit(1);
});
