import * as React from "react"
import { Slider as SliderPrimitive } from "@base-ui/react/slider"

import { cn } from "@/lib/utils"
import { SkinChrome, type SkinChromeTone } from "@/components/ui/tactical/SkinChrome"

export type SliderAccent = Exclude<SkinChromeTone, "none">

export interface SliderProps extends SliderPrimitive.Root.Props {
  accent?: SliderAccent
}

const SLIDER_LED_RAIL_CLASS: Record<SliderAccent, string> = {
  cyan: "bg-[var(--spa-cyan)] shadow-[0_0_6px_rgba(0,229,255,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]",
  amber: "bg-[var(--spa-amber)] shadow-[0_0_6px_rgba(255,176,0,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]",
  emerald: "bg-[var(--spa-emerald)] shadow-[0_0_6px_rgba(34,245,158,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]",
  magenta: "bg-[var(--spa-magenta)] shadow-[0_0_6px_rgba(255,46,122,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]",
  danger: "bg-[var(--spa-danger)] shadow-[0_0_6px_rgba(255,59,92,0.55),inset_0_1px_0_rgba(255,255,255,0.65)]",
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  accent = "cyan",
  "aria-label": ariaLabel,
  ...props
}: SliderProps) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [value ?? defaultValue ?? min],
    [value, defaultValue, min]
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      aria-label={ariaLabel}
      className={cn(
        "data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full min-h-6 touch-none items-center py-1 select-none data-disabled:opacity-45 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:px-1 data-[orientation=vertical]:py-0 data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow rounded-none bg-transparent select-none data-[orientation=horizontal]:h-3.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-3.5"
        >
          {/* Dark recessed inner channel (kept inside chamfered track endcaps) */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[6px] inset-y-[3px] z-0 bg-[var(--spa-surface-well)]"
          />

          {/* Solid recessed hardware LED rail — decoupled from progress_fill.webp */}
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="pointer-events-none z-[5] select-none data-[orientation=horizontal]:top-1/2 data-[orientation=horizontal]:-translate-y-1/2 data-[orientation=horizontal]:h-[4px] data-[orientation=horizontal]:pl-[7px] data-[orientation=horizontal]:pr-[2px] data-[orientation=vertical]:left-1/2 data-[orientation=vertical]:-translate-x-1/2 data-[orientation=vertical]:w-[4px] data-[orientation=vertical]:pb-[7px] data-[orientation=vertical]:pt-[2px]"
          >
            <span
              aria-hidden="true"
              className={cn("block h-full w-full rounded-[1px]", SLIDER_LED_RAIL_CLASS[accent])}
            />
          </SliderPrimitive.Indicator>

          {/* 3-slice hollow slider_track.webp frame layered above the LED rail */}
          <SkinChrome slot="slider-track" className="z-10" />
        </SliderPrimitive.Track>

        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            aria-label={ariaLabel}
            className="relative z-20 block h-[22px] w-4 shrink-0 cursor-pointer rounded-none border-0 bg-transparent outline-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)] spa-snap hover:brightness-110 hover:drop-shadow-[0_0_6px_rgba(0,229,255,0.65)] active:brightness-110 active:drop-shadow-[0_0_6px_rgba(0,229,255,0.65)] focus-visible:brightness-110 focus-visible:drop-shadow-[0_0_6px_rgba(0,229,255,0.65)] disabled:pointer-events-none disabled:opacity-50"
          >
            <SkinChrome slot="slider-thumb" />
          </SliderPrimitive.Thumb>
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
