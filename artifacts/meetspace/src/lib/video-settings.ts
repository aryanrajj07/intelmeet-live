export type VideoQualityId = "hd" | "balanced" | "datasaver" | "audio";

export interface VideoQualityPreset {
  id: VideoQualityId;
  label: string;
  shortLabel: string;
  description: string;
  bandwidthLabel: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrate: number; // bps
  audioOnly?: boolean;
  reduceMotion?: boolean;
}

export const VIDEO_QUALITY_PRESETS: VideoQualityPreset[] = [
  {
    id: "hd",
    label: "HD Quality",
    shortLabel: "HD",
    description: "Sharp 720p video for fast Wi-Fi or 5G",
    bandwidthLabel: "~1.5 Mbps",
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 1_500_000,
  },
  {
    id: "balanced",
    label: "Balanced",
    shortLabel: "Balanced",
    description: "Smooth 360p for standard 4G / Wi-Fi",
    bandwidthLabel: "~450 kbps",
    width: 640,
    height: 360,
    frameRate: 20,
    maxBitrate: 450_000,
  },
  {
    id: "datasaver",
    label: "Data Saver (Slow Net)",
    shortLabel: "Data Saver",
    description: "Ultra-light 180p @ 10fps for 2G / 3G & weak signal",
    bandwidthLabel: "~120 kbps",
    width: 320,
    height: 180,
    frameRate: 10,
    maxBitrate: 120_000,
    reduceMotion: true,
  },
  {
    id: "audio",
    label: "Audio Only (Ultra-Slow)",
    shortLabel: "Audio Only",
    description: "Turns off video so voice & chat work on very slow speed",
    bandwidthLabel: "~28 kbps",
    width: 160,
    height: 90,
    frameRate: 5,
    maxBitrate: 32_000,
    audioOnly: true,
    reduceMotion: true,
  },
];

export type CameraFilterId = "natural" | "auto" | "bright" | "warm" | "cool" | "glow" | "bw";

export interface CameraFilterPreset {
  id: CameraFilterId;
  label: string;
  previewCss: string;
  swatch: string;
  brightness: number; // multiplier around 1.0
  contrast: number;
  saturate: number;
  sepia?: number;
  hueRotate?: number;
  blur?: number;
  grayscale?: number;
}

export const CAMERA_FILTER_PRESETS: CameraFilterPreset[] = [
  {
    id: "natural",
    label: "Natural",
    previewCss: "none",
    swatch: "from-slate-500 to-slate-700",
    brightness: 1,
    contrast: 1,
    saturate: 1,
  },
  {
    id: "auto",
    label: "Auto Enhance",
    previewCss: "brightness(1.09) contrast(1.08) saturate(1.1)",
    swatch: "from-teal-400 to-sky-500",
    brightness: 1.09,
    contrast: 1.08,
    saturate: 1.1,
  },
  {
    id: "bright",
    label: "Bright Room",
    previewCss: "brightness(1.24) contrast(1.05) saturate(1.06)",
    swatch: "from-amber-200 to-yellow-400",
    brightness: 1.24,
    contrast: 1.05,
    saturate: 1.06,
  },
  {
    id: "warm",
    label: "Warm Studio",
    previewCss: "brightness(1.06) contrast(1.06) saturate(1.14) sepia(0.14)",
    swatch: "from-orange-300 to-amber-500",
    brightness: 1.06,
    contrast: 1.06,
    saturate: 1.14,
    sepia: 0.14,
  },
  {
    id: "cool",
    label: "Crisp Cool",
    previewCss: "brightness(1.06) contrast(1.12) saturate(0.96) hue-rotate(-6deg)",
    swatch: "from-cyan-300 to-blue-500",
    brightness: 1.06,
    contrast: 1.12,
    saturate: 0.96,
    hueRotate: -6,
  },
  {
    id: "glow",
    label: "Soft Glow",
    previewCss: "brightness(1.11) contrast(0.96) saturate(1.08) blur(0.4px)",
    swatch: "from-rose-200 to-amber-200",
    brightness: 1.11,
    contrast: 0.96,
    saturate: 1.08,
    blur: 0.4,
  },
  {
    id: "bw",
    label: "Cinema B&W",
    previewCss: "grayscale(1) contrast(1.2) brightness(1.06)",
    swatch: "from-zinc-200 to-zinc-700",
    brightness: 1.06,
    contrast: 1.2,
    saturate: 1,
    grayscale: 1,
  },
];

export interface FilterAdjustments {
  brightness: number; // 70..140 (percent)
  contrast: number; // 70..140 (percent)
  saturation: number; // 50..150 (percent)
}

export const DEFAULT_ADJUSTMENTS: FilterAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

const QUALITY_KEY = "intelmeet_video_quality";
const FILTER_KEY = "intelmeet_camera_filter";
const ADJ_KEY = "intelmeet_filter_adj";

export function getQualityPreset(id: VideoQualityId): VideoQualityPreset {
  return VIDEO_QUALITY_PRESETS.find((p) => p.id === id) || VIDEO_QUALITY_PRESETS[1];
}

