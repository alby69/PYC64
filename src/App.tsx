import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Save,
  FolderOpen,
  Cpu,
  BarChart3,
  Download,
  HelpCircle,
  FilePlus2,
  CheckCircle2,
  AlertCircle,
  X,
  Package,
} from 'lucide-react';
import { SimulatorView } from './components/SimulatorView';
import { DashboardView } from './components/DashboardView';
import { FileBrowserModal, WorkspaceFile } from './components/FileBrowserModal';
import { AboutModal } from './components/AboutModal';
import { AssetPipelineModal } from './components/AssetPipelineModal';
import type { Diagnostic, HexLine } from './compiler/engine';
import type { ListingEntry, SourceMapEntry } from './compiler/types';

type ActiveScreen = 'editor' | 'simulator' | 'dashboard';
type OutputTab = 'basic' | 'listing' | 'acme' | 'sourcemap' | 'hex' | 'symbols';

interface CompileApiResponse {
  success: boolean;
  prg_base64: string | null;
  prg_size: number;
  basic_code: string;
  acme_asm: string;
  listing: ListingEntry[];
  source_map: SourceMapEntry[];
  labels: Record<string, number>;
  symbols: string;
  hex_lines: HexLine[];
  metrics: Record<string, any>;
  diagnostics: Diagnostic[];
}

const DEFAULT_SOURCE = `# PYC64 Demo Program
score: byte = 0

def main():
    border_color(0)
    screen_color(6)
    clear_screen()
    print("READY FOR C64!")
    for i: byte in range(1, 6):
        score = score + i
        print(score)
`;

