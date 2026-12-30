import fs from 'node:fs/promises';
import path from 'node:path';
import { runPipeline } from '../src/compiler/engine.js';
import {
  createC64GameEnginePreset,
  generateC64DslWrappers,
  parseEngineSymbols,
} from '../src/compiler/c64EngineBridge.js';

function usage() {
  console.log(
    `Usage: npm run build-game -- <input.c64> [options]

Options:
  --out <dir>            Output directory (default: output)
  --engine-mode          Reserve C64GameEngine ZP ($02-$1F) and enable engine ABI preset
  --engine-dir <dir>     Auto-locate/use synced engine build from C64GameEngine or vendor/engine-build
  --engine-sym <file>    Path to VICE .sym or ACME symbols file from C64GameEngine
  --engine-bin <file>    Path to compiled C64GameEngine binary/PRG for static linking
  --engine-addr <hex>    Override load address for raw engine binary (e.g. $0813 or $4000)
  --emit-wrappers        Generate C64GameEngine Level-3 .c64 DSL wrappers file
  --sim                  Run built-in 6502 CPU smoke simulation`
  );
}

async function fileExists(p: string): Promise<boolean> {
  try {
    const s = await fs.stat(p);
    return s.isFile();
  } catch {
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    usage();
    process.exit(args.length === 0 ? 1 : 0);
  }

  let inputFile = '';
  let outDir = 'output';
  let engineMode = false;
  let engineDir = '';
  let engineSymPath = '';
  let engineBinPath = '';
  let engineAddr: number | undefined;
  let emitWrappers = false;
  let simulate = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out' && args[i + 1]) outDir = args[++i];
    else if (a === '--engine-mode') engineMode = true;
    else if (a === '--engine-dir' && args[i + 1]) {
      engineDir = args[++i];
      engineMode = true;
    } else if (a === '--engine-sym' && args[i + 1]) {
      engineSymPath = args[++i];
      engineMode = true;
    } else if (a === '--engine-bin' && args[i + 1]) {
      engineBinPath = args[++i];
      engineMode = true;
    } else if (a === '--engine-addr' && args[i + 1]) {
      const rawAddr = args[++i].replace(/^\$/, '0x');
      engineAddr = Number.parseInt(rawAddr, rawAddr.startsWith('0x') ? 16 : 10);
    } else if (a === '--emit-wrappers') emitWrappers = true;
    else if (a === '--sim') simulate = true;
    else if (!a.startsWith('-')) inputFile = a;
  }

  if (!inputFile) {
    console.error('Error: missing input .c64 file.');
    process.exit(1);
  }

  // Auto-discover synced engine build artifacts when --engine-mode is active
  if (engineMode && (!engineSymPath || !engineBinPath)) {
    const searchDirs = [
      engineDir,
      path.resolve('vendor/engine-build'),
      path.resolve('../C64GameEngine/build'),
    ].filter(Boolean);
    for (const dir of searchDirs) {
      const candSym = path.join(dir, 'engine.symbols');
      const candBin = path.join(dir, 'engine.prg');
      if (!engineSymPath && (await fileExists(candSym))) engineSymPath = candSym;
      if (!engineBinPath && (await fileExists(candBin))) engineBinPath = candBin;
    }
  }

  const source = await fs.readFile(inputFile, 'utf-8');
  let engineSymbols: Record<string, number> = {};
  if (engineSymPath) {
    const symRaw = await fs.readFile(engineSymPath, 'utf-8');
    engineSymbols = parseEngineSymbols(symRaw);
  }

  let engineBinaryBase64: string | undefined;
  if (engineBinPath) {
    const binBuf = await fs.readFile(engineBinPath);
    engineBinaryBase64 = binBuf.toString('base64');
  }

  const result = runPipeline(source, {
    generate_symbols: true,
    simulate,
    engine_mode: engineMode,
    engine_symbols: engineSymbols,
    engine_binary_base64: engineBinaryBase64,
    engine_load_addr: engineAddr,
  });

  if (!result.success || !result.prg) {
    console.error('Build failed:');
    for (const d of result.diagnostics) {
      console.error(`  [${d.severity.toUpperCase()}][${d.source}] ${d.line ? `L${d.line}: ` : ''}${d.message}`);
    }
    process.exit(1);
  }

  await fs.mkdir(outDir, { recursive: true });
  const baseName = path.basename(inputFile, path.extname(inputFile));

  await fs.writeFile(path.join(outDir, `${baseName}.prg`), result.prg);
  await fs.writeFile(path.join(outDir, `${baseName}.asm`), result.acme_asm, 'utf-8');
  await fs.writeFile(path.join(outDir, `${baseName}.sym`), result.symbols, 'utf-8');
  await fs.writeFile(
    path.join(outDir, `${baseName}.map.json`),
    JSON.stringify(
      {
        game: baseName,
        metrics: result.metrics,
        external_imports: result.external_imports,
        source_map: result.source_map,
      },
      null,
      2
    ),
    'utf-8'
  );

  if (emitWrappers) {
    const wrappers = generateC64DslWrappers(createC64GameEnginePreset(engineSymbols));
    await fs.writeFile(path.join(outDir, `${baseName}_engine_api.c64`), wrappers, 'utf-8');
  }

  console.log(`Built ${baseName} -> ${outDir}/`);
  console.log(`  PRG size: ${result.metrics.binary_size_bytes} bytes (end $${(result.metrics.prg_end_addr || 0).toString(16).toUpperCase()})`);
  console.log(`  Cycles:   ${result.metrics.total_estimated_cycles ?? 0} (${result.metrics.pal_frame_budget_pct ?? 0}% of PAL frame)`);
  if (result.external_imports.length > 0) {
    console.log(`  Imports:  ${result.external_imports.length} total, ${result.metrics.unresolved_imports_count ?? 0} unresolved`);
  }
  for (const d of result.diagnostics) {
    console.warn(`  [${d.severity.toUpperCase()}][${d.source}] ${d.message}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
