import React, { useMemo, useState } from 'react';
import { X, Image as ImageIcon, Grid3X3, Music, Upload, Plus } from 'lucide-react';
import {
  convertGridToC64Sprite,
  convertMelodyToSidData,
  convertPngToC64Sprite,
  convertTiledMapToRle,
  SpriteConversionResult,
} from '../compiler/assetPipeline';

interface AssetPipelineModalProps {
  onInsertCode: (snippet: string, label: string) => void;
  onClose: () => void;
}

type AssetTab = 'sprite' | 'tilemap' | 'sid';

const DEFAULT_SPRITE_GRID = [
  '...........##...........',
  '..........####..........',
  '..........####..........',
  '.........######.........',
  '........########........',
  '........##.##.##........',
  '.......##########.......',
  '......############......',
  '.....###.######.###.....',
  '....###..######..###....',
  '...###...######...###...',
  '..###....######....###..',
  '..##......####......##..',
  '..........####..........',
  '.........######.........',
  '........##....##........',
  '.......##......##.......',
  '........................',
  '........................',
  '........................',
  '........................',
].join('\n');

const DEFAULT_TILED_JSON = JSON.stringify(
  {
    width: 10,
    height: 5,
    layers: [
      {
        type: 'tilelayer',
        width: 10,
        height: 5,
        data: [
          161, 161, 161, 161, 161, 161, 161, 161, 161, 161,
          161, 0, 0, 0, 0, 0, 0, 0, 0, 161,
          161, 0, 0, 43, 43, 43, 0, 0, 0, 161,
          161, 0, 0, 0, 0, 0, 0, 0, 0, 161,
          161, 161, 161, 161, 161, 161, 161, 161, 161, 161,
        ],
      },
    ],
  },
  null,
  2
);

const DEFAULT_SID_MELODY = 'C4:2 E4:2 G4:2 C5:4 G4:2 E4:2 C4:4 R:2 D4:2 F4:2 A4:2 D5:4';

