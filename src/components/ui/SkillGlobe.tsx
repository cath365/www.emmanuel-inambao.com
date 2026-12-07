'use client'

import { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Text, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { SkillCategory } from '@/lib/skills'

// Shipped with the site (public/fonts). The globe used to point at a font file
// that did not exist, which stopped the whole 3D scene from rendering.
const FONT_URL = '/fonts/noto-sans-regular.ttf'

// One colour per skill category, in the order the categories appear in admin.
const PALETTE = ['#60A5FA', '#34D399', '#F472B6', '#FBBF24', '#A78BFA', '#F87171', '#2DD4BF', '#FB923C']

interface GlobeSkill {
  name: string
  color: string
}

/** Fibonacci-sphere position for item `index` of `total`, so labels are spread evenly. */
function spherePoint(index: number, total: number, radius: number) {
  const phi = Math.acos(-1 + (2 * index + 1) / total)
  const theta = Math.sqrt(total * Math.PI) * phi
  return new THREE.Vector3(
    radius * Math.cos(theta) * Math.sin(phi),
    radius * Math.sin(theta) * Math.sin(phi),
    radius * Math.cos(phi)
  )
}

function SkillLabel({ skill, position, fontSize }: { skill: GlobeSkill; position: THREE.Vector3; fontSize: number }) {
  const ref = useRef<THREE.Group>(null)

  useFrame((state) => {
    ref.current?.lookAt(state.camera.position)
  })

  return (
    <group ref={ref} position={position}>
      <Text fontSize={fontSize} color={skill.color} anchorX="center" anchorY="middle" font={FONT_URL}>
        {skill.name}
      </Text>
    </group>
  )
}

function Globe({ skills }: { skills: GlobeSkill[] }) {
  const groupRef = useRef<THREE.Group>(null)
  const radius = 4.2
  // Smaller labels when there are many skills, so they do not overlap.
  const fontSize = skills.length > 45 ? 0.17 : skills.length > 30 ? 0.21 : 0.26

  const positions = useMemo(
    () => skills.map((_, index) => spherePoint(index, skills.length, radius)),
    [skills]
  )

  // Fixed links between neighbouring labels (no randomness, so the globe looks the same on every visit).
  const lines = useMemo(() => {
    const points: THREE.Vector3[] = []
    for (let i = 0; i + 3 < positions.length; i += 2) points.push(positions[i], positions[i + 3])
    return new THREE.BufferGeometry().setFromPoints(points)
  }, [positions])

  useFrame(({ clock }) => {
    if (groupRef.current) {
      groupRef.current.rotation.x = Math.sin(clock.getElapsedTime() * 0.05) * 0.1
    }
  })

  return (
    <group ref={groupRef}>
      <mesh>
        <sphereGeometry args={[radius - 0.4, 32, 32]} />
        <meshBasicMaterial color="#3B82F6" wireframe transparent opacity={0.1} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.5, 32, 32]} />
        <meshBasicMaterial color="#3B82F6" transparent opacity={0.5} />
      </mesh>
      {skills.map((skill, index) => (
        <SkillLabel key={`${skill.name}-${index}`} skill={skill} position={positions[index]} fontSize={fontSize} />
      ))}
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#3B82F6" transparent opacity={0.2} />
      </lineSegments>
    </group>
  )
}

/** Catches a failed 3D scene (no WebGL, font or GPU error) so the section still reads. */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('3D skill globe could not render:', error)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')))
  } catch {
    return false
  }
}

export default function SkillGlobe({ categories }: { categories: SkillCategory[] }) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    setSupported(webglAvailable())
    setReducedMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }, [])

  // The globe shows exactly the skills managed in the admin dashboard.
  const legend = categories
    .filter(category => category.skills.length > 0)
    .map((category, index) => ({ title: category.title, color: PALETTE[index % PALETTE.length], skills: category.skills }))
  const skills: GlobeSkill[] = legend.flatMap(entry => entry.skills.map(skill => ({ name: skill.name, color: entry.color })))

  const fallback = (
    <div className="flex h-full items-center justify-center px-6 text-sm text-[#667384] dark:text-dark-400">
      The 3D view is not available on this device. The full skill list is shown above.
    </div>
  )

  return (
    <div className="w-full">
      <div
        className="h-[420px] w-full cursor-grab active:cursor-grabbing md:h-[560px]"
        role="img"
        aria-label={`Interactive 3D globe of ${skills.length} skills. Drag to rotate.`}
      >
        {supported === false || skills.length === 0 ? (
          fallback
        ) : supported ? (
          <SceneBoundary fallback={fallback}>
            <Canvas camera={{ position: [0, 0, 11], fov: 55 }} dpr={[1, 2]}>
              <Suspense fallback={null}>
                <Globe skills={skills} />
              </Suspense>
              <OrbitControls
                enableZoom={false}
                enablePan={false}
                autoRotate={!reducedMotion}
                autoRotateSpeed={0.6}
                minPolarAngle={Math.PI / 4}
                maxPolarAngle={(Math.PI * 3) / 4}
              />
            </Canvas>
          </SceneBoundary>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-[#7A8491] dark:text-dark-500">Drag to rotate.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        {legend.map(entry => (
          <div key={entry.title} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: entry.color }} aria-hidden="true" />
            <span className="text-gray-600 dark:text-gray-400">{entry.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
