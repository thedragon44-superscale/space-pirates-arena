import * as React from "react"

import { cn } from "@/lib/utils"
import { SkinChrome, type SkinChromeTone } from "@/components/ui/tactical/SkinChrome"

export type ProgressTone = Exclude<SkinChromeTone, "none">
export type ProgressSize = "xs" | "sm" | "md"

export interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Progress percentage from 0 to 100. */
  value: number
  tone?: ProgressTone
  size?: ProgressSize
}

const SIZE_CLASSES: Record<ProgressSize, string> = {
  xs: "h-2.5",
  sm: "h-3",
  md: "h-3.5",
}

const TRACK_SIZE_CLASSES: Record<ProgressSize, string> = {
  xs: "spa-progress-track-xs",
  sm: "spa-progress-track-sm",
  md: "",
}

const FILL_INSET_CLASSES: Record<ProgressSize, string> = {
  xs: "inset-x-[3px] inset-y-[2px]",
  sm: "inset-x-[4px] inset-y-[2px]",
  md: "inset-x-[5px] inset-y-[2px]",
}

function Progress({
  value,
  tone = "cyan",
  size = "sm",
  className,
  ...props
}: ProgressProps) {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      data-slot="progress"
      className={cn(
        "relative isolate w-full overflow-hidden rounded-none border-0 bg-transparent select-none",
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {/* Recessed dark channel inside chamfered progress_track.webp */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute z-0 bg-[var(--spa-surface-well)]",
          FILL_INSET_CLASSES[size]
        )}
      />

      {/* Clipped inner fill well so progress_fill.webp never spills over metal lips */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute z-[5] overflow-hidden",
          FILL_INSET_CLASSES[size]
        )}
      >
        {clamped > 0 && (
          <span
            className="relative block h-full overflow-hidden transition-[width] duration-75 ease-linear"
            style={{ width: `${clamped}%` }}
          >
            <SkinChrome slot="progress-fill" tone={tone} className="inset-0" />
          </span>
        )}
      </span>

      {/* Hollow 3-slice progress_track.webp metal frame */}
      <SkinChrome
        slot="progress-track"
        className={cn("z-10", TRACK_SIZE_CLASSES[size])}
      />
    </div>
  )
}

export { Progress }
