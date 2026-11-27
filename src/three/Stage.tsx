import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import { avatarReady, buildAvatar, resolveWorn, type WornItem } from './avatar'
import { LIGHTS, type LightPreset } from './presets'
import { buildSet, disposeSet, studioEnvironment } from './studio'
import type { BodyParams, Lighting, Outfit, Pose } from '../types'

export type Focus = 'full' | 'face' | 'upper' | 'lower' | 'top' | 'bottom' | 'feet'
export type View = 'front' | 'side' | 'back'

/** Imperative handle for the toolbar: camera shortcuts and a frame grab. */
export interface StageApi {
  reset: () => void
  view: (v: View) => void
  /** JPEG/PNG data URL of the current frame, cropped to aspect w:h; null if the canvas can't be read. */
  capture: (w: number, h: number, type?: 'image/jpeg' | 'image/png') => string | null
}

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Studio environment map (softboxes and strips) for reflections; cached per renderer and kind. */
function Env({ preset }: { preset: LightPreset }) {
  const { gl, scene } = useThree()
  useEffect(() => {
    scene.environment = studioEnvironment(gl, preset.envKind)
    scene.environmentIntensity = preset.env
  }, [gl, scene, preset])
  return null
}

/** The seamless cove and shadow catcher for the current preset. */
function StudioSet({ preset }: { preset: LightPreset }) {
  const set = useMemo(() => buildSet(preset), [preset])
  useEffect(() => () => disposeSet(set), [set])
  return <primitive object={set} />
}

/** Rebuilds the avatar once the avatar files are loaded, keeping the previous one on screen meanwhile. */
function useAvatar(body: BodyParams, pose: Pose, worn: WornItem[]) {
  const [group, setGroup] = useState<THREE.Group | null>(null)
  const key = JSON.stringify([body, pose, worn.map(w => [w.product.id, w.color.name, w.size])])
  useEffect(() => {
    let cancelled = false
    avatarReady().then(() => {
      if (!cancelled) setGroup(buildAvatar(body, pose, worn))
    })
    return () => { cancelled = true }
    // key captures every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return group
}

const FOCUS: Record<Focus, { target: [number, number, number]; cam: [number, number, number] }> = {
  // Full body leaves room for the overlay bars above the head and below the feet.
  full: { target: [0, 0.9, 0], cam: [1.0, 1.15, 4.3] },
  top: { target: [0, 1.2, 0], cam: [0.6, 1.35, 2.25] },
  // close views (the fitting room's Face / Upper body / Lower body buttons); the lower body is shot from behind
  face: { target: [0, 1.6, 0.04], cam: [0.22, 1.62, 0.95] },
  upper: { target: [0, 1.27, 0.04], cam: [0.3, 1.32, 1.15] },
  lower: { target: [0, 0.93, -0.04], cam: [-0.4, 1.0, -1.35] },
  bottom: { target: [0, 0.6, 0], cam: [0.7, 0.85, 2.6] },
  feet: { target: [0, 0.12, 0.05], cam: [0.55, 0.42, 1.05] },
}

const VIEW_ANGLE: Record<View, number> = { front: 0, side: Math.PI / 2, back: Math.PI }

function CameraRig({ focus, height, turntable, apiRef }: { focus: Focus; height: number; turntable: boolean; apiRef?: RefObject<StageApi | null> }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, gl, scene } = useThree()
  // Camera glide: from/to positions and targets, t in 0..1.
  const glide = useRef<{ p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; t: number } | null>(null)

  const home = (f: Focus) => {
    const F = FOCUS[f], k = height / 175
    return {
      pos: new THREE.Vector3(F.cam[0], F.cam[1] * (f === 'feet' ? 1 : k), F.cam[2]),
      target: new THREE.Vector3(F.target[0], F.target[1] * k, F.target[2]),
    }
  }
  const moveTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
    const c = controls.current
    if (!c) return
    if (reducedMotion()) {
      camera.position.copy(pos); c.target.copy(target); c.update(); return
    }
    glide.current = { p0: camera.position.clone(), p1: pos, t0: c.target.clone(), t1: target, t: 0 }
  }

  useEffect(() => {
    const h = home(focus)
    camera.position.copy(h.pos)
    controls.current?.target.copy(h.target)
    controls.current?.update()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, camera, height])

  useFrame((_, dt) => {
    const g = glide.current, c = controls.current
    if (!g || !c) return
    g.t = Math.min(1, g.t + dt / 0.45)
    const e = 1 - Math.pow(1 - g.t, 3)
    camera.position.lerpVectors(g.p0, g.p1, e)
    c.target.lerpVectors(g.t0, g.t1, e)
    c.update()
    if (g.t >= 1) glide.current = null
  })

  useEffect(() => {
    if (!apiRef) return
    apiRef.current = {
      reset: () => { const h = home(focus); moveTo(h.pos, h.target) },
      view: v => {
        const c = controls.current
        if (!c) return
        // Same distance and height as now, swung round to face the avatar from the chosen side.
        const target = c.target.clone()
        const off = camera.position.clone().sub(target)
        const flat = Math.hypot(off.x, off.z)
        const a = VIEW_ANGLE[v]
        moveTo(new THREE.Vector3(target.x + Math.sin(a) * flat, camera.position.y, target.z + Math.cos(a) * flat), target)
      },
      capture: (w, h, type = 'image/jpeg') => {
        try {
          gl.render(scene, camera)
          const src = gl.domElement
          const want = w / h, have = src.width / src.height
          const sw = have > want ? src.height * want : src.width
          const sh = have > want ? src.height : src.width / want
          const out = document.createElement('canvas')
          out.width = w; out.height = h
          const ctx = out.getContext('2d')
          if (!ctx) return null
          ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h)
          return out.toDataURL(type, 0.85)
        } catch (e) {
          console.error('capture failed', e)
          return null
        }
      },
    }
    return () => { apiRef.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiRef, focus, height, camera, gl, scene])

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      minDistance={0.6}
      maxDistance={6.5}
      minPolarAngle={0.25}
      maxPolarAngle={1.62}
      autoRotate={turntable}
      autoRotateSpeed={1.2}
      enableDamping
      onStart={() => { glide.current = null }}
    />
  )
}