function decodeBase64ToUint8Array(b64: string | null): Uint8Array | null {
  if (!b64) return null;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function formatListingLine(entry: ListingEntry): string {
  if (entry.isLabel) {
    return `\n${entry.labelName || entry.mnem}:`;
  }
  const addrHex = entry.addr.toString(16).toUpperCase().padStart(4, '0');
  const bytesHex = (entry.bytes || [])
    .slice(0, 4)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ')
    .padEnd(11, ' ');
  const mnem = (entry.mnem || '').padEnd(4, ' ');
  const op = entry.op || '';
  const comment = entry.comment ? `  ; ${entry.comment}` : '';
  return `$${addrHex}  ${bytesHex}  ${mnem} ${op}${comment}`;
}

export function App() {
  const [screen, setScreen] = useState<ActiveScreen>('editor');
  const [outputTab, setOutputTab] = useState<OutputTab>('basic');

  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [currentFile, setCurrentFile] = useState<string>('untitled.c64');
  const [source, setSource] = useState<string>(DEFAULT_SOURCE);
  const [dirty, setDirty] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const [compiling, setCompiling] = useState<boolean>(false);
  const [engineMode, setEngineMode] = useState<boolean>(false);
  const [compileResult, setCompileResult] = useState<CompileApiResponse | null>(null);
  const [prgBytes, setPrgBytes] = useState<Uint8Array | null>(null);

  const [showFileBrowser, setShowFileBrowser] = useState<boolean>(false);
  const [showAssets, setShowAssets] = useState<boolean>(false);
  const [showAbout, setShowAbout] = useState<boolean>(false);
  const [showSaveAs, setShowSaveAs] = useState<boolean>(false);
  const [saveAsName, setSaveAsName] = useState<string>('program.c64');
  const [toast, setToast] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const compileSource = useCallback(
    async (codeToCompile: string, overrideEngineMode?: boolean) => {
      const useEngine = overrideEngineMode ?? engineMode;
      setCompiling(true);
      try {
        const resp = await fetch('/api/ide/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source_code: codeToCompile,
            options: { engine_mode: useEngine },
          }),
        });
        const data: CompileApiResponse = await resp.json();
        setCompileResult(data);
        setPrgBytes(decodeBase64ToUint8Array(data.prg_base64));
        return data;
      } catch (err: any) {
        showToast(`Compile request failed: ${err?.message || 'network error'}`);
        return null;
      } finally {
        setCompiling(false);
      }
    },
    [engineMode, showToast]
  );

  const fetchFiles = useCallback(async () => {
    try {
      const resp = await fetch('/api/files');
      const data = await resp.json();
      const loaded: WorkspaceFile[] = Array.isArray(data.files) ? data.files : [];
      setFiles(loaded);
      return loaded;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await fetchFiles();
      if (!mounted) return;
      const initial =
        loaded.find((f) => f.name === 'test_python.c64') ||
        loaded.find((f) => f.name.endsWith('.c64')) ||
        loaded[0];
      if (initial) {
        setCurrentFile(initial.name);
        setSource(initial.content);
        setDirty(false);
        await compileSource(initial.content);
      } else {
        await compileSource(DEFAULT_SOURCE);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [fetchFiles, compileSource]);

  const saveFileToWorkspace = useCallback(
    async (filename: string, content: string) => {
      const resp = await fetch('/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: filename, content }),
      });
      if (resp.ok) {
        setCurrentFile(filename);
        setDirty(false);
        await fetchFiles();
        showToast(`Saved ${filename}`);
      }
    },
    [fetchFiles, showToast]
  );

  const handleSaveAndCompile = useCallback(async () => {
    if (currentFile === 'untitled.c64') {
      setSaveAsName('program.c64');
      setShowSaveAs(true);
      await compileSource(source);
      return;
    }
    await saveFileToWorkspace(currentFile, source);
    await compileSource(source);
  }, [currentFile, source, saveFileToWorkspace, compileSource]);

  const handleOpenSimulator = useCallback(async () => {
    const res = await compileSource(source);
    if (res && res.success) {
      setScreen('simulator');
    } else {
      showToast('Fix compilation errors before running simulator');
    }
  }, [compileSource, source, showToast]);

  const handleNewFile = () => {
    setCurrentFile('untitled.c64');
    setSource(DEFAULT_SOURCE);
    setDirty(true);
    setCursorPos({ line: 1, col: 1 });
    compileSource(DEFAULT_SOURCE);
  };

  const handleSelectFile = (file: WorkspaceFile) => {
    const isEngineDemo =
      file.content.includes('engine_api_') ||
      /\b(mux_|tilemap_|coll_|pool_|mus_)/.test(file.content);
    setCurrentFile(file.name);
    setSource(file.content);
    setDirty(false);
    setEngineMode(isEngineDemo);
    setCursorPos({ line: 1, col: 1 });
    setShowFileBrowser(false);
    compileSource(file.content, isEngineDemo);
  };

  const handleDeleteFile = async (name: string) => {
    const resp = await fetch(`/api/files?name=${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      await fetchFiles();
      showToast(`Deleted ${name}`);
      if (currentFile === name) {
        setCurrentFile('untitled.c64');
        setDirty(true);
      }
    }
  };

  const handleDownloadPrg = () => {
    if (!prgBytes) {
      showToast('Compile successfully first to download .PRG');
      return;
    }
    const copy = new Uint8Array(prgBytes.length);
    copy.set(prgBytes);
    const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const base = currentFile.replace(/\.(c64|asm)$/i, '') || 'program';
    a.href = url;
    a.download = `${base.split('/').pop()}.prg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBas = () => {
    if (!compileResult?.basic_code) {
      showToast('No BASIC output available');
      return;
    }
    const blob = new Blob([compileResult.basic_code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const base = currentFile.replace(/\.(c64|asm)$/i, '') || 'program';
    a.href = url;
    a.download = `${base.split('/').pop()}.bas`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAsm = () => {
    if (!compileResult?.acme_asm) {
      showToast('No ACME assembly output available');
      return;
    }
    const blob = new Blob([compileResult.acme_asm], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const base = currentFile.replace(/\.(c64|asm)$/i, '') || 'program';
    a.href = url;
    a.download = `${base.split('/').pop()}.asm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Global keyboard shortcuts matching pyc64_ui/app.py & editor.py
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setShowAbout((v) => !v);
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 's') {
          e.preventDefault();
          handleSaveAndCompile();
        } else if (k === 'o') {
          e.preventDefault();
          fetchFiles();
          setShowFileBrowser(true);
        } else if (k === 'r') {
          e.preventDefault();
          handleOpenSimulator();
        } else if (k === 'd') {
          e.preventDefault();
          setScreen((prev) => (prev === 'dashboard' ? 'editor' : 'dashboard'));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveAndCompile, fetchFiles, handleOpenSimulator]);

  const updateCursorPosition = () => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart ?? 0;
    const before = el.value.slice(0, pos);
    const lines = before.split('\n');
    setCursorPos({
      line: lines.length,
      col: lines[lines.length - 1].length + 1,
    });
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = source.slice(0, start) + '    ' + source.slice(end);
      setSource(next);
      setDirty(true);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 4;
          updateCursorPosition();
        }
      });
    }
  };

  const lineCount = useMemo(() => Math.max(1, source.split('\n').length), [source]);

  const listingText = useMemo(() => {
    if (!compileResult?.listing?.length) return '; No 6502 listing generated';
    return compileResult.listing.map(formatListingLine).join('\n');
  }, [compileResult]);

  const hexText = useMemo(() => {
    if (!compileResult?.hex_lines?.length) return '; No PRG hex bytes generated';
    return compileResult.hex_lines
      .map(
        (h) =>
          `$${h.offset.toString(16).toUpperCase().padStart(4, '0')}  ${h.hex.padEnd(47, ' ')}  |${h.ascii}|`
      )
      .join('\n');
  }, [compileResult]);

  const diagnostics = compileResult?.diagnostics ?? [];
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const compileOk = compileResult?.success ?? false;

  if (screen === 'simulator') {
    return (
      <SimulatorView
        prg={prgBytes}
        labels={compileResult?.labels ?? {}}
        onBack={() => setScreen('editor')}
      />
    );
  }

  if (screen === 'dashboard') {
    return (
      <DashboardView
        metrics={compileResult?.metrics ?? {}}
        diagnostics={diagnostics}
        sourceMap={compileResult?.source_map ?? []}
        onBack={() => setScreen('editor')}
      />
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#e6edf3] select-none">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#161b22] border-b border-[#30363d]">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-xs font-bold bg-[#1f6feb] text-white rounded">
              PYC64
            </span>
            <span className="text-xs font-semibold text-[#c9d1d9] hidden sm:inline">
              C64 Cross-Compiler &amp; 6502 IDE
            </span>
          </div>

          <div className="h-4 w-px bg-[#30363d] hidden sm:block" />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handleNewFile}
              className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
              title="New untitled buffer"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-[#8b949e]" /> New
            </button>
            <button
              onClick={() => {
                fetchFiles();
                setShowFileBrowser(true);
              }}
              className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
              title="Browse workspace files (Ctrl+O)"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#58a6ff]" /> Browse
            </button>
            <button
              onClick={() => compileSource(source)}
              disabled={compiling}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#238636] hover:bg-[#2ea043] disabled:opacity-60 text-white rounded cursor-pointer"
              title="Compile source"
            >
              <Play className="w-3.5 h-3.5" /> {compiling ? 'Compiling...' : 'Compile'}
            </button>
            <button
              onClick={handleSaveAndCompile}
              className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
              title="Save and compile (Ctrl+S)"
            >
              <Save className="w-3.5 h-3.5 text-[#3fb950]" /> Save
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              const next = !engineMode;
              setEngineMode(next);
              compileSource(source, next);
            }}
            className={`flex items-center gap-1 px-2.5 py-1 text-xs border rounded cursor-pointer ${
              engineMode
                ? 'bg-[#8957e5]/30 border-[#a371f7] text-[#d2a8ff] font-semibold'
                : 'bg-[#21262d] hover:bg-[#30363d] border-[#30363d] text-[#8b949e]'
            }`}
            title="Toggle C64GameEngine ABI & reserved ZP ($02-$1F)"
          >
            Engine ABI: {engineMode ? 'ON' : 'OFF'}
          </button>
          <button
            onClick={() => setShowAssets(true)}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
            title="Integrated Asset Pipeline (PNG -> Sprite, Tiled -> RLE, SID Music)"
          >
            <Package className="w-3.5 h-3.5 text-[#79c0ff]" /> Assets
          </button>
          <button
            onClick={handleOpenSimulator}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
            title="Run in 6502 Simulator (Ctrl+R)"
          >
            <Cpu className="w-3.5 h-3.5 text-[#ffaa00]" /> Simulator
          </button>
          <button
            onClick={() => setScreen('dashboard')}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
            title="Project Dashboard (Ctrl+D)"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#d2a8ff]" /> Dashboard
          </button>
          <button
            onClick={handleDownloadPrg}
            disabled={!prgBytes}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#1f6feb] hover:bg-[#388bfd] disabled:opacity-40 text-white rounded cursor-pointer"
            title="Download compiled Commodore 64 .PRG binary"
          >
            <Download className="w-3.5 h-3.5" /> .PRG
          </button>
          <button
            onClick={handleDownloadAsm}
            disabled={!compileResult?.acme_asm}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 border border-[#30363d] rounded cursor-pointer"
            title="Download ACME-compatible .ASM listing"
          >
            <Download className="w-3.5 h-3.5" /> .ASM
          </button>
          <button
            onClick={handleDownloadBas}
            disabled={!compileResult?.basic_code}
            className="flex items-center gap-1 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] disabled:opacity-40 border border-[#30363d] rounded cursor-pointer"
            title="Download generated BASIC V2 listing"
          >
            <Download className="w-3.5 h-3.5" /> .BAS
          </button>
          <button
            onClick={() => setShowAbout(true)}
            className="flex items-center gap-1 px-2 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
            title="About & Shortcuts (F1)"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#8b949e]" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left Pane: Source Editor */}
        <section className="lg:col-span-6 flex flex-col border-r border-[#30363d] min-h-0">
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#161b22] border-b border-[#30363d] text-xs">
            <span className="font-bold text-[#58a6ff]">
              Source: <span className="text-[#e6edf3]">{currentFile}</span>
              {dirty ? <span className="text-[#ffaa00] ml-1">*</span> : null}
            </span>
            <span className="text-[#8b949e]">
              {compileResult?.prg_size ? `${compileResult.prg_size} bytes PRG` : ''}
            </span>
          </div>

          <div className="flex-1 flex min-h-0 bg-[#0d1117] relative overflow-hidden">
            {/* Line Numbers Gutter */}
            <div
              ref={gutterRef}
              className="w-12 py-3 pr-2 text-right text-xs leading-6 text-[#6e7681] bg-[#0d1117] border-r border-[#21262d] overflow-hidden shrink-0"
            >
              {Array.from({ length: lineCount }, (_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>

            {/* Code Textarea */}
            <textarea
              ref={textareaRef}
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setDirty(true);
              }}
              onScroll={(e) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              onClick={updateCursorPosition}
              onKeyUp={updateCursorPosition}
              onSelect={updateCursorPosition}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              className="flex-1 w-full h-full p-3 text-xs leading-6 bg-[#0d1117] text-[#e6edf3] resize-none focus:outline-none font-mono select-text overflow-auto whitespace-pre"
              placeholder="# Write PYC64 (.c64) code here..."
            />
          </div>
        </section>

        {/* Right Pane: Output Tabs + Error Panel */}
        <section className="lg:col-span-6 flex flex-col min-h-0">
          {/* Output Tab Bar */}
          <div className="flex items-center justify-between px-2 bg-[#161b22] border-b border-[#30363d]">
            <div className="flex items-center">
              {(
                [
                  { id: 'basic', label: 'BASIC V2' },
                  { id: 'listing', label: '6502 Listing' },
                  { id: 'acme', label: 'ACME .ASM' },
                  { id: 'sourcemap', label: 'Source Map' },
                  { id: 'hex', label: 'PRG Hex' },
                  { id: 'symbols', label: 'Symbols' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setOutputTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium border-b-2 cursor-pointer ${
                    outputTab === tab.id
                      ? 'border-[#58a6ff] text-[#e6edf3] bg-[#0d1117]'
                      : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-[#8b949e] pr-2">
              {compileResult?.metrics?.compile_time_ms !== undefined
                ? `${compileResult.metrics.compile_time_ms} ms`
                : ''}
            </span>
          </div>

          {/* Output Content */}
          <div className="flex-1 overflow-auto p-3 bg-[#0d1117] text-xs leading-5 font-mono select-text min-h-0">
            {outputTab === 'basic' && (
              <pre className="whitespace-pre-wrap text-[#79c0ff]">
                {compileResult?.basic_code || '; Compile to view generated C64 BASIC V2'}
              </pre>
            )}
            {outputTab === 'listing' && (
              <pre className="whitespace-pre text-[#c9d1d9]">{listingText}</pre>
            )}
            {outputTab === 'acme' && (
              <pre className="whitespace-pre text-[#7ee787]">
                {compileResult?.acme_asm || '; Compile to view ACME 6502 assembly'}
              </pre>
            )}
            {outputTab === 'sourcemap' && (
              <pre className="whitespace-pre text-[#ffa657]">
                {compileResult?.source_map?.length
                  ? compileResult.source_map
                      .map(
                        (m) =>
                          `L${String(m.source_line).padEnd(4, ' ')}  $${m.start_addr
                            .toString(16)
                            .toUpperCase()
                            .padStart(4, '0')}-$${m.end_addr
                            .toString(16)
                            .toUpperCase()
                            .padStart(4, '0')}  ${String(m.bytes).padStart(3, ' ')} B  ${String(
                            m.instructions
                          ).padStart(2, ' ')} insns  ~${m.estimated_cycles} cyc`
                      )
                      .join('\n')
                  : '; No source map entries'}
              </pre>
            )}
            {outputTab === 'hex' && (
              <pre className="whitespace-pre text-[#a5d6ff]">{hexText}</pre>
            )}
            {outputTab === 'symbols' && (
              <pre className="whitespace-pre text-[#d2a8ff]">
                {compileResult?.symbols || '; No symbols generated'}
              </pre>
            )}
          </div>

          {/* Error Panel */}
          <div className="h-40 border-t border-[#30363d] bg-[#161b22] flex flex-col shrink-0">
            <div className="px-3 py-1 border-b border-[#30363d] text-[11px] font-bold uppercase tracking-wider text-[#8b949e] flex items-center justify-between">
              <span>Diagnostics ({errors.length} error{errors.length === 1 ? '' : 's'})</span>
              {compileOk ? (
                <span className="text-[#3fb950] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="text-[#f85149] flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> Build failed
                </span>
              )}
            </div>
            <div className="flex-1 overflow-auto p-2.5 text-xs space-y-1.5 select-text">
              {diagnostics.length === 0 ? (
                <div className="text-[#3fb950]">✓ No errors</div>
              ) : (
                diagnostics.map((d, idx) => (
                  <div key={idx} className="bg-[#0d1117] border border-[#30363d] rounded p-2">
                    <div
                      className={`font-semibold ${
                        d.severity === 'error'
                          ? 'text-[#f85149]'
                          : d.severity === 'warning'
                          ? 'text-[#d29922]'
                          : 'text-[#58a6ff]'
                      }`}
                    >
                      [{d.source}]
                      {d.line ? ` Line ${d.line}:${d.column ?? 1}` : ''}: {d.message}
                    </div>
                    {d.suggestion && (
                      <div className="text-[#d2a8ff] mt-1">{d.suggestion}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Bottom Status Bar */}
      <footer className="flex items-center justify-between px-3 py-1 bg-[#161b22] border-t border-[#30363d] text-[11px] text-[#8b949e]">
        <div className="flex items-center gap-3">
          <span>
            {dirty ? '* ' : ''}
            {currentFile}
          </span>
          <span>·</span>
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className={compileOk ? 'text-[#3fb950]' : 'text-[#f85149]'}>
            {compileOk ? '✓ OK' : '✗ Error'}
          </span>
          <span className="hidden sm:inline">Ctrl+S Save · Ctrl+O Files · Ctrl+R Sim · F1 Help</span>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-9 right-4 z-40 px-3 py-1.5 text-xs bg-[#1f6feb] text-white rounded shadow-lg">
          {toast}
        </div>
      )}

      {/* Save As Modal */}
      {showSaveAs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm bg-[#161b22] border border-[#30363d] rounded shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363d]">
              <span className="text-sm font-bold text-[#58a6ff]">Save File As</span>
              <button
                onClick={() => setShowSaveAs(false)}
                className="text-[#8b949e] hover:text-[#e6edf3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = saveAsName.trim() || 'program.c64';
                setShowSaveAs(false);
                await saveFileToWorkspace(clean, source);
              }}
              className="p-4 space-y-3"
            >
              <label className="block text-xs text-[#8b949e]">
                Filename (.c64)
                <input
                  type="text"
                  value={saveAsName}
                  onChange={(e) => setSaveAsName(e.target.value)}
                  autoFocus
                  className="mt-1.5 w-full px-2.5 py-1.5 text-xs bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3] focus:outline-none focus:border-[#58a6ff]"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveAs(false)}
                  className="px-3 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1 text-xs font-semibold bg-[#238636] hover:bg-[#2ea043] text-white rounded cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showFileBrowser && (
        <FileBrowserModal
          files={files}
          currentFile={currentFile}
          onSelect={handleSelectFile}
          onDelete={handleDeleteFile}
          onClose={() => setShowFileBrowser(false)}
        />
      )}

      {showAssets && (
        <AssetPipelineModal
          onInsertCode={(snippet, label) => {
            const next = `${snippet}\n\n${source}`;
            setSource(next);
            setDirty(true);
            showToast(`Inserted ${label} asset array`);
          }}
          onClose={() => setShowAssets(false)}
        />
      )}

      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
    </div>
  );
}

export default App;
