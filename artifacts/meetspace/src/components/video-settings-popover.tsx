import { useState } from "react";
import { Wifi, SlidersHorizontal, RotateCcw, X, Sparkles, Check } from "lucide-react";
import {
  CAMERA_FILTER_PRESETS,
  DEFAULT_ADJUSTMENTS,
  VIDEO_QUALITY_PRESETS,
  detectConnectionInfo,
  type CameraFilterId,
  type FilterAdjustments,
  type VideoQualityId,
} from "@/lib/video-settings";

interface VideoSettingsPanelProps {
  qualityId: VideoQualityId;
  onChangeQuality: (id: VideoQualityId) => void;
  filterId: CameraFilterId;
  onChangeFilter: (id: CameraFilterId) => void;
  adjustments: FilterAdjustments;
  onChangeAdjustments: (adj: FilterAdjustments) => void;
  onClose?: () => void;
  defaultTab?: "filters" | "speed";
  compact?: boolean;
}

export function VideoSettingsPanel({
  qualityId,
  onChangeQuality,
  filterId,
  onChangeFilter,
  adjustments,
  onChangeAdjustments,
  onClose,
  defaultTab = "filters",
  compact = false,
}: VideoSettingsPanelProps) {
  const [tab, setTab] = useState<"filters" | "speed">(defaultTab);
  const netInfo = detectConnectionInfo();

  const isAdjusted =
    adjustments.brightness !== 100 ||
    adjustments.contrast !== 100 ||
    adjustments.saturation !== 100;

  return (
    <div
      className={`${
        compact
          ? "w-full rounded-2xl border border-white/10 bg-slate-950/70 p-3.5 space-y-3"
          : "w-full sm:w-80 rounded-2xl border border-white/15 bg-[#0E141D]/98 backdrop-blur-xl shadow-2xl overflow-hidden"
      }`}
    >
      {/* Header Tabs */}
      <div
        className={`flex items-center justify-between gap-2 ${
          compact ? "" : "px-3 pt-3 pb-2 border-b border-white/[0.07]"
        }`}
      >
        <div className="flex items-center gap-1 bg-white/[0.05] p-1 rounded-xl flex-1">
          <button
            type="button"
            onClick={() => setTab("filters")}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === "filters"
                ? "bg-teal-500 text-slate-950 font-semibold"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Filters
          </button>
          <button
            type="button"
            onClick={() => setTab("speed")}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === "speed"
                ? "bg-teal-500 text-slate-950 font-semibold"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Wifi className="w-3.5 h-3.5" />
            Speed &amp; Data
          </button>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video settings"
            className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className={compact ? "space-y-3" : "p-3.5 space-y-4 max-h-[60vh] overflow-y-auto"}>
        {tab === "filters" ? (
          <>
            <div className="grid grid-cols-3 sm:grid-cols-3 gap-2">
              {CAMERA_FILTER_PRESETS.map((preset) => {
                const active = filterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeFilter(preset.id)}
                    className={`group rounded-xl p-2 border text-center transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                      active
                        ? "bg-teal-500/15 border-teal-400/60 text-teal-200"
                        : "bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.08]"
                    }`}
                  >
                    <span
                      className={`w-full h-6 rounded-md bg-gradient-to-br ${preset.swatch} flex items-center justify-center shadow-inner`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-slate-950 drop-shadow" />}
                    </span>
                    <span className="text-[10px] font-medium leading-tight truncate w-full">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3 h-3 text-teal-400" />
                  Fine-tune clarity
                </span>
                {(isAdjusted || filterId !== "natural") && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeFilter("natural");
                      onChangeAdjustments({ ...DEFAULT_ADJUSTMENTS });
                    }}
                    className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-teal-300 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    Reset
                  </button>
                )}
              </div>

              <FilterSlider
                label="Brightness"
                value={adjustments.brightness}
                min={70}
                max={140}
                onChange={(brightness) => onChangeAdjustments({ ...adjustments, brightness })}
              />
              <FilterSlider
                label="Contrast"
                value={adjustments.contrast}
                min={70}
                max={140}
                onChange={(contrast) => onChangeAdjustments({ ...adjustments, contrast })}
              />
              <FilterSlider
                label="Saturation"
                value={adjustments.saturation}
                min={50}
                max={150}
                onChange={(saturation) => onChangeAdjustments({ ...adjustments, saturation })}
              />
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <div
              className={`rounded-xl px-3 py-2 text-[11px] border flex items-center gap-2 ${
                netInfo.isSlow
                  ? "bg-amber-500/12 border-amber-400/30 text-amber-200"
                  : "bg-white/[0.04] border-white/[0.07] text-slate-300"
              }`}
            >
              <Wifi className="w-3.5 h-3.5 shrink-0" />
              <span>{netInfo.label}</span>
            </div>

            {VIDEO_QUALITY_PRESETS.map((preset) => {
              const active = qualityId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeQuality(preset.id)}
                  className={`w-full text-left rounded-xl p-2.5 border transition-all flex items-start justify-between gap-2 cursor-pointer ${
                    active
                      ? "bg-teal-500/15 border-teal-400/60"
                      : "bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          active ? "text-teal-200" : "text-slate-100"
                        }`}
                      >
                        {preset.label}
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/35 text-slate-300">
                        {preset.bandwidthLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {preset.description}
                    </p>
                  </div>
                  {active && <Check className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterSlider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200">{value}%</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full accent-teal-400 bg-white/10 cursor-pointer"
      />
    </label>
  );
}
