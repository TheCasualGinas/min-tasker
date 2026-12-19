import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Link2,
  Image as ImageIcon,
  Mic,
  Square,
  Play,
  Pause,
  X,
  ExternalLink,
  RefreshCw,
  Copy,
  Download,
  Trash2,
} from 'lucide-react';
import { Attachment } from '../types';
import {
  normalizeExternalUrl,
  formatLinkDisplay,
  openAttachmentLink,
  formatAudioDuration,
  getCachedAttachmentSrc,
  loadAttachmentSrc,
  createImageAttachmentFromFile,
  getPreferredAudioMimeType,
  createAudioAttachmentFromBlob,
} from '../utils/attachments';

interface AttachmentSectionProps {
  attachments: Attachment[];
  compact?: boolean;
  onAddAttachment: (attachment: Attachment) => void;
  onDeleteAttachment: (attachmentId: string) => void;
  onNotify?: (message: string) => void;
}

function useLongPress(onLongPress: () => void, delayMs = 420) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef(false);

  const cancel = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  };

  useEffect(() => cancel, []);

  return {
    wasTriggered: () => {
      if (triggeredRef.current) {
        triggeredRef.current = false;
        return true;
      }
      return false;
    },
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button === 2) return;
        triggeredRef.current = false;
        startRef.current = { x: e.clientX, y: e.clientY };
        cancel();
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          triggeredRef.current = true;
          if (navigator.vibrate) {
            try {
              navigator.vibrate(14);
            } catch {}
          }
          onLongPress();
        }, delayMs);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!startRef.current || !timerRef.current) return;
        if (
          Math.abs(e.clientX - startRef.current.x) > 8 ||
          Math.abs(e.clientY - startRef.current.y) > 8
        ) {
          cancel();
        }
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        onLongPress();
      },
    },
  };
}

