(() => {
  const THREE = window.THREE;
  if (!THREE) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const canvas = document.getElementById("field");
  if (!canvas) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: "default",
    });
  } catch {
    return;
  }

  window.__sceneActive = true;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    58,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  camera.position.set(0, 11, 32);
  camera.lookAt(0, 0, 0);

  const universe = new THREE.Group();
  scene.add(universe);

  const count = window.innerWidth >= 720 ? 4200 : 1500;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const radii = new Float32Array(count);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const radius = 1.5 + Math.pow(Math.random(), 0.65) * 28;
    const branch = i % 3;
    const angle = Math.random() * 0.4 + radius * 0.52 + (branch * Math.PI * 2) / 3;
    const scatter = Math.pow(Math.random(), 2) * (0.8 + radius * 0.075);
    const spin = angle + Math.random() * 0.25;

    positions[i * 3] = Math.cos(spin) * radius + Math.cos(angle) * scatter * 0.4;
    positions[i * 3 + 1] = (Math.random() - 0.5) * scatter;
    positions[i * 3 + 2] = Math.sin(spin) * radius + Math.sin(angle) * scatter * 0.4;

    const light = 0.5 + Math.random() * 0.5;
    colors[i * 3] = light;
    colors[i * 3 + 1] = light;
    colors[i * 3 + 2] = light;
    radii[i] = radius;
    seeds[i] = Math.random();
    sizes[i] = 0.7 + Math.random() * 0.6;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aRadius", new THREE.BufferAttribute(radii, 1));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uOpacity: { value: 0.65 },
    },
    vertexShader: `
      attribute vec3 color;
      attribute float aRadius;
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec3 p = position;
        float spin = uTime * (0.22 + 1.1 / (2.0 + aRadius));
        float c = cos(spin);
        float s = sin(spin);
        float px = p.x * c - p.z * s;
        float pz = p.x * s + p.z * c;
        p.x = px;
        p.z = pz;
        p.y += sin(uTime * 0.55 + aSeed * 6.283) * (0.05 + aRadius * 0.004);
        p.x += sin(uTime * 0.4 + aSeed * 6.283) * 0.05;
        p.z += cos(uTime * 0.35 + aSeed * 4.0) * 0.05;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.2 + 46.0 / max(1.0, -mv.z)) * aSize * uPixelRatio;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.12, d) * uOpacity;
        gl_FragColor = vec4(vColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const galaxy = new THREE.Points(geometry, material);
  universe.add(galaxy);

  function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.18, "rgba(255,255,255,0.55)");
    gradient.addColorStop(0.5, "rgba(255,255,255,0.12)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  const texture = glowTexture();
  const core = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  core.scale.set(7, 7, 1);
  universe.add(core);

  const orb = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  orb.scale.set(2.6, 2.6, 1);
  scene.add(orb);

  const pointer = { x: 0, y: 0, active: false };
  let tilt = 0;
  let spin = 0;
  let time = 0;
  let scrollTarget = 0;
  let last = performance.now();
  let lastRender = 0;

  function worldFromScreen(x, y) {
    return new THREE.Vector3(
      (x / window.innerWidth - 0.5) * 20,
      -(y / window.innerHeight - 0.5) * 12,
      0
    );
  }

  function animate(now) {
    if (document.hidden || document.body.classList.contains("cmdk-open")) {
      last = now;
      requestAnimationFrame(animate);
      return;
    }
    if (now - lastRender < 22) {
      requestAnimationFrame(animate);
      return;
    }
    lastRender = now;
    const dt = Math.min(2.5, (now - last) / 16.667);
    last = now;
    time += 0.0035 * dt;
    material.uniforms.uTime.value = time;

    if (pointer.active) {
      orb.position.lerp(worldFromScreen(pointer.x, pointer.y), 0.12 * dt);
      orb.material.opacity = 0.55 + Math.sin(time * 4) * 0.1;
      orb.scale.setScalar(2.6 + Math.sin(time * 3) * 0.25);
    } else {
      orb.material.opacity *= Math.pow(0.94, dt);
    }

    // The galaxy never stops: it always spins horizontally.
    // The pointer only tilts it vertically.
    spin += 0.0024 * dt;
    universe.rotation.y = spin;
    universe.rotation.x += (tilt - universe.rotation.x) * 0.035 * dt;
    universe.rotation.z = 0.16 + Math.sin(time * 0.12) * 0.05;
    core.material.opacity = 0.65 + Math.sin(time * 2) * 0.08;

    camera.position.x += (0 - camera.position.x) * 0.03 * dt;
    camera.position.y += (11 - tilt * 5 - camera.position.y) * 0.03 * dt;
    camera.position.z += (32 - scrollTarget * 14 - camera.position.z) * 0.035 * dt;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

  window.addEventListener(
    "pointermove",
    (event) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.active = true;
      tilt = (event.clientY / window.innerHeight - 0.5) * 0.32;
    },
    { passive: true }
  );

  window.addEventListener(
    "scroll",
    () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      scrollTarget = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    },
    { passive: true }
  );

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  document.addEventListener("visibilitychange", () => {
    last = performance.now();
  });
})();
