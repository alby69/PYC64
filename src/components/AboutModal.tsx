import React from 'react';
import { X } from 'lucide-react';

interface AboutModalProps {
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl bg-[#161b22] border border-[#30363d] rounded shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363d]">
          <span className="text-sm font-bold text-[#58a6ff]">About PYC64</span>
          <button onClick={onClose} className="text-[#8b949e] hover:text-[#e6edf3] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 text-xs space-y-4 max-h-[75vh] overflow-auto leading-relaxed">
          <div>
            <h2 className="text-base font-bold text-[#e6edf3]">
              PYC64 — Python-to-C64 Cross-Compiler &amp; 6502 Assembler
            </h2>
            <p className="text-[#8b949e] mt-1">
              v0.2.0 — Toolkit for Commodore 64 development (Python-like syntax → 6502 PRG &amp; BASIC V2).
            </p>
          </div>

          <div>
            <h3 className="font-bold text-[#58a6ff] mb-1.5">Key Bindings</h3>
            <div className="grid grid-cols-2 gap-1 bg-[#0d1117] p-2.5 rounded border border-[#30363d]">
              <div><code className="text-[#ffaa00]">Ctrl+S</code> — Save &amp; compile</div>
              <div><code className="text-[#ffaa00]">Ctrl+O</code> — File browser</div>
              <div><code className="text-[#ffaa00]">Ctrl+R</code> — Run in 6502 Simulator</div>
              <div><code className="text-[#ffaa00]">Ctrl+D</code> — Project Dashboard</div>
              <div><code className="text-[#ffaa00]">F1</code> — Help / About</div>
              <div><code className="text-[#ffaa00]">F5 / F6 / F7</code> — Sim Run / Step / Reset</div>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-[#58a6ff] mb-1.5">Pipeline</h3>
            <pre className="bg-[#0d1117] p-2.5 rounded border border-[#30363d] text-[#c9d1d9]">
{`Source (.c64) → Lexer → Parser → Optimizer → CodeGen → PRG (.prg)
                                                    └→ BASIC (.bas)`}
            </pre>
          </div>

          <div className="text-[#8b949e] border-t border-[#30363d] pt-3">
            <div>Author: Alberto Abate · Original concept by Leonardo Boselli</div>
            <div>License: GNU GPL v3</div>
          </div>
        </div>
      </div>
    </div>
  );
};
