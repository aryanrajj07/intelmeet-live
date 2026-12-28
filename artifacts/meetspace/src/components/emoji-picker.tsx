import { useState, useMemo } from "react";
import { Search } from "lucide-react";
import { EMOJI_CATEGORIES } from "@/lib/emoji-data";

interface EmojiPickerPanelProps {
  onSelect: (emoji: string) => void;
  className?: string;
}

export function EmojiPickerPanel({ onSelect, className = "" }: EmojiPickerPanelProps) {
  const [activeTab, setActiveTab] = useState(EMOJI_CATEGORIES[0].id);
  const [query, setQuery] = useState("");

  const displayed = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((e) =>
        e.name.toLowerCase().includes(q)
      );
    }
    return EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.emojis || [];
  }, [activeTab, query]);

  return (
    <div
      className={`w-72 rounded-2xl border border-white/12 bg-[#111822]/98 backdrop-blur-xl shadow-2xl overflow-hidden ${className}`}
    >
      {/* Search */}
      <div className="p-2.5 border-b border-white/[0.07]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emojis..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-teal-500/60"
          />
        </div>
      </div>

      {/* Category Tabs */}
      {!query.trim() && (
        <div className="flex items-center border-b border-white/[0.07] px-1.5 pt-1 gap-1">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveTab(cat.id)}
              className={`flex-1 py-1.5 rounded-t-lg text-[11px] font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === cat.id
                  ? "bg-white/[0.08] text-teal-300 border-b-2 border-teal-400"
                  : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]"
              }`}
              title={cat.label}
            >
              <span className="text-sm leading-none">{cat.icon}</span>
              <span className="hidden sm:inline">{cat.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Grid */}
      <div className="p-2 grid grid-cols-6 gap-1 max-h-48 overflow-y-auto">
        {displayed.length === 0 ? (
          <div className="col-span-6 py-6 text-center text-xs text-slate-500">
            No emojis found
          </div>
        ) : (
          displayed.map((e, idx) => (
            <button
              key={`${e.char}-${idx}`}
              type="button"
              onClick={() => onSelect(e.char)}
              title={e.name}
              className="h-9 rounded-lg hover:bg-teal-500/20 active:scale-90 transition-all flex items-center justify-center text-xl cursor-pointer"
            >
              {e.char}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
