import { useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
} from "lucide-react";

const COUNTER_DURATION_MS = 5000;

function useAnimatedNumber(target: number, durationMs = COUNTER_DURATION_MS): number {
  const [display, setDisplay] = useState<number>(() => (Number.isFinite(target) ? 0 : target));
  const currentRef = useRef<number>(Number.isFinite(target) ? 0 : target);

  useEffect(() => {
    if (!Number.isFinite(target)) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const from = Number.isFinite(currentRef.current) ? currentRef.current : 0;
    if (from === target) return;

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress >= 1 ? target : from + (target - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

function useAnimatedFormattedText(text: string | undefined, durationMs = COUNTER_DURATION_MS): string | undefined {
  const match = text?.match(/^([^0-9-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
  const numericTarget = match ? Number(match[2].replace(/,/g, "")) : NaN;
  const animated = useAnimatedNumber(Number.isFinite(numericTarget) ? numericTarget : 0, durationMs);

  if (text === undefined || !match || !Number.isFinite(numericTarget)) return text;

  const [, prefix, rawNum, suffix] = match;
  const decimals = rawNum.includes(".") ? rawNum.split(".")[1].length : 0;
  const hasCommas = rawNum.includes(",");
  const rounded = decimals > 0 ? Number(animated.toFixed(decimals)) : Math.round(animated);
  const formattedNum = hasCommas
    ? rounded.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : rounded.toFixed(decimals);
  return `${prefix}${formattedNum}${suffix}`;
}

interface StatCardProps {
  title: string;
  value: number;
  subtitle: string;
  positive?: boolean;
  icon: React.ReactNode;
  formatValue?: (value: number) => string;
  colorVariant?: "green" | "red" | "blue" | "amber" | "purple";
  valueCaption?: string;
  secondaryLabel?: string;
  secondaryValue?: string;
  className?: string;
  footerAction?: React.ReactNode;
  headerAction?: React.ReactNode;
  onClick?: () => void;
}

const StatCard = ({
  title,
  value,
  subtitle,
  positive = true,
  icon,
  formatValue,
  colorVariant = "blue",
  valueCaption,
  secondaryLabel,
  secondaryValue,
  className,
  footerAction,
  headerAction,
  onClick,
}: StatCardProps) => {
  const animatedValue = useAnimatedNumber(value);
  const animatedSecondaryValue = useAnimatedFormattedText(secondaryValue);
  const getIconColor = () => {
    switch (colorVariant) {
      case "green": return "#10b981";
      case "red": return "#ef5350";
      case "amber": return "#f59e0b";
      case "purple": return "#a78bfa";
      default: return "#5b7cff";
    }
  };

  const getIconBgColor = () => {
    switch (colorVariant) {
      case "green": return "rgba(16, 185, 129, 0.12)";
      case "red": return "rgba(239, 83, 80, 0.12)";
      case "amber": return "rgba(245, 158, 11, 0.12)";
      case "purple": return "rgba(167, 139, 250, 0.12)";
      default: return "rgba(91, 124, 255, 0.12)";
    }
  };

  return (
    <div
      className={className ? `stat-card-root ${className}` : "stat-card-root"}
      style={{
        background: "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-secondary) 100%)",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius-lg)",
        padding: "var(--spacing-xl)",
        transition: "border-color 180ms ease, background 180ms ease, transform 180ms ease, box-shadow 180ms ease",
        cursor: onClick ? "pointer" : "default",
        position: "relative",
        overflow: "hidden",
      }}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (event) => {
        if ((event.target as HTMLElement).closest("button, input, label, select, textarea, a")) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "var(--border-focus)";
        (e.currentTarget as HTMLElement).style.background = "linear-gradient(135deg, var(--bg-tertiary) 0%, var(--bg-secondary) 100%)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(-2px)";
        (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.15)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = "var(--border-subtle)";
        (e.currentTarget as HTMLElement).style.background = "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-secondary) 100%)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
        (e.currentTarget as HTMLElement).style.boxShadow = "none";
      }}
    >
      <div
        className="stat-card-heading"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "var(--spacing-lg)",
        }}
      >
        <div className="stat-card-title" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, minWidth: 0 }}>
          <span
            style={{
              fontSize: "8px",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.8px",
              color: "var(--text-quaternary)",
            }}
          >
            {title}
          </span>
        </div>
        {headerAction ?? (
          <div
            className="stat-card-primary-value"
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "var(--radius-md)",
              backgroundColor: getIconBgColor(),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: getIconColor(),
              fontSize: "16px",
            }}
          >
            {icon}
          </div>
        )}
      </div>

      {secondaryLabel && secondaryValue !== undefined ? (
        <div className="stat-card-secondary-metrics" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14, marginBottom: "var(--spacing-md)" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ marginBottom: 5, color: "var(--text-secondary)", fontSize: 10, fontWeight: 600 }}>{valueCaption ?? title}</div>
            <div
              style={{ fontSize: "clamp(20px, 2.2vw, 28px)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em", lineHeight: 1.15, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" }}
            >
              {formatValue ? formatValue(animatedValue) : Math.round(animatedValue).toString()}
            </div>
          </div>
          <div style={{ minWidth: 0, paddingLeft: 14, borderLeft: "1px solid var(--border-subtle)" }}>
            <div style={{ marginBottom: 5, color: "var(--text-secondary)", fontSize: 10, fontWeight: 600 }}>{secondaryLabel}</div>
            <div style={{ fontSize: "clamp(20px, 2.2vw, 28px)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em", lineHeight: 1.15, overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" }}>
              {animatedSecondaryValue}
            </div>
          </div>
        </div>
      ) : (
        <>
          {valueCaption && (
            <div style={{ marginBottom: 4, color: "var(--text-secondary)", fontSize: 10, fontWeight: 600 }}>
              {valueCaption}
            </div>
          )}
          <div
            className="stat-card-primary-value"
            style={{
              fontSize: "30px",
              fontWeight: 700,
              color: "var(--text-primary)",
              marginBottom: "var(--spacing-md)",
              letterSpacing: "-0.02em",
              lineHeight: 1,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {formatValue ? formatValue(animatedValue) : Math.round(animatedValue).toString()}
          </div>
        </>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0, fontSize: 10, lineHeight: 1.4, color: positive ? "var(--accent-success)" : "var(--accent-danger)", fontWeight: 500 }}>
          {positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {subtitle}
        </div>
        {footerAction}
      </div>
    </div>
  );
};

export default StatCard;
