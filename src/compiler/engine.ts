import { compileToPrg, analyzeAst } from './compiler';
import { CompileOptions, ExternalImportRecord, ListingEntry, SourceMapEntry } from './types';
import { createC64GameEnginePreset } from './c64EngineBridge';
import { C64Simulator, SimHistoryEntry } from '../sim/sim6502';

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  source: string;
  line?: number;
  column?: number;
  message: string;
  suggestion?: string;
  fix_type?: string;
  confidence?: number;
}

export interface EngineResult {
  success: boolean;
  prg: Uint8Array | null;
  basic_code: string;
  acme_asm: string;
  listing: ListingEntry[];
  source_map: SourceMapEntry[];
  labels: Record<string, number>;
  symbols: string;
  external_imports: ExternalImportRecord[];
  metrics: Record<string, any>;
  diagnostics: Diagnostic[];
  simulation_output: string;
  simulation_history: SimHistoryEntry[];
}

export interface HexLine {
  offset: number;
  hex: string;
  ascii: string;
}

export function hexDump(data: Uint8Array, addr = 0x0801, width = 16): HexLine[] {
  const lines: HexLine[] = [];
  for (let i = 0; i < data.length; i += width) {
    const chunk = data.slice(i, i + width);
    const hex = Array.from(chunk)
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    const ascii = Array.from(chunk)
      .map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push({ offset: addr + i, hex, ascii });
  }
  return lines;
}