export const AssetPipelineModal: React.FC<AssetPipelineModalProps> = ({ onInsertCode, onClose }) => {
  const [tab, setTab] = useState<AssetTab>('sprite');

  // Sprite state
  const [spriteName, setSpriteName] = useState('ship_sprite');
  const [spriteMode, setSpriteMode] = useState<'hires' | 'multicolor'>('hires');
  const [spriteGrid, setSpriteGrid] = useState(DEFAULT_SPRITE_GRID);
  const [pngSpriteResult, setPngSpriteResult] = useState<SpriteConversionResult | null>(null);
  const [spriteError, setSpriteError] = useState<string | null>(null);

  // Tilemap state
  const [mapName, setMapName] = useState('level1_rle');
  const [mapInput, setMapInput] = useState(DEFAULT_TILED_JSON);

  // SID state
  const [trackName, setTrackName] = useState('theme_track');
  const [sidNotes, setSidNotes] = useState(DEFAULT_SID_MELODY);
  const [sidSpeed, setSidSpeed] = useState(6);
  const [sidLoop, setSidLoop] = useState(true);

  const spriteResult = useMemo(() => {
    if (pngSpriteResult) return pngSpriteResult;
    try {
      return convertGridToC64Sprite(spriteGrid, { name: spriteName, mode: spriteMode });
    } catch {
      return null;
    }
  }, [pngSpriteResult, spriteGrid, spriteName, spriteMode]);

  const tilemapOutput = useMemo(() => {
    try {
      return { res: convertTiledMapToRle(mapInput, { name: mapName }), err: null as string | null };
    } catch (e: any) {
      return { res: null, err: e?.message || String(e) };
    }
  }, [mapInput, mapName]);

  const sidOutput = useMemo(() => {
    try {
      return {
        res: convertMelodyToSidData(sidNotes, { name: trackName, speedFrames: sidSpeed, loop: sidLoop }),
        err: null as string | null,
      };
    } catch (e: any) {
      return { res: null, err: e?.message || String(e) };
    }
  }, [sidNotes, trackName, sidSpeed, sidLoop]);

  const handlePngUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSpriteError(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '_') || 'png_sprite';
      setSpriteName(baseName);
      const converted = await convertPngToC64Sprite(bytes, { name: baseName, mode: spriteMode });
      setPngSpriteResult(converted);
      setSpriteGrid(converted.asciiPreview.join('\n'));
    } catch (err: any) {
      setSpriteError(err?.message || 'Failed to decode PNG');
    }
  };

  const handleTiledUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]/g, '_') || 'map_rle';
    setMapName(`${baseName}_rle`);
    setMapInput(text);
  };

  const activeCode =
    tab === 'sprite'
      ? spriteResult?.c64Code || ''
      : tab === 'tilemap'
      ? tilemapOutput.res?.c64Code || ''
      : sidOutput.res?.c64Code || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-3xl bg-[#161b22] border border-[#30363d] rounded shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363d]">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-[#58a6ff]">Integrated C64 Asset Pipeline</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setTab('sprite')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                  tab === 'sprite' ? 'bg-[#1f6feb] text-white font-semibold' : 'bg-[#21262d] text-[#8b949e]'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> PNG → Sprite
              </button>
              <button
                onClick={() => setTab('tilemap')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                  tab === 'tilemap' ? 'bg-[#1f6feb] text-white font-semibold' : 'bg-[#21262d] text-[#8b949e]'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" /> Tiled → RLE Map
              </button>
              <button
                onClick={() => setTab('sid')}
                className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded cursor-pointer ${
                  tab === 'sid' ? 'bg-[#1f6feb] text-white font-semibold' : 'bg-[#21262d] text-[#8b949e]'
                }`}
              >
                <Music className="w-3.5 h-3.5" /> SID Music Data
              </button>
            </div>
          </div>
          <button onClick={onClose} className="text-[#8b949e] hover:text-[#e6edf3] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-3 text-xs">
          {tab === 'sprite' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <label className="flex-1 text-[#8b949e]">
                    Identifier
                    <input
                      value={spriteName}
                      onChange={(e) => {
                        setSpriteName(e.target.value);
                        setPngSpriteResult(null);
                      }}
                      className="mt-1 w-full px-2 py-1 bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                    />
                  </label>
                  <label className="text-[#8b949e]">
                    Mode
                    <select
                      value={spriteMode}
                      onChange={(e) => {
                        setSpriteMode(e.target.value as 'hires' | 'multicolor');
                        setPngSpriteResult(null);
                      }}
                      className="mt-1 block px-2 py-1 bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                    >
                      <option value="hires">Hi-Res (24x21)</option>
                      <option value="multicolor">Multicolor (12x21)</option>
                    </select>
                  </label>
                </div>

                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer text-[#e6edf3]">
                  <Upload className="w-3.5 h-3.5 text-[#58a6ff]" /> Upload .PNG (auto-scaled 24x21)
                  <input type="file" accept="image/png" onChange={handlePngUpload} className="hidden" />
                </label>
                {spriteError && <div className="text-[#f85149]">{spriteError}</div>}

                <label className="block text-[#8b949e]">
                  24x21 Pixel Grid (`.` off, `#` on, `1/2/3` multicolor)
                  <textarea
                    value={spriteGrid}
                    onChange={(e) => {
                      setPngSpriteResult(null);
                      setSpriteGrid(e.target.value);
                    }}
                    rows={12}
                    spellCheck={false}
                    className="mt-1 w-full p-2 font-mono text-[11px] leading-4 bg-[#0d1117] border border-[#30363d] rounded text-[#7ee787]"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="text-[#8b949e] flex justify-between">
                  <span>Generated PYC64 Array (64 bytes aligned)</span>
                  <span className="text-[#79c0ff]">
                    {spriteResult ? `${spriteResult.bytes.length} B · ${spriteResult.mode}` : ''}
                  </span>
                </div>
                <pre className="p-2.5 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#a5d6ff] overflow-auto max-h-48 select-text">
                  {spriteResult?.c64Code}
                </pre>
                <div className="text-[#8b949e]">ACME Assembly Preview</div>
                <pre className="p-2.5 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#7ee787] overflow-auto max-h-36 select-text">
                  {spriteResult?.acmeAsm}
                </pre>
              </div>
            </div>
          )}

          {tab === 'tilemap' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div className="flex items-end gap-2">
                  <label className="flex-1 text-[#8b949e]">
                    Identifier
                    <input
                      value={mapName}
                      onChange={(e) => setMapName(e.target.value)}
                      className="mt-1 w-full px-2 py-1 bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer text-[#e6edf3]">
                    <Upload className="w-3.5 h-3.5 text-[#58a6ff]" /> Load Tiled .JSON
                    <input type="file" accept=".json,.txt,.csv" onChange={handleTiledUpload} className="hidden" />
                  </label>
                </div>
                <label className="block text-[#8b949e]">
                  Tiled JSON or 2D Tile Matrix
                  <textarea
                    value={mapInput}
                    onChange={(e) => setMapInput(e.target.value)}
                    rows={14}
                    spellCheck={false}
                    className="mt-1 w-full p-2 font-mono text-[11px] bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                  />
                </label>
                {tilemapOutput.err && <div className="text-[#f85149]">{tilemapOutput.err}</div>}
              </div>

              <div className="space-y-2">
                <div className="text-[#8b949e] flex justify-between">
                  <span>RLE Output (`[count, val], $00`)</span>
                  {tilemapOutput.res && (
                    <span className="text-[#3fb950]">
                      {tilemapOutput.res.rawBytes}B → {tilemapOutput.res.rleByteCount}B ({tilemapOutput.res.compressionRatioPct}% saved)
                    </span>
                  )}
                </div>
                <pre className="p-2.5 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#a5d6ff] overflow-auto max-h-56 select-text">
                  {tilemapOutput.res?.c64Code || '; Fix input to preview RLE output'}
                </pre>
                <div className="text-[#8b949e]">Engine Usage Hint</div>
                <pre className="p-2 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#ffa657] select-text">
                  {`tilemap_unpack_rle(&${mapName}, $0400)`}
                </pre>
              </div>
            </div>
          )}

          {tab === 'sid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <label className="col-span-2 text-[#8b949e]">
                    Track Identifier
                    <input
                      value={trackName}
                      onChange={(e) => setTrackName(e.target.value)}
                      className="mt-1 w-full px-2 py-1 bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                    />
                  </label>
                  <label className="text-[#8b949e]">
                    Speed (frames/step)
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={sidSpeed}
                      onChange={(e) => setSidSpeed(Number(e.target.value) || 6)}
                      className="mt-1 w-full px-2 py-1 bg-[#0d1117] border border-[#30363d] rounded text-[#e6edf3]"
                    />
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 text-[#c9d1d9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sidLoop}
                    onChange={(e) => setSidLoop(e.target.checked)}
                  />
                  Loop track (`$FF` terminator vs `$00` stop)
                </label>

                <label className="block text-[#8b949e]">
                  Melody (`NOTE:STEPS`, e.g. `C4:2 E4:2 F#4:4 R:2`)
                  <textarea
                    value={sidNotes}
                    onChange={(e) => setSidNotes(e.target.value)}
                    rows={8}
                    spellCheck={false}
                    className="mt-1 w-full p-2 font-mono text-[11px] bg-[#0d1117] border border-[#30363d] rounded text-[#d2a8ff]"
                  />
                </label>
                {sidOutput.err && <div className="text-[#f85149]">{sidOutput.err}</div>}
              </div>

              <div className="space-y-2">
                <div className="text-[#8b949e] flex justify-between">
                  <span>PAL SID Voice-2 Triplets (`[hi, lo, steps]`)</span>
                  {sidOutput.res && (
                    <span className="text-[#d2a8ff]">
                      {sidOutput.res.noteCount} notes · {sidOutput.res.byteCount} B
                    </span>
                  )}
                </div>
                <pre className="p-2.5 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#a5d6ff] overflow-auto max-h-56 select-text">
                  {sidOutput.res?.c64Code || '; Invalid note token'}
                </pre>
                <div className="text-[#8b949e]">Engine Usage Hint</div>
                <pre className="p-2 bg-[#0d1117] border border-[#30363d] rounded font-mono text-[11px] text-[#ffa657] select-text">
                  {`mus_init(${sidSpeed}, &${trackName})\nmus_start()\n# inside main loop:\nmus_tick()`}
                </pre>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#0d1117] border-t border-[#30363d] flex items-center justify-between">
          <span className="text-[11px] text-[#8b949e]">
            Generates initialized `.c64` arrays ready for `tilemap_unpack_rle`, `mus_init`, or VIC sprite RAM.
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              disabled={!activeCode}
              onClick={() => {
                if (activeCode) {
                  onInsertCode(activeCode, tab);
                  onClose();
                }
              }}
              className="flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-[#238636] hover:bg-[#2ea043] disabled:opacity-40 text-white rounded cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Insert into Editor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
