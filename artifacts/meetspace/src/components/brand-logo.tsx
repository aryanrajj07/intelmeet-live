import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
}

export function BrandLogo({ className, size = "md", showText = true }: BrandLogoProps) {
  const iconSizes = {
    sm: "w-7 h-7",
    md: "w-9 h-9",
    lg: "w-11 h-11",
  };
  const textSizes = {
    sm: "text-base",
    md: "text-lg",
    lg: "text-2xl",
  };

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        className={cn(iconSizes[size], "shrink-0")}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="16" fill="#0F1720" />
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="14"
          stroke="#14B8A6"
          strokeOpacity="0.4"
          strokeWidth="2.5"
        />
        <rect x="13" y="20" width="26" height="24" rx="6" fill="#14B8A6" />
        <path
          d="M41 27.2L50.4 21.8C51.7333 21.0333 53.4 21.9956 53.4 23.5333V40.4667C53.4 42.0044 51.7333 42.9667 50.4 42.2L41 36.8V27.2Z"
          fill="#2DD4BF"
        />
        <circle cx="26" cy="32" r="4.5" fill="#0B0F14" />
      </svg>
      {showText && (
        <span
          className={cn(
            "font-display font-bold tracking-tight text-slate-50 leading-none",
            textSizes[size]
          )}
        >
          Intel<span className="text-teal-400">Meet</span>
        </span>
      )}
    </span>
  );
}