export function runPipeline(source: string, rawOptions: CompileOptions = {}): EngineResult {
  const options: CompileOptions = { ...rawOptions };
  if (options.engine_mode && !options.engine_manifest) {
    options.engine_manifest = createC64GameEnginePreset(options.engine_symbols || {});
  }

  const res: EngineResult = {
    success: false,
    prg: null,
    basic_code: '',
    acme_asm: '',
    listing: [],
    source_map: [],
    labels: {},
    symbols: '',
    external_imports: [],
    metrics: {},
    diagnostics: [],
    simulation_output: '',
    simulation_history: [],
  };

  const start = performance.now();
  const { prg: prgData, result } = compileToPrg(source, options);
  const end = performance.now();
  res.metrics.compile_time_ms = Math.round(end - start);

  for (const e of result.lexErrors) {
    res.diagnostics.push({
      severity: 'error',
      source: e.phase || 'lexer',
      line: e.line,
      column: e.col,
      message: e.msg,
    });
  }

  for (const e of result.parseErrors) {
    res.diagnostics.push({
      severity: 'error',
      source: e.phase || 'parser',
      line: e.line,
      column: e.col,
      message: e.msg,
    });
  }

  if (!prgData) {
    if (result.builder && result.builder.fixupErrs.length) {
      for (const e of result.builder.fixupErrs) {
        res.diagnostics.push({
          severity: 'error',
          source: 'fixup',
          message: String(e),
        });
      }
    } else if (res.diagnostics.length === 0) {
      res.diagnostics.push({
        severity: 'error',
        source: 'engine',
        message: 'Compilation failed: no PRG produced',
      });
    }
  } else {
    res.success = true;
    res.prg = prgData;
    res.basic_code = result.basicCode || '';
    res.metrics.binary_size_bytes = prgData.length;

    const builder = result.builder;
    if (builder) {
      res.listing = builder.e.listing;
      res.acme_asm = builder.toAcmeAsm();
      res.source_map = builder.e.buildSourceMap();
      res.external_imports = builder.externalImports || [];
      res.metrics.prg_end_addr = builder.prgEndAddr;
      res.metrics.external_imports_count = res.external_imports.length;
      res.metrics.unresolved_imports_count = res.external_imports.filter(
        (imp) => imp.status === 'unresolved'
      ).length;
      const totalCycles = res.source_map.reduce((acc, m) => acc + m.estimated_cycles, 0);
      res.metrics.total_estimated_cycles = totalCycles;
      res.metrics.pal_frame_budget_pct = Number(((totalCycles / 19656) * 100).toFixed(2));

      const engineRamStart =
        options.engine_ram_start ??
        options.engine_manifest?.memory?.engine_ram_start ??
        (options.engine_manifest ? 0xc000 : undefined);

      if (typeof engineRamStart === 'number' && builder.prgEndAddr >= engineRamStart) {
        const endHex = `$${(builder.prgEndAddr & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
        const engHex = `$${(engineRamStart & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
        res.diagnostics.push({
          severity: 'warning',
          source: 'memory-map',
          message: `Compiled binary reaches ${endHex}, overlapping reserved C64GameEngine RAM at ${engHex}.`,
        });
      }

      for (const imp of res.external_imports) {
        if (imp.status === 'unresolved') {
          const siteHex = `$${imp.callSiteAddr.toString(16).toUpperCase().padStart(4, '0')}`;
          res.diagnostics.push({
            severity: 'warning',
            source: 'linker',
            message: `External routine '${imp.symbol}' at ${siteHex} is unresolved and requires static linking with C64GameEngine.`,
          });
        }
      }

      const absLabels: Record<string, number> = {};
      for (const [k, offset] of Object.entries(builder.e.labels)) {
        absLabels[k] = (builder.e.base + offset) & 0xffff;
      }
      res.labels = absLabels;
      if (options.generate_symbols) {
        res.symbols = builder.e.generateSymbols();
      }
    }

    if (result.ast) {
      const stats = analyzeAst(result.ast);
      Object.assign(res.metrics, stats);
    }

    if (options.simulate) {
      const sim = new C64Simulator(res.prg, res.labels);
      const maxSteps = options.sim_max_steps ?? 1000;
      sim.run(maxSteps);
      res.simulation_output = sim.outputBuffer;
      res.simulation_history = sim.history;
      res.metrics.estimated_cycles = sim.totalCycles;
      res.metrics.estimated_frame_time = sim.totalCycles / 985248;
    }
  }

  if (!res.success) {
    for (const diag of res.diagnostics) {
      if (diag.severity === 'error') {
        const msg = (diag.message || '').toLowerCase();
        if (msg.includes('undefined')) {
          const match = diag.message.match(/['"]?([a-zA-Z0-9_]+)['"]?\s*$/);
          const varName = match ? match[1] : 'variable';
          diag.suggestion = `AI Suggestion: The variable '${varName}' is used but not defined. Check spelling or add '${varName}: byte = 0'.`;
          diag.fix_type = 'add_variable';
          diag.confidence = 0.95;
        } else if (msg.includes('type mismatch')) {
          diag.suggestion =
            'AI Suggestion: Type mismatch detected. Ensure you are not assigning a 16-bit value to an 8-bit variable without a cast.';
          diag.fix_type = 'change_type';
          diag.confidence = 0.9;
        } else if (
          msg.includes('syntax') ||
          msg.includes('carattere') ||
          msg.includes('unexpected') ||
          msg.includes('expected')
        ) {
          diag.suggestion =
            'AI Suggestion: Syntax error. Remember that PYC64 requires explicit type annotations for variables and function returns.';
          diag.fix_type = 'syntax_fix';
          diag.confidence = 0.85;
        }
      }
    }
  }

  return res;
}

export function processSdkRequest(requestPayload: string | Record<string, any>) {
  let req: Record<string, any>;
  try {
    req = typeof requestPayload === 'string' ? JSON.parse(requestPayload) : requestPayload;
  } catch (e: any) {
    return {
      status: 'error',
      diagnostics: [{ severity: 'error', message: `Invalid JSON: ${e?.message || String(e)}` }],
    };
  }

  const source = req.source_code || '';
  const options = { ...(req.options || {}) };
  const context = req.context || {};

  if (options.simulate === undefined && context.validate) {
    options.simulate = true;
  }

  const engineRes = runPipeline(source, options);

  const response: Record<string, any> = {
    version: '1.0',
    status: engineRes.success ? 'success' : 'error',
    artifacts: {},
    metrics: engineRes.metrics,
    diagnostics: engineRes.diagnostics,
  };

  if (engineRes.prg) {
    let binary = '';
    for (let i = 0; i < engineRes.prg.length; i++) {
      binary += String.fromCharCode(engineRes.prg[i]);
    }
    const prgBase64 =
      typeof Buffer !== 'undefined'
        ? Buffer.from(engineRes.prg).toString('base64')
        : btoa(binary);
    response.artifacts.prg_base64 = prgBase64;
    response.artifacts.basic_code = engineRes.basic_code;
    response.artifacts.acme_asm = engineRes.acme_asm;
    response.artifacts.source_map = engineRes.source_map;
    if (engineRes.symbols) response.artifacts.symbols = engineRes.symbols;
    if (engineRes.simulation_output) response.artifacts.simulation_output = engineRes.simulation_output;
    if (engineRes.external_imports.length > 0) {
      response.artifacts.external_imports = engineRes.external_imports;
    }
  }

  return response;
}
