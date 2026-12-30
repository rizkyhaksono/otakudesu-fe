"use client";

import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { trackOnce } from "@/lib/analytics";

export type VideoSource = { url: string; type: "mp4" | "hls" };

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const POSITION_PREFIX = "natee:pos:";

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds % 60);
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

function readPosition(key: string) {
  try {
    return Number(localStorage.getItem(POSITION_PREFIX + key)) || 0;
  } catch {
    return 0;
  }
}

function writePosition(key: string, seconds: number) {
  try {
    if (seconds > 0) localStorage.setItem(POSITION_PREFIX + key, String(Math.floor(seconds)));
    else localStorage.removeItem(POSITION_PREFIX + key);
  } catch {
    // Private mode / full storage: resume is a nicety, never an error.
  }
}

/**
 * Our own player for direct MP4/HLS files, used instead of the mirror's
 * iframe (which often refuses to be embedded on other sites).
 *
 * Remembers the position per `storageKey` and calls `onError` when the file
 * cannot play, so the parent can switch to the next server.
 */
export default function VideoPlayer({
  source,
  title,
  storageKey,
  onError,
}: {
  source: VideoSource;
  title: string;
  storageKey: string;
  onError?: () => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef(0);
  const lastSaved = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [controls, setControls] = useState(true);
  const [resumedAt, setResumedAt] = useState(0);

  // hls.js only where the browser cannot play HLS itself (Safari can).
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (source.type !== "hls" || element.canPlayType("application/vnd.apple.mpegurl")) {
      element.src = source.url;
      return () => element.removeAttribute("src");
    }

    let destroyed = false;
    let hls: { destroy(): void } | null = null;
    void import("hls.js").then(({ default: Hls }) => {
      if (destroyed) return;
      if (!Hls.isSupported()) {
        onError?.();
        return;
      }
      const instance = new Hls({ enableWorker: true });
      instance.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) onError?.();
      });
      instance.loadSource(source.url);
      instance.attachMedia(element);
      hls = instance;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [source.url, source.type, onError]);

  // A file that never starts (dead CDN, endless spinner) fires no `error`;
  // treat 15s without any playable data as a failure so the parent moves on.
  const started = useRef(false);
  useEffect(() => {
    started.current = false;
    const id = window.setTimeout(() => {
      if (!started.current) onError?.();
    }, 15_000);
    return () => window.clearTimeout(id);
  }, [source.url, onError]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const poke = () => {
    setControls(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!video.current?.paused) setControls(false);
    }, 2500);
  };

  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
    poke();
  };

  const seek = (to: number) => {
    const element = video.current;
    if (!element || !Number.isFinite(element.duration)) return;
    element.currentTime = Math.min(Math.max(to, 0), element.duration);
    poke();
  };

  const setVol = (next: number) => {
    const element = video.current;
    if (!element) return;
    element.volume = Math.min(Math.max(next, 0), 1);
    element.muted = element.volume === 0;
    poke();
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen?.().catch(() => {});
  };

  const togglePip = () => {
    const element = video.current;
    if (!element) return;
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else void element.requestPictureInPicture?.().catch(() => {});
  };

  const onKey = (event: React.KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const element = video.current;
    if (!element) return;
    switch (event.key) {
      case " ":
      case "k":
        toggle();
        break;
      case "ArrowLeft":
        seek(element.currentTime - 10);
        break;
      case "ArrowRight":
        seek(element.currentTime + 10);
        break;
      case "ArrowUp":
        setVol(element.volume + 0.1);
        break;
      case "ArrowDown":
        setVol(element.volume - 0.1);
        break;
      case "m":
        element.muted = !element.muted;
        poke();
        break;
      case "f":
        toggleFullscreen();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const button =
    "press inline-flex size-11 shrink-0 items-center justify-center text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white";

  return (
    <div
      ref={wrap}
      className={cn("relative aspect-video w-full bg-black select-none", !controls && "cursor-none")}
      onMouseMove={poke}
      onKeyDown={onKey}
      tabIndex={0}
      role="region"
      aria-label={title}
    >
      <video
        ref={video}
        className="absolute inset-0 size-full"
        playsInline
        preload="metadata"
        onClick={toggle}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true);
          poke();
          trackOnce(storageKey, "anime-play", { episode: title, slug: storageKey, type: source.type });
        }}
        onPause={() => {
          setPlaying(false);
          setControls(true);
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => {
          started.current = true;
          setWaiting(false);
        }}
        onLoadedMetadata={(event) => {
          const element = event.currentTarget;
          setDuration(element.duration);
          const saved = readPosition(storageKey);
          if (saved > 10 && saved < element.duration - 30) {
            element.currentTime = saved;
            setResumedAt(saved);
            window.setTimeout(() => setResumedAt(0), 6000);
          }
        }}
        onDurationChange={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => {
          const element = event.currentTarget;
          setTime(element.currentTime);
          if (Math.abs(element.currentTime - lastSaved.current) >= 5) {
            lastSaved.current = element.currentTime;
            // Finished (last 30s) counts as watched: start over next time.
            const finished = element.duration - element.currentTime < 30;
            writePosition(storageKey, finished ? 0 : element.currentTime);
            if (finished) trackOnce(storageKey, "anime-finish", { episode: title, slug: storageKey });
          }
        }}
        onProgress={(event) => {
          const element = event.currentTarget;
          const ranges = element.buffered;
          if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
        }}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onRateChange={(event) => setSpeed(event.currentTarget.playbackRate)}
        onError={() => onError?.()}
      />

      {waiting ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-8 animate-spin text-white" aria-hidden />
          <span className="sr-only">Memuat video…</span>
        </div>
      ) : null}

      {!playing && !waiting ? (
        <button
          type="button"
          onClick={toggle}
          aria-label="Putar"
          className="press absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center bg-black/70 text-white hover:bg-primary"
        >
          <Play className="size-7" aria-hidden />
        </button>
      ) : null}

      {resumedAt ? (
        <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/80 px-3 py-2 text-xs text-white">
          Dilanjutkan dari <span className="font-mono tabular-nums">{clock(resumedAt)}</span>
          <button
            type="button"
            onClick={() => {
              seek(0);
              setResumedAt(0);
            }}
            className="press inline-flex items-center gap-1 font-semibold underline"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Dari awal
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent pt-8 transition-opacity duration-200",
          controls ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="relative mx-3 h-1.5">
          <div className="absolute inset-0 bg-white/20" />
          <div
            className="absolute inset-y-0 left-0 bg-white/40"
            style={{ width: duration ? `${(buffered / duration) * 100}%` : 0 }}
          />
          <div
            className="bg-primary absolute inset-y-0 left-0"
            style={{ width: duration ? `${(time / duration) * 100}%` : 0 }}
          />
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={1}
            value={time}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label="Posisi video"
            aria-valuetext={`${clock(time)} dari ${clock(duration)}`}
            className="absolute -inset-y-2 inset-x-0 h-auto w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="flex items-center gap-1 px-1 pb-1">
          <button type="button" onClick={toggle} aria-label={playing ? "Jeda" : "Putar"} className={button}>
            {playing ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (video.current) video.current.muted = !video.current.muted;
            }}
            aria-label={muted ? "Bunyikan" : "Bisukan"}
            className={button}
          >
            {muted || volume === 0 ? <VolumeX className="size-5" aria-hidden /> : <Volume2 className="size-5" aria-hidden />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(event) => setVol(Number(event.target.value))}
            aria-label="Volume"
            className="accent-primary hidden w-20 sm:block"
          />

          <span className="ml-2 font-mono text-xs text-white tabular-nums">
            {clock(time)} / {clock(duration)}
          </span>

          <span className="flex-1" />

          <label className="sr-only" htmlFor="video-speed">
            Kecepatan
          </label>
          <select
            id="video-speed"
            value={speed}
            onChange={(event) => {
              if (video.current) video.current.playbackRate = Number(event.target.value);
            }}
            className="h-11 bg-transparent px-1 font-mono text-xs text-white [&>option]:text-black"
          >
            {SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>

          <button type="button" onClick={togglePip} aria-label="Picture-in-picture" className={button}>
            <PictureInPicture2 className="size-5" aria-hidden />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "Keluar layar penuh" : "Layar penuh"}
            className={button}
          >
            {fullscreen ? <Minimize className="size-5" aria-hidden /> : <Maximize className="size-5" aria-hidden />}
          </button>
        </div>
      </div>
    </div>
  );
}
