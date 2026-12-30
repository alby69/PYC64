import React, { useEffect, useRef, useState } from 'react';
import { C64Simulator } from '../sim/sim6502';
import { Play, StepForward, RotateCcw, ArrowLeft } from 'lucide-react';

interface SimulatorViewProps {
  prg: Uint8Array | null;
  labels: Record<string, number>;
  onBack: () => void;
}

const C64_PALETTE = [
  '#000000', '#FFFFFF', '#880000', '#AAFFEE',
  '#CC44CC', '#00CC55', '#0000AA', '#EEEE77',
  '#DD8855', '#664400', '#FF7777', '#333333',
  '#777777', '#AAFF66', '#0088FF', '#BBBBBB',
];

export const SimulatorView: React.FC<SimulatorViewProps> = ({ prg, labels, onBack }) => {
  const simRef = useRef<C64Simulator | null>(null);
  const [tick, setTick] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Ready');

  useEffect(() => {
    simRef.current = new C64Simulator(prg, labels);
    setTick((t) => t + 1);
    setStatusMsg(prg ? `Loaded ${prg.length} bytes at $0801` : 'No PRG loaded');
  }, [prg, labels]);

  const handleStep = () => {
    const sim = simRef.current;
    if (!sim) return;
    const ok = sim.step();
    setTick((t) => t + 1);
    if (!ok) {
      setStatusMsg('Simulation stopped or halted');
    } else {
      setStatusMsg(`Stepped to $${sim.sim.pc.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  };

  const handleRun = () => {
    const sim = simRef.current;
    if (!sim) return;
    const steps = sim.run(1000);
    setTick((t) => t + 1);
    setStatusMsg(`Executed ${steps} steps${sim.halted ? ' (halted)' : ''}`);
  };

  const handleReset = () => {
    simRef.current = new C64Simulator(prg, labels);
    setTick((t) => t + 1);
    setStatusMsg('Simulator reset');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
      else if (e.key === 'F5') {
        e.preventDefault();
        handleRun();
      } else if (e.key === 'F6') {
        e.preventDefault();
        handleStep();
      } else if (e.key === 'F7') {
        e.preventDefault();
        handleReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const state = simRef.current?.getState() ?? {
    pc: 0,
    sp: 0xff,
    a: 0,
    x: 0,
    y: 0,
    flags: 0,
    borderColor: 14,
    screenColor: 6,
    totalCycles: 0,
    halted: false,
    outputBuffer: '',
    history: [],
  };
  void tick;

  const hex2 = (n: number) => `$${(n & 0xff).toString(16).toUpperCase().padStart(2, '0')}`;
  const hex4 = (n: number) => `$${(n & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
  const flagsBin = (state.flags & 0xff).toString(2).padStart(8, '0');

  return (
    <div className="flex flex-col h-full bg-[#0d1117] text-[#e6edf3]">
      <div className="flex items-center justify-between px-4 py-2 bg-[#161b22] border-b border-[#30363d]">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Editor (Esc)
          </button>
          <span className="text-sm font-bold text-[#58a6ff]">6502 CPU Simulator</span>
        </div>
        <div className="text-xs text-[#8b949e]">
          Cycles: <span className="text-[#e6edf3] font-semibold">{state.totalCycles}</span> · {statusMsg}
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0">
        {/* Left pane: Registers + History */}
        <div className="md:col-span-5 flex flex-col border-r border-[#30363d] min-h-0">
          <div className="px-3 py-1.5 text-xs font-bold bg-[#161b22] border-b border-[#30363d] text-[#58a6ff]">
            REGISTERS
          </div>
          <div className="p-3 border-b border-[#30363d] text-sm space-y-2 bg-[#0d1117]">
            <div className="flex gap-6">
              <div>
                PC: <span className="font-bold text-[#ffaa00]">{hex4(state.pc)}</span>
              </div>
              <div>
                SP: <span className="font-bold text-[#ffaa00]">{hex2(state.sp)}</span>
              </div>
            </div>
            <div className="flex gap-6">
              <div>
                A: <span className="font-bold text-[#ffaa00]">{hex2(state.a)}</span>
              </div>
              <div>
                X: <span className="font-bold text-[#ffaa00]">{hex2(state.x)}</span>
              </div>
              <div>
                Y: <span className="font-bold text-[#ffaa00]">{hex2(state.y)}</span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <div>
                Flags (NV-BDIZC): <span className="font-bold text-[#ffaa00]">{flagsBin}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span>VIC Border/BG:</span>
                <span
                  className="inline-block w-3.5 h-3.5 border border-[#30363d]"
                  style={{ backgroundColor: C64_PALETTE[state.borderColor] || '#000' }}
                  title={`Border color ${state.borderColor}`}
                />
                <span
                  className="inline-block w-3.5 h-3.5 border border-[#30363d]"
                  style={{ backgroundColor: C64_PALETTE[state.screenColor] || '#000' }}
                  title={`Screen color ${state.screenColor}`}
                />
              </div>
            </div>
          </div>

          <div className="px-3 py-1.5 text-xs font-bold bg-[#161b22] border-b border-[#30363d] text-[#58a6ff]">
            HISTORY (DISASSEMBLY)
          </div>
          <div className="flex-1 overflow-auto p-3 text-xs leading-5 whitespace-pre bg-[#0d1117] text-[#c9d1d9]">
            {state.history.length === 0 ? (
              <span className="text-[#8b949e]">No instructions executed yet. Click Run or Step.</span>
            ) : (
              state.history.map((entry, idx) => <div key={idx}>{entry.line}</div>)
            )}
          </div>
        </div>

        {/* Right pane: Output + Controls */}
        <div className="md:col-span-7 flex flex-col min-h-0">
          <div className="px-3 py-1.5 text-xs font-bold bg-[#161b22] border-b border-[#30363d] text-[#58a6ff]">
            OUTPUT (KERNAL CHROUT $FFD2)
          </div>
          <div
            className="flex-1 overflow-auto p-4 text-sm whitespace-pre-wrap font-mono border-b border-[#30363d]"
            style={{
              backgroundColor: '#1a1b4b',
              color: '#a5a5ff',
              borderColor: C64_PALETTE[state.borderColor] || '#30363d',
            }}
          >
            {state.outputBuffer || 'READY.\n'}
          </div>
          <div className="flex items-center justify-center gap-3 px-4 py-2.5 bg-[#161b22]">
            <button
              onClick={handleRun}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#238636] hover:bg-[#2ea043] text-white rounded cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Run (F5)
            </button>
            <button
              onClick={handleStep}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#1f6feb] hover:bg-[#388bfd] text-white rounded cursor-pointer"
            >
              <StepForward className="w-3.5 h-3.5" /> Step (F6)
            </button>
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#da3633] hover:bg-[#f85149] text-white rounded cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset (F7)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
