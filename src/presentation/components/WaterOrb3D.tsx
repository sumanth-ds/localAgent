import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, useFrame } from '@react-three/fiber/native';
import * as THREE from 'three';

export type WaterOrb3DState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'success'
  | 'error';

export interface WaterOrb3DProps {
  size: number;
  state: WaterOrb3DState;
  audioLevel: number;
  coreColor: string;
  deepColor: string;
  rimColor: string;
  dropletColor: string;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudio;
  uniform float uTurbulence;
  uniform float uSwirl;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPos;
  varying float vWaveHeight;

  // Smooth multi-octave 3D liquid wave displacement
  float computeWave(vec3 p, float t) {
    float w1 = sin(p.x * 3.1 + t * 1.4) * cos(p.y * 2.7 - t * 1.1) * sin(p.z * 2.9 + t * 0.9);
    float w2 = sin(p.y * 4.8 - t * 2.1 + p.z * 3.2) * 0.45;
    float w3 = cos(p.x * 6.2 + p.z * 5.4 + t * 2.8) * 0.22;
    return (w1 + w2 + w3);
  }

  void main() {
    vec3 pos = position;

    // Optional swirl twist during processing/thinking
    float angle = uSwirl * (pos.y * 1.2 + sin(uTime * 1.5) * 0.25);
    float s = sin(angle);
    float c = cos(angle);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    float wave = computeWave(pos, uTime);
    float amp = (0.045 + uAudio * 0.11) * uTurbulence;
    vec3 displaced = pos + normal * (wave * amp);

    // Approximate perturbed normal via finite differences for realistic glossy reflections
    float eps = 0.04;
    vec3 tangent1 = normalize(cross(normal, abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 tangent2 = normalize(cross(normal, tangent1));
    float wA = computeWave(pos + tangent1 * eps, uTime) * amp;
    float wB = computeWave(pos + tangent2 * eps, uTime) * amp;
    vec3 perturbedNormal = normalize(normal - tangent1 * ((wA - wave * amp) / eps) - tangent2 * ((wB - wave * amp) / eps));

    vWaveHeight = wave;
    vNormal = normalize(normalMatrix * perturbedNormal);
    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vViewPosition = -mvPosition.xyz;
    vWorldPos = displaced;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudio;
  uniform vec3 uCoreColor;
  uniform vec3 uDeepColor;
  uniform vec3 uRimColor;

  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPos;
  varying float vWaveHeight;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPosition);

    // Schlick Fresnel for liquid glass rim glow
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);

    // Animated internal water caustics
    float caustic1 = sin(vWorldPos.x * 5.5 + uTime * 1.6) * cos(vWorldPos.y * 5.2 - uTime * 1.3);
    float caustic2 = sin((vWorldPos.z + vWorldPos.y) * 6.8 + uTime * 2.2);
    float caustics = smoothstep(0.15, 0.95, (caustic1 + caustic2) * 0.5 + 0.5);

    // Base translucent turquoise/cyan water gradient
    vec3 baseWater = mix(uDeepColor, uCoreColor, clamp(ndotv * 0.75 + vWaveHeight * 0.25 + 0.2, 0.0, 1.0));
    baseWater += uRimColor * caustics * (0.22 + uAudio * 0.28);

    // Studio key light & fill light specular reflections (glossy liquid surface)
    vec3 keyLightDir = normalize(vec3(-0.6, 0.85, 0.9));
    vec3 halfKey = normalize(keyLightDir + V);
    float specKey = pow(max(dot(N, halfKey), 0.0), 72.0);

    vec3 fillLightDir = normalize(vec3(0.75, -0.55, 0.6));
    vec3 halfFill = normalize(fillLightDir + V);
    float specFill = pow(max(dot(N, halfFill), 0.0), 28.0);

    vec3 finalColor = baseWater;
    finalColor += uRimColor * fresnel * (0.85 + uAudio * 0.35);
    finalColor += vec3(1.0) * specKey * 0.92;
    finalColor += uRimColor * specFill * 0.42;

    // Translucent center, luminous glass rim
    float alpha = clamp(0.78 + fresnel * 0.22 + specKey * 0.15, 0.76, 0.99);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

interface LiquidMeshProps {
  state: WaterOrb3DState;
  audioLevel: number;
  coreColor: string;
  deepColor: string;
  rimColor: string;
  dropletColor: string;
}

const DROPLET_SEEDS = [
  { radius: 1.34, speed: 0.55, phase: 0.0, size: 0.055, yAmp: 0.22 },
  { radius: 1.42, speed: -0.42, phase: 1.4, size: 0.04, yAmp: 0.28 },
  { radius: 1.28, speed: 0.7, phase: 2.7, size: 0.032, yAmp: 0.18 },
  { radius: 1.48, speed: -0.35, phase: 4.1, size: 0.048, yAmp: 0.25 },
  { radius: 1.36, speed: 0.62, phase: 5.2, size: 0.035, yAmp: 0.2 },
];

const LiquidWaterMesh: React.FC<LiquidMeshProps> = ({
  state,
  audioLevel,
  coreColor,
  deepColor,
  rimColor,
  dropletColor,
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const dropletRefs = useRef<Array<THREE.Mesh | null>>([]);
  const smoothAudio = useRef(0);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uTurbulence: { value: 1.0 },
      uSwirl: { value: 0.0 },
      uCoreColor: { value: new THREE.Color(coreColor) },
      uDeepColor: { value: new THREE.Color(deepColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const clampedAudio = Math.max(0, Math.min(1, audioLevel));
    smoothAudio.current += (clampedAudio - smoothAudio.current) * Math.min(1, dt * 10);

    const speedMultiplier =
      state === 'processing'
        ? 1.75
        : state === 'speaking'
          ? 1.55
          : state === 'listening'
            ? 1.3
            : 0.85;

    uniforms.uTime.value += dt * speedMultiplier;
    uniforms.uAudio.value = smoothAudio.current;

    const targetTurb =
      state === 'speaking'
        ? 1.65
        : state === 'listening'
          ? 1.35
          : state === 'processing'
            ? 1.25
            : 0.85;
    uniforms.uTurbulence.value += (targetTurb - uniforms.uTurbulence.value) * Math.min(1, dt * 6);

    const targetSwirl = state === 'processing' ? 0.85 : 0.0;
    uniforms.uSwirl.value += (targetSwirl - uniforms.uSwirl.value) * Math.min(1, dt * 4);

    uniforms.uCoreColor.value.set(coreColor);
    uniforms.uDeepColor.value.set(deepColor);
    uniforms.uRimColor.value.set(rimColor);

    if (meshRef.current) {
      const t = uniforms.uTime.value;
      meshRef.current.position.y = Math.sin(t * 1.1) * 0.05;
      meshRef.current.rotation.y += dt * (state === 'processing' ? 0.9 : 0.22);
      const scalePulse = 1 + smoothAudio.current * 0.1;
      meshRef.current.scale.setScalar(scalePulse);
    }

    dropletRefs.current.forEach((drop, idx) => {
      if (!drop) return;
      const seed = DROPLET_SEEDS[idx];
      const t = uniforms.uTime.value * seed.speed + seed.phase;
      const r = seed.radius + smoothAudio.current * 0.14;
      drop.position.set(
        Math.cos(t) * r,
        Math.sin(t * 1.4) * seed.yAmp,
        Math.sin(t) * r * 0.55
      );
    });
  });

  return (
    <>
      <mesh ref={meshRef}>
        <icosahedronGeometry args={[1, 24]} />
        <shaderMaterial
          vertexShader={WATER_VERTEX_SHADER}
          fragmentShader={WATER_FRAGMENT_SHADER}
          uniforms={uniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {DROPLET_SEEDS.map((seed, index) => (
        <mesh
          key={`droplet-${index}`}
          ref={(el) => {
            dropletRefs.current[index] = el;
          }}
        >
          <sphereGeometry args={[seed.size, 12, 12]} />
          <meshStandardMaterial
            color={dropletColor}
            emissive={rimColor}
            emissiveIntensity={0.55}
            roughness={0.1}
            metalness={0.1}
            transparent
            opacity={0.78}
          />
        </mesh>
      ))}
    </>
  );
};

export const WaterOrb3D: React.FC<WaterOrb3DProps> = ({
  size,
  state,
  audioLevel,
  coreColor,
  deepColor,
  rimColor,
  dropletColor,
}) => {
  const canvasSize = size * 1.38;

  return (
    <View
      style={[
        styles.container,
        {
          width: canvasSize,
          height: canvasSize,
        },
      ]}
      pointerEvents="none"
    >
      <Canvas
        camera={{ position: [0, 0, 3.25], fov: 42 }}
        gl={{ alpha: true, antialias: true }}
        style={styles.canvas}
      >
        <ambientLight intensity={0.75} />
        <pointLight position={[-3, 3, 4]} intensity={1.4} color={rimColor} />
        <pointLight position={[3, -2, 3]} intensity={0.7} color={coreColor} />
        <LiquidWaterMesh
          state={state}
          audioLevel={audioLevel}
          coreColor={coreColor}
          deepColor={deepColor}
          rimColor={rimColor}
          dropletColor={dropletColor}
        />
      </Canvas>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
});
