import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { buildPlainMesh } from '../algorithms/voronoi/index.ts'
import type { DelaunayMesh, Point } from '../algorithms/voronoi/index.ts'
import { LCGRandom } from '../utils/LCGRandom.ts'
import { theme } from './theme'

interface Particle extends Point {
  vx: number
  vy: number
  baseVx: number
  baseVy: number
}

export interface DelaunayFieldOptions {
  count: Ref<number>
  seed: Ref<number>
  speed: Ref<number>
  /** Animation on/off; the canvas still shows the last frame when off. */
  active?: Ref<boolean>
  /** `dark` paints the blue demo stage; `light` is a plain white stage; `none` stays transparent. */
  background?: 'dark' | 'light' | 'none'
  /** Fixed canvas size. Omit both with `responsive` to follow the element. */
  width?: number
  height?: number
  responsive?: boolean
  /** Element that receives pointer moves; defaults to the canvas itself. */
  pointerTarget?: Ref<HTMLElement | null>
}

export interface DelaunayFieldStats {
  particles: number
  triangles: number
  edges: number
  buildMs: number
  drawMs: number
}

const PADDING = 24
/** Radius, in canvas units, where the pointer pushes particles away. */
const POINTER_RADIUS = 150
const MAX_SPEED = 120
const BASE_SPEED = 15
/** Edges longer than this fade out so hull lines do not dominate. */
const EDGE_FADE = 260
/** Per-second easing rates for topology changes (triangulation flips). */
const EDGE_FADE_IN = 16
const EDGE_FADE_OUT = 8
/** Below this an edge is considered gone and dropped from the map. */
const EDGE_MIN_ALPHA = 0.01

interface EdgeFade {
  a: number
  b: number
  alpha: number
}

/** Undirected edge key: vertex ids are stable, so flips can be eased. */
function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

/** Frame-rate independent exponential approach to a target value. */
function approach(current: number, target: number, rate: number, dt: number): number {
  if (dt <= 0) return target
  return current + (target - current) * (1 - Math.exp(-rate * dt))
}

