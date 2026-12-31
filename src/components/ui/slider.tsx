import * as React from "react"
import { Slider as SliderPrimitive } from "@base-ui/react/slider"

import { cn } from "@/lib/utils"
import { SkinChrome, type SkinChromeTone } from "@/components/ui/tactical/SkinChrome"

export interface SliderProps extends SliderPrimitive.Root.Props {
  accent?: Exclude<SkinChromeTone, "none">
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  accent = "cyan",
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
      className={cn(
        "data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full min-h-6 touch-none items-center py-1 select-none data-disabled:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:px-1 data-[orientation=vertical]:py-0 data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow overflow-hidden rounded-none bg-[var(--spa-surface-well)] select-none data-[orientation=horizontal]:h-4 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-4"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="relative overflow-hidden select-none data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full"
          >
            <SkinChrome slot="progress-fill" tone={accent} className="inset-y-[3px]" />
          </SliderPrimitive.Indicator>
          <SkinChrome slot="slider-track" className="z-10" />
        </SliderPrimitive.Track>
        {Array.from({ length: _values.length }, (_, index) => (
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            key={index}
            className="relative block h-6 w-[18px] shrink-0 cursor-pointer rounded-none border-0 bg-transparent outline-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] spa-snap hover:brightness-110 focus-visible:brightness-110 focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)] disabled:pointer-events-none disabled:opacity-50"
          >
            <SkinChrome slot="slider-thumb" />
          </SliderPrimitive.Thumb>
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
