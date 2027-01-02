import { useLayoutEffect, useRef } from 'react'

// How far the edge leans, kept in step with --slant in HomeWide.css.
const SLANT_PX = 76
const WAVE_PX = 3.5
const WAVE_MS = 7000
const WAVES = 2
const STEPS = 32
const EASE_MS = 250

// Returns a ref for a block that's clipped at `progress` (0 to 1) along a
// slanted edge. The edge ripples only while `running`, and then settles into a
// straight line. Done here because a CSS animation didn't stop on pause.
export function useWaveEdge(progress, running) {
  const ref = useRef(null)
  const stateRef = useRef({ progress, wave: 0, phase: 0 })

  useLayoutEffect(() => {
    const block = ref.current
    const state = stateRef.current
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const waveTarget = running && !isCalm ? WAVE_PX : 0
    if (isCalm) state.progress = progress

    function draw() {
      const x = state.progress * block.clientWidth
      const points = ['0 0']
      for (let i = 0; i <= STEPS; i++) {
        const y = i / STEPS
        const ripple = state.wave * Math.sin(2 * Math.PI * (WAVES * y - state.phase))
        points.push(`${(x - SLANT_PX * y + ripple).toFixed(2)}px ${(100 * y).toFixed(1)}%`)
      }
      block.style.clipPath = `polygon(${points.join(',')},0 100%)`
    }

    let last = performance.now()
    let frame = requestAnimationFrame(function tick(time) {
      const ms = Math.min(50, Math.max(0, time - last))
      last = time
      const ease = 1 - Math.exp(-ms / EASE_MS)
      state.progress += (progress - state.progress) * ease
      state.wave += (waveTarget - state.wave) * ease
      state.phase = (state.phase + ms / WAVE_MS) % 1
      const isSettled = waveTarget === 0 && state.wave < 0.02 && Math.abs(progress - state.progress) < 0.0005
      if (isSettled) {
        state.wave = 0
        state.progress = progress
      } else {
        frame = requestAnimationFrame(tick)
      }
      draw()
    })
    draw()

    const observer = new ResizeObserver(draw)
    observer.observe(block)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [progress, running])

  return ref
}
