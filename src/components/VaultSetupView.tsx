import React, { useState } from 'react';
import { FolderOpen, FolderPlus, ArrowRight } from 'lucide-react';

interface VaultSetupViewProps {
  onOpenExisting: () => Promise<void>;
  onCreateNew: (folderName: string) => Promise<void>;
  onUseLocalStorage?: () => Promise<void>;
}

export const VaultSetupView: React.FC<VaultSetupViewProps> = ({
  onOpenExisting,
  onCreateNew,
  onUseLocalStorage,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [folderName, setFolderName] = useState('Min-Tasker Data');
  const [isBusy, setIsBusy] = useState(false);

  const handleOpen = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await onOpenExisting();
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isBusy) return;
    const trimmed = folderName.trim() || 'Min-Tasker Data';
    setIsBusy(true);
    try {
      await onCreateNew(trimmed);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-black text-white select-none animate-app-in">
      {/* Draggable top titlebar area */}
      <div className="h-9 w-full shrink-0 app-drag-region" />

      <div className="flex-1 flex items-center justify-center px-6 pb-10">
        <div className="flat-panel rounded-[36px] w-full max-w-[460px] p-8 sm:p-10 flex flex-col gap-6">
          <div className="text-center space-y-2 pb-4 border-b border-white/10">
            <h1 className="text-2xl sm:text-3xl font-normal tracking-tight text-white">
              Min Tasker
            </h1>
            <p className="text-xs sm:text-sm text-white/45 font-normal">
              Select a data folder to read and sync your lists.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {/* Open Existing Folder */}
            <button
              type="button"
              disabled={isBusy}
              onClick={handleOpen}
              className="group w-full text-left p-4 rounded-2xl border border-white/15 hover:border-white/45 bg-black hover:bg-white/[0.03] transition-all duration-200 flex items-center justify-between gap-4 disabled:opacity-50"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <FolderOpen className="w-5 h-5 text-white/60 group-hover:text-white transition-colors shrink-0 mt-0.5" strokeWidth={1.6} />
                <div className="min-w-0">
                  <div className="text-sm sm:text-base text-white font-normal">
                    Open existing folder
                  </div>
                  <div className="text-xs text-white/40 mt-0.5">
                    Use an existing Min Tasker or Syncthing folder
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-white/30 group-hover:text-white/80 transition-colors shrink-0" />
            </button>

            {/* Create New Folder */}
            {!isCreating ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsCreating(true)}
                className="group w-full text-left p-4 rounded-2xl border border-white/15 hover:border-white/45 bg-black hover:bg-white/[0.03] transition-all duration-200 flex items-center justify-between gap-4 disabled:opacity-50"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <FolderPlus className="w-5 h-5 text-white/60 group-hover:text-white transition-colors shrink-0 mt-0.5" strokeWidth={1.6} />
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base text-white font-normal">
                      Create new data folder
                    </div>
                    <div className="text-xs text-white/40 mt-0.5">
                      Start fresh in a new folder on this device
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-white/30 group-hover:text-white/80 transition-colors shrink-0" />
              </button>
            ) : (
              <form
                onSubmit={handleCreateSubmit}
                className="p-4 rounded-2xl border border-white/35 bg-white/[0.02] flex flex-col gap-3"
              >
                <div className="flex items-center gap-2.5 text-sm text-white/80">
                  <FolderPlus className="w-4 h-4 text-white/70 shrink-0" strokeWidth={1.6} />
                  <span>New folder name</span>
                </div>
                <input
                  type="text"
                  autoFocus
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Min-Tasker Data"
                  className="w-full bg-black border border-white/25 focus:border-white/60 rounded-xl px-3.5 py-2 text-sm text-white placeholder-white/25 focus:outline-none transition-colors"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setIsCreating(false)}
                    className="px-3 py-1.5 rounded-xl text-xs text-white/45 hover:text-white transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="px-4 py-1.5 rounded-xl text-xs bg-white text-black font-medium hover:bg-white/85 transition-colors disabled:opacity-50"
                  >
                    Choose location
                  </button>
                </div>
              </form>
            )}

            {onUseLocalStorage && (
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  if (isBusy) return;
                  setIsBusy(true);
                  try {
                    await onUseLocalStorage();
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="w-full pt-2 text-center text-xs text-white/35 hover:text-white/75 active:text-white transition-colors disabled:opacity-50"
              >
                Start locally on this device (link folder later)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
