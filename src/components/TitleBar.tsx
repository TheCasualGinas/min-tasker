import React, { useState, useEffect } from 'react';
import { Download, Upload, Folder, ExternalLink } from 'lucide-react';
import { Task } from '../types';

interface TitleBarProps {
  tasks: Task[];
  currentDataDir?: string;
  isFocusMode?: boolean;
  onExport: () => void;
  onImport: () => void;
  onChooseFolder?: (selectedDir?: string) => void;
  onOpenFolder?: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({ 
  tasks, 
  currentDataDir,
  isFocusMode = false,
  onExport, 
  onImport,
  onChooseFolder,
  onOpenFolder
}) => {
  const [dataFolder, setDataFolder] = useState<string>(currentDataDir || '');

  useEffect(() => {
    if (currentDataDir !== undefined) {
      setDataFolder(currentDataDir);
      return;
    }
    if (window.electronAPI?.getDataDir) {
      window.electronAPI.getDataDir().then((dir) => setDataFolder(dir));
    }
  }, [currentDataDir]);

  const handleSelectFolder = async () => {
    if (window.electronAPI?.chooseDataDir) {
      const selected = await window.electronAPI.chooseDataDir();
      if (selected) {
        setDataFolder(selected);
        if (onChooseFolder) onChooseFolder(selected);
      }
    }
  };

  const handleOpenFolder = () => {
    if (window.electronAPI?.openDataDir) {
      window.electronAPI.openDataDir();
    } else if (onOpenFolder) {
      onOpenFolder();
    }
  };

  return (
    <header className="h-9 w-full bg-black flex items-center justify-end px-3 select-none app-drag-region shrink-0 relative z-40">
      {/* Top right stealth bar - hidden in Focus Mode while keeping drag strip always active */}
      <div
        className={`app-no-drag transition-opacity duration-300 flex items-center gap-2 py-1 px-2.5 rounded-full border border-white/10 bg-black ${
          isFocusMode ? 'opacity-0 pointer-events-none' : 'opacity-0 hover:opacity-100'
        }`}
      >
        {/* Choose Data Sync Folder Button */}
        {window.electronAPI?.isElectron && (
          <div className="flex items-center gap-1 border-r border-white/10 pr-2">
            <button
              onClick={handleSelectFolder}
              title={`Data Sync Folder: ${dataFolder || 'Default'}\nClick to choose another sync folder (OneDrive, Dropbox, etc.)`}
              className="flex items-center gap-1 p-1 rounded text-white/40 hover:text-white transition text-[10px]"
            >
              <Folder className="w-3 h-3" />
              <span className="font-sans text-[10px] max-w-[90px] truncate">{dataFolder ? dataFolder.split(/[\\/]/).pop() : 'Sync'}</span>
            </button>
            <button
              onClick={handleOpenFolder}
              title="Open sync folder in File Explorer"
              className="p-1 rounded text-white/30 hover:text-white transition"
            >
              <ExternalLink className="w-2.5 h-2.5" />
            </button>
          </div>
        )}

        <button
          onClick={onExport}
          title="Export JSON Backup"
          className="p-1 rounded text-white/40 hover:text-white transition"
        >
          <Download className="w-3 h-3" />
        </button>
        <button
          onClick={onImport}
          title="Import JSON Backup"
          className="p-1 rounded text-white/40 hover:text-white transition"
        >
          <Upload className="w-3 h-3" />
        </button>
      </div>
    </header>
  );
};
