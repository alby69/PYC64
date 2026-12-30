import fs from 'node:fs/promises';
import path from 'node:path';
import {
  convertGridToC64Sprite,
  convertMelodyToSidData,
  convertPngToC64Sprite,
  convertTiledMapToRle,
} from '../src/compiler/assetPipeline.js';

function usage() {
  console.log(
    `Usage: npm run build-assets -- <mode> <input> [options]

Modes:
  sprite <file.png|grid.txt>   Convert PNG or ASCII pixel grid to 64-byte C64 sprite
  tilemap <map.json|grid.txt>  Convert Tiled JSON or matrix to RLE byte stream
  sid <melody.txt|track.json>  Convert note string/JSON ("C4:2 E4:2 G4:4") to SID track

Options:
  --name <ident>       Variable/label name (default derived from input)
  --mode <hires|multi> Sprite mode (default: hires)
  --speed <frames>     SID music frames per step (default: 6)
  --no-loop            Stop SID track instead of looping ($00 vs $FF)
  --out <dir>          Write <name>.c64 and <name>.inc files (default: output/assets)`
  );
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2 || args.includes('--help') || args.includes('-h')) {
    usage();
    process.exit(args.length < 2 ? 1 : 0);
  }

  const subcmd = args[0];
  const inputArg = args[1];
  let name = '';
  let spriteMode: 'hires' | 'multicolor' = 'hires';
  let speedFrames = 6;
  let loop = true;
  let outDir = path.resolve('output/assets');

  for (let i = 2; i < args.length; i++) {
    const a = args[i];
    if (a === '--name' && args[i + 1]) name = args[++i];
    else if (a === '--mode' && args[i + 1]) {
      spriteMode = args[++i].startsWith('multi') ? 'multicolor' : 'hires';
    } else if (a === '--speed' && args[i + 1]) {
      speedFrames = Number.parseInt(args[++i], 10) || 6;
    } else if (a === '--no-loop') loop = false;
    else if (a === '--out' && args[i + 1]) outDir = path.resolve(args[++i]);
  }

  let assetName = name;
  let c64Code = '';
  let acmeAsm = '';
  let summary = '';

  if (subcmd === 'sprite') {
    const ext = path.extname(inputArg).toLowerCase();
    assetName = assetName || path.basename(inputArg, ext);
    if (ext === '.png') {
      const buf = Uint8Array.from(await fs.readFile(inputArg));
      const res = await convertPngToC64Sprite(buf, { name: assetName, mode: spriteMode });
      c64Code = res.c64Code;
      acmeAsm = res.acmeAsm;
      summary = `Sprite ${res.name} (${res.mode}, ${res.sourceWidth}x${res.sourceHeight} -> ${res.bytes.length} bytes)`;
    } else {
      const txt = await fs.readFile(inputArg, 'utf-8');
      const res = convertGridToC64Sprite(txt, { name: assetName, mode: spriteMode });
      c64Code = res.c64Code;
      acmeAsm = res.acmeAsm;
      summary = `Sprite ${res.name} (${res.mode} grid -> ${res.bytes.length} bytes)`;
    }
  } else if (subcmd === 'tilemap') {
    assetName = assetName || `${path.basename(inputArg, path.extname(inputArg))}_rle`;
    const txt = await fs.readFile(inputArg, 'utf-8');
    const res = convertTiledMapToRle(txt, { name: assetName });
    c64Code = res.c64Code;
    acmeAsm = res.acmeAsm;
    summary = `Tilemap ${res.name} (${res.width}x${res.height}: ${res.rawBytes}B -> ${res.rleByteCount}B RLE, ${res.compressionRatioPct}% saved)`;
  } else if (subcmd === 'sid') {
    let raw = inputArg;
    try {
      const stat = await fs.stat(inputArg);
      if (stat.isFile()) {
        raw = await fs.readFile(inputArg, 'utf-8');
        assetName = assetName || `${path.basename(inputArg, path.extname(inputArg))}_track`;
      }
    } catch {
      // treat inputArg as inline note sequence e.g. "C4:2 E4:2 G4:4"
    }
    assetName = assetName || 'sid_track';
    const res = convertMelodyToSidData(raw, { name: assetName, speedFrames, loop });
    c64Code = res.c64Code;
    acmeAsm = res.acmeAsm;
    summary = `SID Track ${res.name} (${res.noteCount} notes, ${res.totalSteps} steps, ${res.byteCount} bytes)`;
  } else {
    console.error(`Unknown mode: ${subcmd}`);
    usage();
    process.exit(1);
  }

  await fs.mkdir(outDir, { recursive: true });
  const c64Out = path.join(outDir, `${assetName}.c64`);
  const asmOut = path.join(outDir, `${assetName}.inc`);
  await fs.writeFile(c64Out, c64Code + '\n', 'utf-8');
  await fs.writeFile(asmOut, acmeAsm + '\n', 'utf-8');

  console.log(`Converted ${summary}`);
  console.log(`  PYC64: ${c64Out}`);
  console.log(`  ACME:  ${asmOut}`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