export function useDelaunayField(
  canvasRef: Ref<HTMLCanvasElement | null>,
  options: DelaunayFieldOptions,
) {
  const stats = ref<DelaunayFieldStats>({
    particles: 0,
    triangles: 0,
    edges: 0,
    buildMs: 0,
    drawMs: 0,
  })

  let particles: Particle[] = []
  let mesh: DelaunayMesh | null = null
  let pointer: { x: number; y: number } | null = null
  /** Fade state per undirected edge so flips/rebuilds ease instead of popping. */
  const edgeFade = new Map<string, EdgeFade>()

  let fieldWidth = options.width ?? 800
  let fieldHeight = options.height ?? 800

  let frame = 0
  let lastTime = 0
  let lastStats = 0
  let buildMs = 0
  let drawMs = 0
  let reduceMotion = false
  let motionQuery: MediaQueryList | null = null
  let resizeObserver: ResizeObserver | null = null
  let pointerTarget: HTMLElement | null = null

  function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value))
  }

  function isActive(): boolean {
    return options.active?.value ?? true
  }

  function pointCount(): number {
    const value = Math.round(options.count.value)
    if (!Number.isFinite(value)) return 120
    return clamp(value, 3, 400)
  }

  function speedScale(): number {
    return clamp(options.speed.value, 0.1, 3)
  }

  function initParticles(): void {
    const random = new LCGRandom((options.seed.value >>> 0) || 1)
    const count = pointCount()

    edgeFade.clear()

    particles = Array.from({ length: count }, (_, id) => {
      const angle = random.nextFloat() * Math.PI * 2
      const speed = BASE_SPEED * (0.4 + random.nextFloat() * 1.2)
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed

      return {
        id,
        x: PADDING + random.nextFloat() * Math.max(1, fieldWidth - PADDING * 2),
        y: PADDING + random.nextFloat() * Math.max(1, fieldHeight - PADDING * 2),
        vx,
        vy,
        baseVx: vx,
        baseVy: vy,
      }
    })
  }

  function step(dt: number): void {
    const scale = speedScale()
    const maxSpeed = MAX_SPEED * scale

    for (const particle of particles) {
      // Ease back to the base drift after a pointer push.
      const ease = Math.min(1, 2.2 * dt)
      particle.vx += (particle.baseVx * scale - particle.vx) * ease
      particle.vy += (particle.baseVy * scale - particle.vy) * ease

      if (pointer) {
        const dx = particle.x - pointer.x
        const dy = particle.y - pointer.y
        const distance = Math.hypot(dx, dy)

        if (distance > 0.001 && distance < POINTER_RADIUS) {
          const falloff = 1 - distance / POINTER_RADIUS
          const push = falloff * falloff * 2600 * dt
          particle.vx += (dx / distance) * push
          particle.vy += (dy / distance) * push
        }
      }

      const speed = Math.hypot(particle.vx, particle.vy)
      if (speed > maxSpeed) {
        particle.vx = (particle.vx / speed) * maxSpeed
        particle.vy = (particle.vy / speed) * maxSpeed
      }

      particle.x += particle.vx * dt
      particle.y += particle.vy * dt

      // Reflect at the padded border, including the resting drift direction.
      if (particle.x < PADDING) {
        particle.x = PADDING
        particle.vx = Math.abs(particle.vx)
        particle.baseVx = Math.abs(particle.baseVx)
      } else if (particle.x > fieldWidth - PADDING) {
        particle.x = fieldWidth - PADDING
        particle.vx = -Math.abs(particle.vx)
        particle.baseVx = -Math.abs(particle.baseVx)
      }

      if (particle.y < PADDING) {
        particle.y = PADDING
        particle.vy = Math.abs(particle.vy)
        particle.baseVy = Math.abs(particle.baseVy)
      } else if (particle.y > fieldHeight - PADDING) {
        particle.y = fieldHeight - PADDING
        particle.vy = -Math.abs(particle.vy)
        particle.baseVy = -Math.abs(particle.baseVy)
      }
    }
  }

  function rebuild(): void {
    const start = performance.now()
    mesh = buildPlainMesh(particles, fieldWidth, fieldHeight)
    buildMs = performance.now() - start
  }

  function palette() {
    if (options.background === 'dark') {
      return {
        line: '122, 162, 255',
        point: '#bcd4ff',
        halo: 'rgba(91, 140, 255, 0.16)',
        glow: 'rgba(91, 140, 255, 0.18)',
      }
    }

    if (options.background === 'light') {
      return {
        line: '17, 17, 17',
        point: '#111111',
        halo: 'transparent',
        glow: 'transparent',
      }
    }

    return theme.value === 'dark'
      ? {
          line: '122, 162, 255',
          point: '#bcd4ff',
          halo: 'rgba(91, 140, 255, 0.16)',
          glow: 'rgba(91, 140, 255, 0.12)',
        }
      : {
          line: '37, 99, 235',
          point: '#2563eb',
          halo: 'rgba(37, 99, 235, 0.12)',
          glow: 'rgba(37, 99, 235, 0.08)',
        }
  }

  function draw(dt = 0): void {
    const element = canvasRef.value
    const ctx = element?.getContext('2d')
    if (!element || !ctx || !mesh) return

    // Capture the narrowed type for the nested stroke helper.
    const context: CanvasRenderingContext2D = ctx
    const start = performance.now()
    const triangles = mesh.triangles
    const sites = mesh.points
    const colors = palette()
    const dark = options.background === 'dark'
    const light = options.background === 'light'

    if (dark) {
      const background = ctx.createRadialGradient(
        fieldWidth * 0.5,
        fieldHeight * 0.38,
        80,
        fieldWidth * 0.5,
        fieldHeight * 0.5,
        fieldWidth * 0.8,
      )
      background.addColorStop(0, '#111b36')
      background.addColorStop(1, '#060a13')
      ctx.fillStyle = background
      ctx.fillRect(0, 0, fieldWidth, fieldHeight)
    } else if (light) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, fieldWidth, fieldHeight)
    } else {
      ctx.clearRect(0, 0, fieldWidth, fieldHeight)
    }

    if (pointer && !light) {
      const glow = ctx.createRadialGradient(
        pointer.x,
        pointer.y,
        0,
        pointer.x,
        pointer.y,
        POINTER_RADIUS,
      )
      glow.addColorStop(0, colors.glow)
      glow.addColorStop(1, `rgba(${colors.line}, 0)`)
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, fieldWidth, fieldHeight)
    }

    // Filled triangles only belong to the dark demo stage; on a page backdrop
    // the canvas stays transparent and the edges carry the effect.
    if (dark) {
      for (let t = 0; t < triangles.length; t += 3) {
        const a = sites[triangles[t]]
        const b = sites[triangles[t + 1]]
        const c = sites[triangles[t + 2]]
        const cx = (a.x + b.x + c.x) / 3
        const cy = (a.y + b.y + c.y) / 3
        const hue = 212 + (cx / fieldWidth) * 46 + (cy / fieldHeight) * 20

        ctx.fillStyle = `hsla(${hue.toFixed(0)}, 82%, 62%, 0.045)`
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.lineTo(c.x, c.y)
        ctx.closePath()
        ctx.fill()
      }
    }

    const lightPage = !dark && !light && theme.value === 'light'
    const baseAlpha = dark ? 0.09 : light ? 0.5 : lightPage ? 0.16 : 0.12
    const nearAlpha = dark ? 0.18 : light ? 0.2 : 0.16
    const boostAlpha = dark ? 0.6 : light ? 0.3 : 0.45

    ctx.lineCap = 'round'

    function strokeEdge(a: Point, b: Point, fade: number): void {
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const near = clamp(1 - length / EDGE_FADE, 0, 1)
      let alpha = baseAlpha + near * nearAlpha

      if (pointer) {
        const midX = (a.x + b.x) / 2
        const midY = (a.y + b.y) / 2
        const distance = Math.hypot(midX - pointer.x, midY - pointer.y)
        if (distance < POINTER_RADIUS) {
          alpha += (1 - distance / POINTER_RADIUS) * boostAlpha
        }
      }

      context.strokeStyle = `rgba(${colors.line}, ${(alpha * fade).toFixed(3)})`
      context.lineWidth = light ? 1 : 0.8 + near * 0.35
      context.beginPath()
      context.moveTo(a.x, a.y)
      context.lineTo(b.x, b.y)
      context.stroke()
    }

    // Current edges ease toward full opacity; edges that vanished ease out
    // from their last vertex pair, so a triangulation flip blends smoothly.
    const currentEdges = new Set<string>()

    for (let e = 0; e < mesh.halfedges.length; e++) {
      const twin = mesh.halfedges[e]
      if (twin !== -1 && twin < e) continue

      const base = e - (e % 3)
      const next = base + ((e + 1) % 3)
      const ia = triangles[e]
      const ib = triangles[next]
      const key = edgeKey(ia, ib)
      currentEdges.add(key)

      let state = edgeFade.get(key)
      if (!state) {
        state = { a: ia, b: ib, alpha: 0 }
        edgeFade.set(key, state)
      } else {
        state.a = ia
        state.b = ib
      }

      const fade = approach(state.alpha, 1, EDGE_FADE_IN, dt)
      state.alpha = fade
      strokeEdge(sites[ia], sites[ib], fade)
    }

    for (const [key, state] of edgeFade) {
      if (currentEdges.has(key)) continue

      state.alpha = approach(state.alpha, 0, EDGE_FADE_OUT, dt)
      if (state.alpha < EDGE_MIN_ALPHA) {
        edgeFade.delete(key)
        continue
      }

      strokeEdge(sites[state.a], sites[state.b], state.alpha)
    }

    // Pointer web: connect the cursor to nearby particles.
    if (pointer && !light) {
      ctx.lineWidth = 1

      for (const particle of particles) {
        const distance = Math.hypot(particle.x - pointer.x, particle.y - pointer.y)
        if (distance >= POINTER_RADIUS) continue

        const alpha = (1 - distance / POINTER_RADIUS) * 0.4
        ctx.strokeStyle = `rgba(${colors.line}, ${alpha.toFixed(3)})`
        ctx.beginPath()
        ctx.moveTo(pointer.x, pointer.y)
        ctx.lineTo(particle.x, particle.y)
        ctx.stroke()
      }
    }

    // Particles: a dim halo plus a bright core; the light stage keeps only
    // the core so it stays a plain black-on-white line drawing.
    if (!light) {
      ctx.fillStyle = colors.halo
      ctx.beginPath()
      for (const particle of particles) {
        ctx.moveTo(particle.x + 4, particle.y)
        ctx.arc(particle.x, particle.y, 4, 0, Math.PI * 2)
      }
      ctx.fill()
    }

    ctx.fillStyle = colors.point
    ctx.beginPath()
    for (const particle of particles) {
      ctx.moveTo(particle.x + 1.6, particle.y)
      ctx.arc(particle.x, particle.y, 1.6, 0, Math.PI * 2)
    }
    ctx.fill()

    drawMs = performance.now() - start
  }

  function updateStats(): void {
    const triangleCount = mesh ? mesh.triangles.length / 3 : 0

    let edgeCount = 0
    if (mesh) {
      for (let e = 0; e < mesh.halfedges.length; e++) {
        const twin = mesh.halfedges[e]
        if (twin === -1 || twin > e) edgeCount++
      }
    }

    stats.value = {
      particles: particles.length,
      triangles: triangleCount,
      edges: edgeCount,
      buildMs,
      drawMs,
    }
  }

  function loop(now: number): void {
    const dt = lastTime === 0 ? 1 / 60 : Math.min(0.05, (now - lastTime) / 1000)
    lastTime = now

    step(dt)
    rebuild()
    draw(dt)

    if (now - lastStats > 250) {
      lastStats = now
      updateStats()
    }

    frame = window.requestAnimationFrame(loop)
  }

  function start(): void {
    if (reduceMotion || !isActive() || frame !== 0) return
    lastTime = 0
    frame = window.requestAnimationFrame(loop)
  }

  function stop(): void {
    if (frame === 0) return
    window.cancelAnimationFrame(frame)
    frame = 0
  }

  function renderOnce(): void {
    rebuild()
    draw()
    updateStats()
  }

  function measure(): boolean {
    const canvas = canvasRef.value
    if (!canvas || !options.responsive) return false

    const rect = canvas.getBoundingClientRect()
    const nextWidth = Math.max(1, Math.round(rect.width))
    const nextHeight = Math.max(1, Math.round(rect.height))

    if (nextWidth === fieldWidth && nextHeight === fieldHeight) return false

    fieldWidth = nextWidth
    fieldHeight = nextHeight
    canvas.width = fieldWidth
    canvas.height = fieldHeight
    return true
  }

  function onResize(): void {
    if (!measure()) return

    initParticles()
    if (frame === 0) renderOnce()
  }

  function onMotionChange(): void {
    reduceMotion = motionQuery?.matches ?? false

    if (reduceMotion) {
      stop()
      renderOnce()
    } else {
      start()
    }
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      stop()
    } else {
      start()
    }
  }

  function pointerFrom(event: PointerEvent): { x: number; y: number } | null {
    const element = canvasRef.value
    if (!element) return null

    const rect = element.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null

    const scaleX = fieldWidth / rect.width
    const scaleY = fieldHeight / rect.height
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    }
  }

  function onPointerMove(event: PointerEvent): void {
    pointer = pointerFrom(event)
  }

  function onPointerDown(event: PointerEvent): void {
    pointer = pointerFrom(event)
  }

  function onPointerUp(event: PointerEvent): void {
    // Mouse keeps its last hover position; touch clears on release.
    if (event.pointerType !== 'mouse') pointer = null
  }

  function onPointerLeave(): void {
    pointer = null
  }

  function onThemeChange(): void {
    if (frame === 0) draw()
  }

  onMounted(() => {
    const canvas = canvasRef.value
    if (!canvas) return

    if (options.responsive) {
      measure()
      resizeObserver = new ResizeObserver(onResize)
      resizeObserver.observe(canvas)
    } else {
      canvas.width = fieldWidth
      canvas.height = fieldHeight
    }

    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    reduceMotion = motionQuery.matches
    motionQuery.addEventListener('change', onMotionChange)
    document.addEventListener('visibilitychange', onVisibilityChange)

    pointerTarget = options.pointerTarget?.value ?? canvas
    pointerTarget.addEventListener('pointermove', onPointerMove)
    pointerTarget.addEventListener('pointerdown', onPointerDown)
    pointerTarget.addEventListener('pointerup', onPointerUp)
    pointerTarget.addEventListener('pointercancel', onPointerUp)
    pointerTarget.addEventListener('pointerleave', onPointerLeave)

    initParticles()
    renderOnce()
    start()
  })

  onBeforeUnmount(() => {
    stop()
    resizeObserver?.disconnect()
    resizeObserver = null
    motionQuery?.removeEventListener('change', onMotionChange)
    document.removeEventListener('visibilitychange', onVisibilityChange)

    pointerTarget?.removeEventListener('pointermove', onPointerMove)
    pointerTarget?.removeEventListener('pointerdown', onPointerDown)
    pointerTarget?.removeEventListener('pointerup', onPointerUp)
    pointerTarget?.removeEventListener('pointercancel', onPointerUp)
    pointerTarget?.removeEventListener('pointerleave', onPointerLeave)
    pointerTarget = null
  })

  watch(theme, onThemeChange)

  watch([options.count, options.seed], () => {
    initParticles()
    if (frame === 0) renderOnce()
  })

  watch(
    () => options.active?.value ?? true,
    (active) => {
      if (active) {
        start()
      } else {
        stop()
        pointer = null
      }
    },
  )

  return { stats }
}
