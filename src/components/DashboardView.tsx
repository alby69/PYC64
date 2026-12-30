import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Diagnostic } from '../compiler/engine';
import type { SourceMapEntry } from '../compiler/types';

interface DashboardViewProps {
  metrics: Record<string, any>;
  diagnostics: Diagnostic[];
  sourceMap?: SourceMapEntry[];
  onBack: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  metrics,
  diagnostics,
  sourceMap = [],
  onBack,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const suggestions = diagnostics.filter((d) => d.suggestion || d.source === 'ai-assistant');

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#e6edf3] overflow-auto">
      <div className="flex items-center justify-between px-4 py-2 bg-[#161b22] border-b border-[#30363d]">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Editor (Esc)
          </button>
          <span className="text-sm font-bold text-[#58a6ff]">Project Dashboard</span>
        </div>
      </div>

      <div className="p-6 max-w-5xl w-full mx-auto space-y-5">
        <h1 className="text-xl font-bold">Project Dashboard</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-[#30363d] bg-[#161b22] rounded p-4">
            <h2 className="text-sm font-bold text-[#58a6ff] mb-3">Compilation Metrics</h2>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Binary Size:</span>
                <span>{metrics.binary_size_bytes ?? 0} bytes</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Compile Time:</span>
                <span>{metrics.compile_time_ms ?? 0} ms</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Global Vars:</span>
                <span>{metrics.globalVars ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Functions:</span>
                <span>{metrics.funcCount ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Call Count:</span>
                <span>{metrics.callCount ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Max AST Depth:</span>
                <span>{metrics.maxDepth ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Uses Floats:</span>
                <span>{metrics.usesFloat ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">PRG End Address:</span>
                <span>
                  {typeof metrics.prg_end_addr === 'number'
                    ? `$${metrics.prg_end_addr.toString(16).toUpperCase().padStart(4, '0')}`
                    : '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">Estimated Cycles (PAL 19,656/frame):</span>
                <span>
                  {metrics.total_estimated_cycles ?? 0} cyc ({metrics.pal_frame_budget_pct ?? 0}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#8b949e]">External Imports:</span>
                <span>
                  {metrics.external_imports_count ?? 0} ({metrics.unresolved_imports_count ?? 0}{' '}
                  unresolved)
                </span>
              </div>
            </div>
          </div>

          <div className="border border-[#30363d] bg-[#161b22] rounded p-4">
            <h2 className="text-sm font-bold text-[#58a6ff] mb-3">Assistant Suggestions</h2>
            <div className="text-xs bg-[#0d1117] border border-[#30363d] rounded p-3 min-h-[120px] space-y-2">
              {suggestions.length === 0 ? (
                <p className="text-[#8b949e]">No suggestions at this time. Code looks good!</p>
              ) : (
                suggestions.map((s, idx) => (
                  <div key={idx} className="text-[#d2a8ff]">
                    • {s.suggestion || s.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="border border-[#30363d] bg-[#161b22] rounded p-4">
          <h2 className="text-sm font-bold text-[#58a6ff] mb-3">Diagnostics</h2>
          {diagnostics.length === 0 ? (
            <p className="text-xs text-[#3fb950]">✓ No diagnostics reported.</p>
          ) : (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#30363d] text-[#8b949e]">
                  <th className="py-1.5 pr-4">Severity</th>
                  <th className="py-1.5 pr-4">Source</th>
                  <th className="py-1.5 pr-4">Location</th>
                  <th className="py-1.5">Message</th>
                </tr>
              </thead>
              <tbody>
                {diagnostics.map((d, idx) => (
                  <tr key={idx} className="border-b border-[#21262d]">
                    <td
                      className={`py-1.5 pr-4 font-bold ${
                        d.severity === 'error' ? 'text-[#f85149]' : 'text-[#d29922]'
                      }`}
                    >
                      {d.severity.toUpperCase()}
                    </td>
                    <td className="py-1.5 pr-4">{d.source}</td>
                    <td className="py-1.5 pr-4 text-[#8b949e]">
                      {d.line ? `${d.line}:${d.column ?? 1}` : '-'}
                    </td>
                    <td className="py-1.5">{d.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {sourceMap.length > 0 && (
          <div className="border border-[#30363d] bg-[#161b22] rounded p-4">
            <h2 className="text-sm font-bold text-[#58a6ff] mb-3">Source Map (.c64 → 6502)</h2>
            <div className="max-h-60 overflow-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#30363d] text-[#8b949e]">
                    <th className="py-1.5 pr-4">Line</th>
                    <th className="py-1.5 pr-4">Range</th>
                    <th className="py-1.5 pr-4">Bytes</th>
                    <th className="py-1.5 pr-4">Instructions</th>
                    <th className="py-1.5">Est. Cycles</th>
                  </tr>
                </thead>
                <tbody>
                  {sourceMap.map((m) => (
                    <tr key={m.source_line} className="border-b border-[#21262d]">
                      <td className="py-1 pr-4 font-semibold text-[#79c0ff]">L{m.source_line}</td>
                      <td className="py-1 pr-4 text-[#c9d1d9]">
                        ${m.start_addr.toString(16).toUpperCase().padStart(4, '0')}–$
                        {m.end_addr.toString(16).toUpperCase().padStart(4, '0')}
                      </td>
                      <td className="py-1 pr-4">{m.bytes} B</td>
                      <td className="py-1 pr-4">{m.instructions}</td>
                      <td className="py-1 text-[#ffaa00]">{m.estimated_cycles} cyc</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
