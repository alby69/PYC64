import React from 'react';
import { X, FileCode, Trash2 } from 'lucide-react';

export interface WorkspaceFile {
  name: string;
  size: number;
  content: string;
}

interface FileBrowserModalProps {
  files: WorkspaceFile[];
  currentFile: string;
  onSelect: (file: WorkspaceFile) => void;
  onDelete: (name: string) => void;
  onClose: () => void;
}

export const FileBrowserModal: React.FC<FileBrowserModalProps> = ({
  files,
  currentFile,
  onSelect,
  onDelete,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl bg-[#161b22] border border-[#30363d] rounded shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363d]">
          <span className="text-sm font-bold text-[#58a6ff]">File Browser (.c64 / .asm)</span>
          <button
            onClick={onClose}
            className="text-[#8b949e] hover:text-[#e6edf3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-auto divide-y divide-[#21262d]">
          {files.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#8b949e]">No files in workspace.</div>
          ) : (
            files.map((f) => (
              <div
                key={f.name}
                className={`flex items-center justify-between px-4 py-2.5 text-xs hover:bg-[#21262d] ${
                  f.name === currentFile ? 'bg-[#1f6feb]/20' : ''
                }`}
              >
                <button
                  onClick={() => onSelect(f)}
                  className="flex items-center gap-2 text-left flex-1 cursor-pointer"
                >
                  <FileCode className="w-4 h-4 text-[#58a6ff]" />
                  <span className="font-medium text-[#e6edf3]">{f.name}</span>
                  <span className="text-[#8b949e]">({f.size} B)</span>
                </button>
                <button
                  onClick={() => onDelete(f.name)}
                  className="p-1 text-[#8b949e] hover:text-[#f85149] cursor-pointer"
                  title="Delete file"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 bg-[#0d1117] border-t border-[#30363d] flex justify-end">
          <button
            onClick={onClose}
            className="px-3 py-1 text-xs bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