export function getFilterPreset(id: CameraFilterId): CameraFilterPreset {
  return CAMERA_FILTER_PRESETS.find((p) => p.id === id) || CAMERA_FILTER_PRESETS[0];
}

export function buildFilterCss(id: CameraFilterId, adj: FilterAdjustments): string {
  const preset = getFilterPreset(id);
  const b = (preset.brightness * (adj.brightness / 100)).toFixed(2);
  const c = (preset.contrast * (adj.contrast / 100)).toFixed(2);
  const s = (preset.saturate * (adj.saturation / 100)).toFixed(2);

  if (
    id === "natural" &&
    adj.brightness === 100 &&
    adj.contrast === 100 &&
    adj.saturation === 100
  ) {
    return "none";
  }

  const parts = [`brightness(${b})`, `contrast(${c})`, `saturate(${s})`];
  if (preset.sepia) parts.push(`sepia(${preset.sepia})`);
  if (preset.hueRotate) parts.push(`hue-rotate(${preset.hueRotate}deg)`);
  if (preset.grayscale) parts.push(`grayscale(${preset.grayscale})`);
  if (preset.blur) parts.push(`blur(${preset.blur}px)`);
  return parts.join(" ");
}

interface NetworkInfo {
  effectiveType?: string;
  saveData?: boolean;
}

export function detectConnectionInfo(): { isSlow: boolean; label: string; recommended: VideoQualityId } {
  const nav = navigator as Navigator & { connection?: NetworkInfo };
  const conn = nav.connection;
  if (!conn) {
    return { isSlow: false, label: "Standard network", recommended: "balanced" };
  }
  const type = conn.effectiveType || "";
  if (conn.saveData || type === "slow-2g" || type === "2g") {
    return {
      isSlow: true,
      label: conn.saveData ? "Data Saver active on device" : `Very slow network (${type.toUpperCase()})`,
      recommended: "datasaver",
    };
  }
  if (type === "3g") {
    return {
      isSlow: true,
      label: "Slow 3G connection detected",
      recommended: "datasaver",
    };
  }
  if (type === "4g") {
    return { isSlow: false, label: "Fast 4G / Wi-Fi", recommended: "balanced" };
  }
  return { isSlow: false, label: "Connected", recommended: "balanced" };
}

export function loadSavedQuality(): { id: VideoQualityId; autoDetected: boolean } {
  try {
    const saved = localStorage.getItem(QUALITY_KEY) as VideoQualityId | null;
    if (saved && VIDEO_QUALITY_PRESETS.some((p) => p.id === saved)) {
      return { id: saved, autoDetected: false };
    }
  } catch {
    // ignore storage errors
  }
  const info = detectConnectionInfo();
  return { id: info.recommended, autoDetected: info.isSlow };
}

export function saveQualityPreference(id: VideoQualityId): void {
  try {
    localStorage.setItem(QUALITY_KEY, id);
  } catch {
    // ignore
  }
}

export function loadSavedFilter(): { id: CameraFilterId; adj: FilterAdjustments } {
  let id: CameraFilterId = "auto";
  let adj: FilterAdjustments = { ...DEFAULT_ADJUSTMENTS };
  try {
    const savedId = localStorage.getItem(FILTER_KEY) as CameraFilterId | null;
    if (savedId && CAMERA_FILTER_PRESETS.some((p) => p.id === savedId)) id = savedId;
    const rawAdj = localStorage.getItem(ADJ_KEY);
    if (rawAdj) {
      const parsed = JSON.parse(rawAdj) as Partial<FilterAdjustments>;
      adj = {
        brightness: Number(parsed.brightness) || 100,
        contrast: Number(parsed.contrast) || 100,
        saturation: Number(parsed.saturation) || 100,
      };
    }
  } catch {
    // ignore
  }
  return { id, adj };
}

export function saveFilterPreference(id: CameraFilterId, adj: FilterAdjustments): void {
  try {
    localStorage.setItem(FILTER_KEY, id);
    localStorage.setItem(ADJ_KEY, JSON.stringify(adj));
  } catch {
    // ignore
  }
}

export async function applyQualityToPeer(
  pc: RTCPeerConnection,
  preset: VideoQualityPreset
): Promise<void> {
  const senders = pc.getSenders();
  for (const sender of senders) {
    if (!sender.track || sender.track.kind !== "video") continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = preset.maxBitrate;
      params.encodings[0].maxFramerate = preset.frameRate;
      await sender.setParameters(params);
    } catch {
      // Some browsers restrict setParameters before negotiation completes
    }
  }
}

export async function applyCameraConstraints(
  stream: MediaStream | null,
  preset: VideoQualityPreset
): Promise<void> {
  if (!stream) return;
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack) return;
  try {
    await videoTrack.applyConstraints({
      width: { ideal: preset.width },
      height: { ideal: preset.height },
      frameRate: { ideal: preset.frameRate, max: preset.frameRate },
    });
  } catch {
    // Ignore unsupported camera constraints gracefully
  }
}