const LinkRow: React.FC<{
  attachment: Attachment;
  compact: boolean;
  onOpenMenu: (att: Attachment) => void;
}> = ({ attachment, compact, onOpenMenu }) => {
  const lp = useLongPress(() => onOpenMenu(attachment));

  return (
    <button
      type="button"
      {...lp.handlers}
      onClick={(e) => {
        e.stopPropagation();
        if (lp.wasTriggered()) return;
        if (attachment.url) openAttachmentLink(attachment.url);
      }}
      title={`${attachment.url || attachment.name}\nHold or right-click for options`}
      className="w-full flex items-center gap-2 rounded-xl border border-white/15 hover:border-white/35 active:scale-[0.99] active:bg-white/[0.04] px-2.5 py-1.5 text-left transition-all duration-150 cursor-pointer animate-task-in"
    >
      <Link2 className="w-3.5 h-3.5 text-white/45 shrink-0" strokeWidth={1.75} />
      <span
        className={`truncate text-white/80 hover:text-white flex-1 min-w-0 transition-colors ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        {attachment.name || (attachment.url ? formatLinkDisplay(attachment.url) : 'Link')}
      </span>
      <ExternalLink className="w-3 h-3 text-white/30 shrink-0" strokeWidth={1.75} />
    </button>
  );
};

const ImageTile: React.FC<{
  attachment: Attachment;
  compact: boolean;
  onOpenLightbox: (src: string, attachment: Attachment) => void;
  onOpenMenu: (att: Attachment) => void;
}> = ({ attachment, compact, onOpenLightbox, onOpenMenu }) => {
  const [src, setSrc] = useState<string | null>(() => getCachedAttachmentSrc(attachment));
  const [failed, setFailed] = useState(false);
  const lp = useLongPress(() => onOpenMenu(attachment));

  const fetchSrc = (force = false) => {
    setFailed(false);
    loadAttachmentSrc(attachment, force).then((resolved) => {
      if (resolved) setSrc(resolved);
      else setFailed(true);
    });
  };

  useEffect(() => {
    let active = true;
    const cached = getCachedAttachmentSrc(attachment);
    if (cached) {
      setSrc(cached);
      setFailed(false);
      return;
    }
    setSrc(null);
    setFailed(false);
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    loadAttachmentSrc(attachment, false).then((resolved) => {
      if (!active) return;
      if (resolved) {
        setSrc(resolved);
      } else {
        retryTimer = setTimeout(() => {
          if (!active) return;
          loadAttachmentSrc(attachment, true).then((r2) => {
            if (!active) return;
            if (r2) setSrc(r2);
            else setFailed(true);
          });
        }, 2500);
      }
    });

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [attachment.id, attachment.fileName, attachment.dataUrl]);

  return (
    <div
      {...lp.handlers}
      className={`relative rounded-xl border border-white/15 hover:border-white/35 bg-black overflow-hidden transition-all duration-150 active:scale-[0.97] animate-task-in ${
        compact ? 'aspect-square' : 'aspect-[4/3]'
      }`}
    >
      {src ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (lp.wasTriggered()) return;
            onOpenLightbox(src, attachment);
          }}
          className="w-full h-full block cursor-pointer focus:outline-none"
          title={`${attachment.name}\nClick to enlarge · Hold or right-click for options`}
        >
          <img
            src={src}
            alt={attachment.name}
            draggable={false}
            className="w-full h-full object-cover transition-opacity duration-200 hover:opacity-85"
          />
        </button>
      ) : failed ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (lp.wasTriggered()) return;
            fetchSrc(true);
          }}
          title="Tap to retry · Hold for options"
          className="w-full h-full flex flex-col items-center justify-center gap-1 text-[10px] text-white/35 hover:text-white/70 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Syncing</span>
        </button>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-white/20">
          <ImageIcon className="w-4 h-4 animate-pulse" />
        </div>
      )}
    </div>
  );
};

const AudioRow: React.FC<{
  attachment: Attachment;
  compact: boolean;
  onOpenMenu: (att: Attachment) => void;
}> = ({ attachment, compact, onOpenMenu }) => {
  const [src, setSrc] = useState<string | null>(() => getCachedAttachmentSrc(attachment));
  const [failed, setFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(attachment.durationSec || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lp = useLongPress(() => onOpenMenu(attachment));

  useEffect(() => {
    let active = true;
    const cached = getCachedAttachmentSrc(attachment);
    if (cached) {
      setSrc(cached);
      setFailed(false);
    } else {
      setSrc(null);
      setFailed(false);
      loadAttachmentSrc(attachment, false).then((resolved) => {
        if (!active) return;
        if (resolved) setSrc(resolved);
        else setFailed(true);
      });
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(attachment.durationSec || 0);

    return () => {
      active = false;
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, [attachment.id, attachment.fileName, attachment.dataUrl, attachment.durationSec]);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lp.wasTriggered()) return;
    if (!src) {
      const resolved = await loadAttachmentSrc(attachment, true);
      if (resolved) {
        setSrc(resolved);
        setFailed(false);
      } else {
        setFailed(true);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
    } else {
      try {
        await audio.play();
      } catch {}
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (lp.wasTriggered()) return;
    const audio = audioRef.current;
    const total =
      audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (!audio || !total) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    audio.currentTime = ratio * total;
    setCurrentTime(audio.currentTime);
  };

  const effectiveDuration = duration > 0 ? duration : attachment.durationSec || 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div
      {...lp.handlers}
      onClick={togglePlay}
      title={`${attachment.name || 'Voice note'}\nTap to play · Hold or right-click for options`}
      className="flex items-center gap-2.5 rounded-xl border border-white/15 hover:border-white/30 active:scale-[0.99] bg-black px-2.5 py-1.5 transition-all duration-150 cursor-pointer animate-task-in"
    >
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
        />
      )}

      <div className="w-7 h-7 rounded-full border border-white/30 flex items-center justify-center text-white/80 transition-colors shrink-0">
        {failed && !src ? (
          <RefreshCw className="w-3 h-3" />
        ) : isPlaying ? (
          <Pause className="w-3 h-3 fill-current" />
        ) : (
          <Play className="w-3 h-3 fill-current ml-0.5" />
        )}
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className={`truncate text-white/75 font-normal ${compact ? 'text-[11px]' : 'text-xs'}`}>
            {attachment.name || 'Voice note'}
          </span>
          <span className="text-[10px] tabular-nums text-white/40 shrink-0">
            {isPlaying || currentTime > 0
              ? `${formatAudioDuration(currentTime)} / ${formatAudioDuration(effectiveDuration)}`
              : formatAudioDuration(effectiveDuration)}
          </span>
        </div>
        <div onClick={handleSeek} className="w-full h-2 flex items-center cursor-pointer">
          <div className="w-full h-[2px] rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-white/75 transition-[width] duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const AttachmentSection: React.FC<AttachmentSectionProps> = ({
  attachments,
  compact = false,
  onAddAttachment,
  onDeleteAttachment,
  onNotify,
}) => {
  const [isAddingLink, setIsAddingLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');

  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; attachment: Attachment } | null>(null);
  const [menuAttachment, setMenuAttachment] = useState<Attachment | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCancelRef = useRef<boolean>(false);
  const recordExtRef = useRef<string>('webm');
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => setErrorMsg(null), 3200);
  };

  const cleanupRecordingStream = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => {
      recordCancelRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupRecordingStream();
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    };
  }, []);

  // Close lightbox / long-press menu with Escape or Android hardware back
  useEffect(() => {
    if (!lightbox && !menuAttachment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (menuAttachment) setMenuAttachment(null);
        else setLightbox(null);
      }
    };
    const onCloseEvt = () => {
      if (menuAttachment) setMenuAttachment(null);
      else setLightbox(null);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mintasker:close-lightbox', onCloseEvt);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mintasker:close-lightbox', onCloseEvt);
    };
  }, [lightbox, menuAttachment]);

  const copyTextReliable = async (text: string) => {
    if (window.electronAPI?.copyToClipboard) {
      try {
        await window.electronAPI.copyToClipboard(text);
        return true;
      } catch {}
    }
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopyAttachment = async (att: Attachment) => {
    setMenuAttachment(null);
    if (att.type === 'link') {
      const ok = await copyTextReliable(att.url || att.name);
      onNotify?.(ok ? 'Link copied' : 'Could not copy link');
      return;
    }
    if (att.type === 'image') {
      if (window.electronAPI?.copyImageAttachment) {
        const ok = await window.electronAPI.copyImageAttachment({
          fileName: att.fileName,
          dataUrl: att.dataUrl,
        });
        if (ok) {
          onNotify?.('Image copied');
          return;
        }
      }
      try {
        const src = await loadAttachmentSrc(att, false);
        if (src && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          const resp = await fetch(src);
          const blob = await resp.blob();
          const pngBlob =
            blob.type === 'image/png'
              ? blob
              : await new Promise<Blob | null>((resolve) => {
                  const img = new Image();
                  img.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width;
                    canvas.height = img.naturalHeight || img.height;
                    canvas.getContext('2d')?.drawImage(img, 0, 0);
                    canvas.toBlob((b) => resolve(b), 'image/png');
                  };
                  img.onerror = () => resolve(null);
                  img.src = src;
                });
          if (pngBlob) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
            onNotify?.('Image copied');
            return;
          }
        }
      } catch {}
      await copyTextReliable(att.name || att.fileName || 'Image');
      onNotify?.('Copied');
      return;
    }
    await copyTextReliable(att.name || att.fileName || 'Voice note');
    onNotify?.('Copied');
  };

  const handleDownloadAttachment = async (att: Attachment) => {
    setMenuAttachment(null);
    if (att.type === 'link') return;

    const extFromFile = att.fileName?.includes('.')
      ? att.fileName.slice(att.fileName.lastIndexOf('.'))
      : att.type === 'image'
      ? '.webp'
      : '.webm';
    const baseName = (att.name || att.fileName || 'attachment').trim();
    const suggestedName = baseName.includes('.') ? baseName : `${baseName}${extFromFile}`;

    if (window.electronAPI?.downloadAttachment) {
      const res = await window.electronAPI.downloadAttachment({
        fileName: att.fileName,
        suggestedName,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
      });
      if (res?.ok) {
        onNotify?.('Saved to Downloads');
        return;
      }
    }

    // Browser fallback download
    const src = await loadAttachmentSrc(att, false);
    if (src) {
      const a = document.createElement('a');
      a.href = src;
      a.download = suggestedName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      onNotify?.('Saved to Downloads');
    } else {
      showError('File not synced yet');
    }
  };

  const handleSubmitLink = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const normalized = normalizeExternalUrl(linkUrl);
    if (!normalized) {
      showError('Enter a valid URL');
      return;
    }
    const displayLabel = linkName.trim() || formatLinkDisplay(normalized);
    onAddAttachment({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'link',
      name: displayLabel,
      url: normalized,
      createdAt: new Date().toISOString(),
    });
    setLinkUrl('');
    setLinkName('');
    setIsAddingLink(false);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsProcessingImage(true);
    try {
      const arr = Array.from(files);
      for (const file of arr) {
        if (!file.type.startsWith('image/')) continue;
        const att = await createImageAttachmentFromFile(file);
        onAddAttachment(att);
      }
    } catch {
      showError('Could not attach image');
    } finally {
      setIsProcessingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const startRecording = async () => {
    if (isRecording) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      showError('Recording not supported');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mimeType, ext } = getPreferredAudioMimeType();
      recordExtRef.current = ext;
      recordCancelRef.current = false;
      audioChunksRef.current = [];
      mediaStreamRef.current = stream;

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const wasCanceled = recordCancelRef.current;
        const elapsedSec = Math.max(1, (Date.now() - recordStartRef.current) / 1000);
        const chunks = [...audioChunksRef.current];
        const finalExt = recordExtRef.current;
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecordingStream();

        if (wasCanceled || chunks.length === 0) return;
        try {
          const blob = new Blob(chunks, { type: finalMime });
          if (blob.size < 64) return;
          const att = await createAudioAttachmentFromBlob(blob, finalExt, elapsedSec);
          onAddAttachment(att);
        } catch {
          showError('Could not save recording');
        }
      };

      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start(250);

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 300);
    } catch {
      cleanupRecordingStream();
      showError('Microphone permission denied');
    }
  };

  const stopRecording = (cancel = false) => {
    recordCancelRef.current = cancel;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        cleanupRecordingStream();
      }
    } else {
      cleanupRecordingStream();
    }
  };

  const links = attachments.filter((a) => a.type === 'link');
  const images = attachments.filter((a) => a.type === 'image');
  const audios = attachments.filter((a) => a.type === 'audio');

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="shrink-0 mt-2 pt-2 border-t border-white/10 flex flex-col gap-2 select-none"
    >
      {/* Existing attachments (no cluttered X button: single tap = open/enlarge/play; long-press/right-click = options) */}
      {attachments.length > 0 && (
        <div className="flex flex-col gap-1.5 max-h-[38vh] overflow-y-auto pr-0.5">
          {links.length > 0 && (
            <div className="flex flex-col gap-1">
              {links.map((att) => (
                <LinkRow
                  key={att.id}
                  attachment={att}
                  compact={compact}
                  onOpenMenu={setMenuAttachment}
                />
              ))}
            </div>
          )}

          {images.length > 0 && (
            <div className={`grid gap-1.5 ${compact ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {images.map((att) => (
                <ImageTile
                  key={att.id}
                  attachment={att}
                  compact={compact}
                  onOpenLightbox={(src, a) => setLightbox({ src, attachment: a })}
                  onOpenMenu={setMenuAttachment}
                />
              ))}
            </div>
          )}

          {audios.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {audios.map((att) => (
                <AudioRow
                  key={att.id}
                  attachment={att}
                  compact={compact}
                  onOpenMenu={setMenuAttachment}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inline Add Link Form */}
      {isAddingLink && (
        <form
          onSubmit={handleSubmitLink}
          className="flex flex-col gap-1.5 rounded-xl border border-white/25 bg-black p-2 animate-toolbar-in"
        >
          <input
            type="text"
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setIsAddingLink(false);
              }
            }}
            placeholder="https://..."
            className="w-full bg-transparent border-b border-white/20 focus:border-white/60 px-1 py-1 text-xs text-white placeholder-white/30 focus:outline-none"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              value={linkName}
              onChange={(e) => setLinkName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setIsAddingLink(false);
                }
              }}
              placeholder="Title (optional)"
              className="flex-1 min-w-0 bg-transparent px-1 py-0.5 text-[11px] text-white/80 placeholder-white/25 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setIsAddingLink(false);
                setLinkUrl('');
                setLinkName('');
              }}
              className="px-1.5 py-0.5 text-[11px] text-white/40 hover:text-white transition-colors shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-2.5 py-0.5 rounded-full bg-white text-black text-[11px] font-medium hover:bg-white/85 active:scale-95 transition-all shrink-0"
            >
              Add
            </button>
          </div>
        </form>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="text-[11px] text-white/55 px-1 animate-app-in">{errorMsg}</div>
      )}

      {/* Hidden Image File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImagePick}
        className="hidden"
      />

      {/* Minimal Monochrome Attachment Action Bar */}
      {isRecording ? (
        <div className="flex items-center justify-between gap-2 rounded-full border border-white/35 bg-black px-3 py-1.5 animate-toolbar-in">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
            <span className="text-xs tabular-nums text-white/90">
              {formatAudioDuration(recordSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              aria-label="Cancel recording"
              title="Cancel"
              className="p-1 text-white/40 hover:text-white active:scale-90 transition-all"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              aria-label="Stop and save recording"
              title="Stop & save"
              className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-medium flex items-center gap-1 hover:bg-white/85 active:scale-95 transition-all"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span>Save</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsAddingLink((prev) => !prev)}
            title="Attach link"
            aria-label="Attach link"
            className={`p-1.5 rounded-lg border transition-all active:scale-90 ${
              isAddingLink
                ? 'border-white/45 text-white bg-white/[0.06]'
                : 'border-transparent text-white/40 hover:text-white active:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            disabled={isProcessingImage}
            onClick={() => fileInputRef.current?.click()}
            title="Attach image"
            aria-label="Attach image"
            className="p-1.5 rounded-lg border border-transparent text-white/40 hover:text-white active:text-white hover:bg-white/[0.06] active:scale-90 transition-all disabled:opacity-40"
          >
            <ImageIcon
              className={`w-3.5 h-3.5 ${isProcessingImage ? 'animate-pulse' : ''}`}
              strokeWidth={1.75}
            />
          </button>
          <button
            type="button"
            onClick={startRecording}
            title="Record voice note"
            aria-label="Record voice note"
            className="p-1.5 rounded-lg border border-transparent text-white/40 hover:text-white active:text-white hover:bg-white/[0.06] active:scale-90 transition-all"
          >
            <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Long-Press / Right-Click Attachment Options Modal (Copy / Download / Delete) */}
      {menuAttachment &&
        createPortal(
          <div
            data-attachment-lightbox="true"
            onClick={() => setMenuAttachment(null)}
            className="fixed inset-0 z-[110] bg-black/75 flex items-center justify-center p-5 select-none animate-app-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[270px] rounded-3xl bg-black border border-white/25 p-2 flex flex-col gap-0.5 animate-modal-pop"
            >
              <div className="px-3 py-2 border-b border-white/10 mb-1">
                <div className="text-xs text-white/75 truncate font-normal">
                  {menuAttachment.name || (menuAttachment.type === 'link' ? menuAttachment.url : 'Attachment')}
                </div>
                {menuAttachment.type === 'link' && menuAttachment.url && (
                  <div className="text-[10.5px] text-white/35 truncate mt-0.5">
                    {menuAttachment.url}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleCopyAttachment(menuAttachment)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-white/80 hover:text-white hover:bg-white/[0.06] active:bg-white/10 active:scale-[0.98] transition-all text-left"
              >
                <Copy className="w-4 h-4 text-white/50 shrink-0" strokeWidth={1.75} />
                <span>Copy</span>
              </button>

              {(menuAttachment.type === 'image' || menuAttachment.type === 'audio') && (
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(menuAttachment)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-white/80 hover:text-white hover:bg-white/[0.06] active:bg-white/10 active:scale-[0.98] transition-all text-left"
                >
                  <Download className="w-4 h-4 text-white/50 shrink-0" strokeWidth={1.75} />
                  <span>Download</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const id = menuAttachment.id;
                  setMenuAttachment(null);
                  if (lightbox?.attachment.id === id) setLightbox(null);
                  onDeleteAttachment(id);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-sm text-white/55 hover:text-white hover:bg-white/[0.06] active:bg-white/10 active:scale-[0.98] transition-all text-left"
              >
                <Trash2 className="w-4 h-4 text-white/45 shrink-0" strokeWidth={1.75} />
                <span>Delete</span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Fullscreen Pure-Black Image Lightbox (Portal to document.body) */}
      {lightbox &&
        createPortal(
          <div
            data-attachment-lightbox="true"
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4 sm:p-8 select-none animate-app-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed top-4 right-4 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => handleCopyAttachment(lightbox.attachment)}
                aria-label="Copy image"
                title="Copy"
                className="w-9 h-9 rounded-full bg-black border border-white/25 flex items-center justify-center text-white/70 hover:text-white hover:border-white/60 active:scale-90 transition-all"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDownloadAttachment(lightbox.attachment)}
                aria-label="Download image"
                title="Download"
                className="w-9 h-9 rounded-full bg-black border border-white/25 flex items-center justify-center text-white/70 hover:text-white hover:border-white/60 active:scale-90 transition-all"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close image preview"
                className="w-9 h-9 rounded-full bg-black border border-white/25 flex items-center justify-center text-white/70 hover:text-white hover:border-white/60 active:scale-90 transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightbox.src}
              alt={lightbox.attachment.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] object-contain rounded-2xl border border-white/15 animate-modal-pop"
            />
            {lightbox.attachment.name && (
              <div className="mt-3 text-xs text-white/45 truncate max-w-[85vw]">
                {lightbox.attachment.name}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
