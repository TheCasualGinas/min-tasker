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
}

const ImageTile: React.FC<{
  attachment: Attachment;
  compact: boolean;
  onOpenLightbox: (src: string, name: string) => void;
  onDelete: () => void;
}> = ({ attachment, compact, onOpenLightbox, onDelete }) => {
  const [src, setSrc] = useState<string | null>(() => getCachedAttachmentSrc(attachment));
  const [failed, setFailed] = useState(false);

  const fetchSrc = (force = false) => {
    setFailed(false);
    loadAttachmentSrc(attachment, force).then((resolved) => {
      if (resolved) {
        setSrc(resolved);
      } else {
        setFailed(true);
      }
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
        // Retry once after 2.5s in case Syncthing is finishing binary transfer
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
      className={`group/img relative rounded-xl border border-white/15 bg-black overflow-hidden ${
        compact ? 'aspect-square' : 'aspect-[4/3]'
      }`}
    >
      {src ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenLightbox(src, attachment.name);
          }}
          className="w-full h-full block cursor-pointer focus:outline-none"
          title={attachment.name}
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
            fetchSrc(true);
          }}
          title="Retry loading synced image"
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

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        aria-label="Delete image"
        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/85 border border-white/25 flex items-center justify-center text-white/65 hover:text-white hover:border-white/60 sm:opacity-0 sm:group-hover/img:opacity-100 transition-opacity"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};

const AudioRow: React.FC<{
  attachment: Attachment;
  compact: boolean;
  onDelete: () => void;
}> = ({ attachment, compact, onDelete }) => {
  const [src, setSrc] = useState<string | null>(() => getCachedAttachmentSrc(attachment));
  const [failed, setFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(attachment.durationSec || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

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
    const audio = audioRef.current;
    const total = audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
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
      onClick={(e) => e.stopPropagation()}
      className="group/aud flex items-center gap-2 rounded-xl border border-white/15 hover:border-white/25 bg-black px-2.5 py-1.5 transition-colors"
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

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
        className="w-7 h-7 rounded-full border border-white/30 hover:border-white/70 active:bg-white/10 flex items-center justify-center text-white/80 hover:text-white transition-colors shrink-0"
      >
        {failed && !src ? (
          <RefreshCw className="w-3 h-3" />
        ) : isPlaying ? (
          <Pause className="w-3 h-3 fill-current" />
        ) : (
          <Play className="w-3 h-3 fill-current ml-0.5" />
        )}
      </button>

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
        <div
          onClick={handleSeek}
          className="w-full h-2 flex items-center cursor-pointer"
        >
          <div className="w-full h-[2px] rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-white/80 transition-[width] duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (audioRef.current) audioRef.current.pause();
          onDelete();
        }}
        aria-label="Delete recording"
        className="p-1 text-white/30 hover:text-white active:text-white transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const AttachmentSection: React.FC<AttachmentSectionProps> = ({
  attachments,
  compact = false,
  onAddAttachment,
  onDeleteAttachment,
}) => {
  const [isAddingLink, setIsAddingLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');

  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; name: string } | null>(null);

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

  // Close lightbox with Escape or Android hardware back
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightbox(null);
      }
    };
    const onCloseEvt = () => setLightbox(null);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mintasker:close-lightbox', onCloseEvt);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mintasker:close-lightbox', onCloseEvt);
    };
  }, [lightbox]);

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
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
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

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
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
      {/* Existing attachments */}
      {attachments.length > 0 && (
        <div className="flex flex-col gap-1.5 max-h-[38vh] overflow-y-auto pr-0.5">
          {/* Links */}
          {links.length > 0 && (
            <div className="flex flex-col gap-1">
              {links.map((att) => (
                <div
                  key={att.id}
                  className="group/link flex items-center justify-between gap-2 rounded-xl border border-white/15 hover:border-white/35 px-2.5 py-1.5 transition-colors"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (att.url) openAttachmentLink(att.url);
                    }}
                    title={att.url}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-white/45 shrink-0" strokeWidth={1.75} />
                    <span
                      className={`truncate text-white/80 hover:text-white transition-colors ${
                        compact ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      {att.name || (att.url ? formatLinkDisplay(att.url) : 'Link')}
                    </span>
                    <ExternalLink className="w-3 h-3 text-white/30 shrink-0" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAttachment(att.id);
                    }}
                    aria-label="Delete link"
                    className="p-0.5 text-white/30 hover:text-white active:text-white transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Images */}
          {images.length > 0 && (
            <div className={`grid gap-1.5 ${compact ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {images.map((att) => (
                <ImageTile
                  key={att.id}
                  attachment={att}
                  compact={compact}
                  onOpenLightbox={(src, name) => setLightbox({ src, name })}
                  onDelete={() => onDeleteAttachment(att.id)}
                />
              ))}
            </div>
          )}

          {/* Audio Recordings */}
          {audios.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {audios.map((att) => (
                <AudioRow
                  key={att.id}
                  attachment={att}
                  compact={compact}
                  onDelete={() => onDeleteAttachment(att.id)}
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
          className="flex flex-col gap-1.5 rounded-xl border border-white/25 bg-black p-2 animate-app-in"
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
              className="px-2.5 py-0.5 rounded-full bg-white text-black text-[11px] font-medium hover:bg-white/85 transition-colors shrink-0"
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
        <div className="flex items-center justify-between gap-2 rounded-full border border-white/35 bg-black px-3 py-1.5 animate-app-in">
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
              className="p-1 text-white/40 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              aria-label="Stop and save recording"
              title="Stop & save"
              className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-medium flex items-center gap-1 hover:bg-white/85 transition-colors"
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
            className={`p-1.5 rounded-lg border transition-colors ${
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
            className="p-1.5 rounded-lg border border-transparent text-white/40 hover:text-white active:text-white hover:bg-white/[0.06] transition-colors disabled:opacity-40"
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
            className="p-1.5 rounded-lg border border-transparent text-white/40 hover:text-white active:text-white hover:bg-white/[0.06] transition-colors"
          >
            <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Fullscreen Pure-Black Image Lightbox (Portal to document.body) */}
      {lightbox &&
        createPortal(
          <div
            data-attachment-lightbox="true"
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4 sm:p-8 select-none animate-app-in"
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close image preview"
              className="fixed top-4 right-4 w-9 h-9 rounded-full bg-black border border-white/25 flex items-center justify-center text-white/75 hover:text-white hover:border-white/60 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightbox.src}
              alt={lightbox.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[85vh] object-contain rounded-2xl border border-white/15"
            />
            {lightbox.name && (
              <div className="mt-3 text-xs text-white/50 truncate max-w-[85vw]">
                {lightbox.name}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