export interface StageProps {
  body: BodyParams
  pose: Pose
  lighting: Lighting
  outfit: Outfit
  turntable?: boolean
  focus?: Focus
  className?: string
  apiRef?: RefObject<StageApi | null>
}

/** Applies the preset's exposure and shadow softness to the renderer and key light. */
function Exposure({ value }: { value: number }) {
  const gl = useThree(s => s.gl)
  useEffect(() => { gl.toneMappingExposure = value }, [gl, value])
  return null
}

export function Stage({ body, pose, lighting, outfit, turntable = false, focus = 'full', className, apiRef }: StageProps) {
  const L = LIGHTS[lighting]
  const worn = useMemo(() => resolveWorn(outfit), [outfit])
  const group = useAvatar(body, pose, worn)
  return (
    <div className={className} style={{ background: L.bg }}>
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={[1, 2]}
        camera={{ fov: 30, near: 0.05, far: 40, position: [1.0, 1.15, 4.3] }}
        gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, preserveDrawingBuffer: true }}
      >
        <color attach="background" args={[L.bg]} />
        <Env preset={L} />
        <Exposure value={L.exposure} />
        <directionalLight
          position={L.key.pos} color={L.key.color} intensity={L.key.intensity} castShadow
          shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02}
          shadow-radius={L.shadowRadius}
          shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-1.5} shadow-camera-far={20}
        />
        <directionalLight position={L.fill.pos} color={L.fill.color} intensity={L.fill.intensity} />
        <directionalLight position={L.rim.pos} color={L.rim.color} intensity={L.rim.intensity} />
        <StudioSet preset={L} />
        <ContactShadows position={[0, 0.002, 0]} opacity={L.contact} scale={3} blur={2.4} far={1.2} resolution={512} color={L.dark ? '#000000' : '#2b2620'} />
        {group && <primitive object={group} />}
        <CameraRig focus={focus} height={body.height} turntable={turntable && !reducedMotion()} apiRef={apiRef} />
      </Canvas>
      {!group && <div className="stage-loading" role="status">Dressing your avatar…</div>}
    </div>
  )
}
