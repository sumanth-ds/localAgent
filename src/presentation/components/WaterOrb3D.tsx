import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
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

  float computeWave(vec3 p, float t) {
    float w1 = sin(p.x * 3.1 + t * 1.4) * cos(p.y * 2.7 - t * 1.1) * sin(p.z * 2.9 + t * 0.9);
    float w2 = sin(p.y * 4.8 - t * 2.1 + p.z * 3.2) * 0.45;
    float w3 = cos(p.x * 6.2 + p.z * 5.4 + t * 2.8) * 0.22;
    return (w1 + w2 + w3);
  }

  void main() {
    vec3 pos = position;

    float angle = uSwirl * (pos.y * 1.2 + sin(uTime * 1.5) * 0.25);
    float s = sin(angle);
    float c = cos(angle);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    float wave = computeWave(pos, uTime);
    float amp = (0.045 + uAudio * 0.11) * uTurbulence;
    vec3 displaced = pos + normal * (wave * amp);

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

    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);

    float caustic1 = sin(vWorldPos.x * 5.5 + uTime * 1.6) * cos(vWorldPos.y * 5.2 - uTime * 1.3);
    float caustic2 = sin((vWorldPos.z + vWorldPos.y) * 6.8 + uTime * 2.2);
    float caustics = smoothstep(0.15, 0.95, (caustic1 + caustic2) * 0.5 + 0.5);

    vec3 baseWater = mix(uDeepColor, uCoreColor, clamp(ndotv * 0.75 + vWaveHeight * 0.25 + 0.2, 0.0, 1.0));
    baseWater += uRimColor * caustics * (0.22 + uAudio * 0.28);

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

    float alpha = clamp(0.78 + fresnel * 0.22 + specKey * 0.15, 0.76, 0.99);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const DROPLET_SEEDS = [
  { radius: 1.34, speed: 0.55, phase: 0.0, size: 0.055, yAmp: 0.22 },
  { radius: 1.42, speed: -0.42, phase: 1.4, size: 0.04, yAmp: 0.28 },
  { radius: 1.28, speed: 0.7, phase: 2.7, size: 0.032, yAmp: 0.18 },
  { radius: 1.48, speed: -0.35, phase: 4.1, size: 0.048, yAmp: 0.25 },
  { radius: 1.36, speed: 0.62, phase: 5.2, size: 0.035, yAmp: 0.2 },
];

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
  const rafRef = useRef<number | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const livePropsRef = useRef({
    state,
    audioLevel,
    coreColor,
    deepColor,
    rimColor,
    dropletColor,
  });

  livePropsRef.current = {
    state,
    audioLevel,
    coreColor,
    deepColor,
    rimColor,
    dropletColor,
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const handleContextCreate = (gl: ExpoWebGLRenderingContext) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    cleanupRef.current?.();

    const width = Math.max(1, gl.drawingBufferWidth);
    const height = Math.max(1, gl.drawingBufferHeight);

    const fakeCanvas = {
      width,
      height,
      style: {},
      clientWidth: width,
      clientHeight: height,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };

    const renderer = new THREE.WebGLRenderer({
      canvas: fakeCanvas as unknown as HTMLCanvasElement,
      context: gl as unknown as WebGLRenderingContext,
      alpha: true,
      antialias: true,
    });
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0, 3.25);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
    scene.add(ambientLight);

    const keyLight = new THREE.PointLight(new THREE.Color(livePropsRef.current.rimColor), 1.4);
    keyLight.position.set(-3, 3, 4);
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(new THREE.Color(livePropsRef.current.coreColor), 0.7);
    fillLight.position.set(3, -2, 3);
    scene.add(fillLight);

    const uniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uTurbulence: { value: 1.0 },
      uSwirl: { value: 0.0 },
      uCoreColor: { value: new THREE.Color(livePropsRef.current.coreColor) },
      uDeepColor: { value: new THREE.Color(livePropsRef.current.deepColor) },
      uRimColor: { value: new THREE.Color(livePropsRef.current.rimColor) },
    };

    const orbGeometry = new THREE.IcosahedronGeometry(1, 20);
    const orbMaterial = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
    });
    const orbMesh = new THREE.Mesh(orbGeometry, orbMaterial);
    scene.add(orbMesh);

    const dropletGeometries: THREE.SphereGeometry[] = [];
    const dropletMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(livePropsRef.current.dropletColor),
      emissive: new THREE.Color(livePropsRef.current.rimColor),
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    });

    const dropletMeshes = DROPLET_SEEDS.map((seed) => {
      const geo = new THREE.SphereGeometry(seed.size, 10, 10);
      dropletGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, dropletMaterial);
      scene.add(mesh);
      return mesh;
    });

    let lastTime = Date.now();
    let smoothAudio = 0;
    let disposed = false;

    const renderFrame = () => {
      if (disposed) return;

      const now = Date.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const props = livePropsRef.current;
      const clampedAudio = Math.max(0, Math.min(1, props.audioLevel));
      smoothAudio += (clampedAudio - smoothAudio) * Math.min(1, dt * 10);

      const speedMultiplier =
        props.state === 'processing'
          ? 1.75
          : props.state === 'speaking'
            ? 1.55
            : props.state === 'listening'
              ? 1.3
              : 0.85;

      uniforms.uTime.value += dt * speedMultiplier;
      uniforms.uAudio.value = smoothAudio;

      const targetTurb =
        props.state === 'speaking'
          ? 1.65
          : props.state === 'listening'
            ? 1.35
            : props.state === 'processing'
              ? 1.25
              : 0.85;
      uniforms.uTurbulence.value += (targetTurb - uniforms.uTurbulence.value) * Math.min(1, dt * 6);

      const targetSwirl = props.state === 'processing' ? 0.85 : 0.0;
      uniforms.uSwirl.value += (targetSwirl - uniforms.uSwirl.value) * Math.min(1, dt * 4);

      uniforms.uCoreColor.value.set(props.coreColor);
      uniforms.uDeepColor.value.set(props.deepColor);
      uniforms.uRimColor.value.set(props.rimColor);
      dropletMaterial.color.set(props.dropletColor);
      dropletMaterial.emissive.set(props.rimColor);
      keyLight.color.set(props.rimColor);
      fillLight.color.set(props.coreColor);

      const t = uniforms.uTime.value;
      orbMesh.position.y = Math.sin(t * 1.1) * 0.05;
      orbMesh.rotation.y += dt * (props.state === 'processing' ? 0.9 : 0.22);
      orbMesh.scale.setScalar(1 + smoothAudio * 0.1);

      dropletMeshes.forEach((drop, idx) => {
        const seed = DROPLET_SEEDS[idx];
        const angle = t * seed.speed + seed.phase;
        const r = seed.radius + smoothAudio * 0.14;
        drop.position.set(
          Math.cos(angle) * r,
          Math.sin(angle * 1.4) * seed.yAmp,
          Math.sin(angle) * r * 0.55
        );
      });

      renderer.render(scene, camera);
      gl.endFrameEXP();

      rafRef.current = requestAnimationFrame(renderFrame);
    };

    cleanupRef.current = () => {
      disposed = true;
      orbGeometry.dispose();
      orbMaterial.dispose();
      dropletGeometries.forEach((g) => g.dispose());
      dropletMaterial.dispose();
      renderer.dispose();
    };

    rafRef.current = requestAnimationFrame(renderFrame);
  };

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
      <GLView style={styles.canvas} onContextCreate={handleContextCreate} />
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
