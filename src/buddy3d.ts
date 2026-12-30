import {
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhongMaterial,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// A small articulated model for the public mascot. Render only during interaction.
export function buddy3D(canvas: HTMLCanvasElement, context: WebGL2RenderingContext, host: HTMLElement) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  const scene = new Scene()
  const camera = new OrthographicCamera(-3.4, 3.4, 2.55, -2.55, 0.1, 30)
  camera.position.z = 10
  const body = new Group()
  scene.add(body)
  function sun(x: number, y: number, z: number, power: number, color = 0xffffff) {
    const light = new DirectionalLight(color, power)
    light.position.set(x, y, z)
    scene.add(light)
  }
  scene.add(new HemisphereLight(0xfffaff, 0xffcd9c, 1.44))
  sun(-4, 6, 4, 1.94, 0xfff9e8)
  sun(4, 3, 3, 1.06)
  sun(-3, 4, -3, 2.6, 0xfff2cb)
  const plastic = (color: number, shine = 50) =>
    new MeshPhongMaterial({ color, shininess: shine, specular: 0x463831 })
  const yellow = plastic(0xffb205),
    golden = plastic(0xff9902),
    navy = plastic(0x1a274d, 36)
  const ivory = plastic(0xf9e3c1),
    base = plastic(0xc79b6d),
    shade = plastic(0x663407),
    orange = plastic(0xff7412)
  function part(
    parent: Group | Scene,
    geometry: BufferGeometry,
    material: Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  function box(
    parent: Group | Scene,
    material: Material,
    w: number,
    h: number,
    d: number,
    r: number,
    x: number,
    y: number,
    z: number,
  ) {
    return part(parent, new RoundedBoxGeometry(w, h, d, r > 0.2 ? 5 : 2, r), material, x, y, z)
  }
  function group(parent: Group | Scene, x: number, y: number, z: number) {
    const g = new Group()
    parent.add(g)
    g.position.set(x, y, z)
    return g
  }
  function cord(parent: Group | Scene, mat: Material, r: number, pts: number[][]) {
    const curve = new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z)))
    part(parent, new TubeGeometry(curve, 40, r, 12, false), mat, 0, 0, 0)
    for (const p of [curve.getPoint(0), curve.getPoint(1)])
      part(parent, new SphereGeometry(r, 12, 10), mat, p.x, p.y, p.z)
  }
  // Cabinet, vents, power buttons and a recessed screen.
  box(body, yellow, 3.02, 2.83, 2.02, 0.46, 0, 0, 0)
  box(body, golden, 2.91, 2.71, 1.16, 0.48, 0, 0.065, 0.48)
  box(body, yellow, 2.9, 2.71, 1.16, 0.48, 0, 0.076, 0.5)
  box(body, plastic(0x221c20), 2.48, 1.83, 0.63, 0.31, 0, 0.305, 0.85)
  for (let i = 0; i < 4; i++) box(body, shade, 0.05, 0.063, 0.76, 0.024, -1.5, 0.37 - i * 0.15, 0)
  for (let i = 0; i < 2; i++) {
    const knob = part(
      body,
      new CylinderGeometry(0.12, 0.134, 0.1, 28),
      i ? orange : ivory,
      -0.86 + i * 0.37,
      -0.773,
      1.103,
    )
    knob.rotation.x = Math.PI / 2
  }
  box(body, shade, 0.69, 0.078, 0.052, 0.026, 0.76, -0.763, 1.08)
  cord(body, ivory, 0.083, [
    [-1.32, -0.41, -0.26],
    [-2.06, -0.69, -0.4],
    [-2.24, -1.24, -0.4],
    [-1.83, -1.42, -0.38],
    [-1.16, -0.95, -0.27],
  ])
  const face = document.createElement('canvas')
  face.width = 512
  face.height = 360
  const ctx = face.getContext('2d')!
  const texture = new CanvasTexture(face)
  texture.colorSpace = SRGBColorSpace
  const glass = new RoundedBoxGeometry(2.33, 1.65, 0.64, 7, 0.31)
  const { uv, position } = glass.attributes
  for (let i = 0; i < position!.count; i++)
    uv!.setXY(i, position!.getX(i) / 2.33 + 0.5, position!.getY(i) / 1.65 + 0.5)
  const monitor = part(body, glass, new MeshBasicMaterial({ map: texture }), 0, 0.31, 1.08)
  monitor.scale.z = 0.43
  function pixels(happy: boolean) {
    const gradient = ctx.createLinearGradient(240, 0, 200, 360)
    gradient.addColorStop(0, '#8793ab')
    gradient.addColorStop(0.13, '#273143')
    gradient.addColorStop(0.45, '#111c2c')
    gradient.addColorStop(1, '#060911')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 512, 360)
    ctx.fillStyle = '#5ffaff'
    ctx.shadowColor = '#00eeff'
    ctx.shadowBlur = 23
    function dot(x: number, y: number) {
      ctx.fillRect(x - 10, y - 10, 21, 21)
    }
    for (const cx of [151, 361]) for (let i = -2; i <= 2; i++) dot(cx + i * 20, 136 + Math.abs(i) * 19)
    for (let i = -2; i <= 2; i++) dot(256 + i * 20, 236 - (Math.abs(i) === 2 ? 18 : 0))
    if (happy) {
      for (const cx of [116, 396]) {
        ctx.fillStyle = '#ff8791'
        ctx.shadowColor = '#ff5e92'
        for (let i = -1; i < 2; i++) dot(cx + i * 20, 211)
      }
      ctx.fillStyle = '#5ffaff'
      ctx.shadowColor = '#00eeff'
      dot(256, 253)
    }
    ctx.shadowBlur = 0
    texture.needsUpdate = true
  }
  pixels(false)
  const keyboard = group(body, 0.04, -1.28, 1.39)
  keyboard.rotation.x = 0.43
  box(keyboard, base, 2.86, 0.19, 0.99, 0.09, 0, -0.06, 0)
  box(keyboard, ivory, 2.86, 0.155, 1, 0.073, 0, 0.01, 0)
  for (let row = 0; row < 3; row++)
    for (let j = 0; j < 10; j++) {
      if (row === 2 && j > 2 && j < 7) continue
      const space = row === 2 && j === 2
      const x = space ? -0.132 : (j - 4.5) * 0.263
      const z = (row - 1) * 0.267
      box(keyboard, base, space ? 1.29 : 0.247, 0.11, 0.241, 0.026, x, 0.108, z)
      box(keyboard, ivory, space ? 1.267 : 0.23, 0.095, 0.226, 0.032, x, 0.15, z)
    }
  const shoes = [-1, 1].map((sign) => {
    const foot = group(body, sign * 0.68, -1.38, 0.05)
    foot.rotation.z = sign * 0.38
    part(foot, new CylinderGeometry(0.29, 0.31, 0.49, 32), golden, 0, -0.12, 0)
    box(foot, ivory, 0.91, 0.24, 0.91, 0.119, 0, -0.25, 0)
    box(foot, yellow, 1.02, 0.62, 1.28, 0.29, 0, -0.48, 0.14)
    box(foot, ivory, 1, 0.46, 1.26, 0.23, 0, -0.61, 0.15)
    for (let i = -2; i <= 2; i++) box(foot, base, 0.59, 0.018, 0.031, 0.009, 0, -0.841, 0.15 + i * 0.156)
    return foot
  })
  const cube = group(scene, 2.47, 0.14, 0.2)
  cube.rotation.set(-0.21, 0.42, -0.25)
  box(cube, navy, 1.13, 1.14, 0.81, 0.205, 0, 0, 0)
  for (const sign of [-1, 1]) {
    cord(cube, yellow, 0.05, [
      [0.245 * sign, 0.18, 0.432],
      [0.4 * sign, 0, 0.432],
      [0.245 * sign, -0.18, 0.432],
    ])
  }
  cord(cube, yellow, 0.05, [
    [-0.09, -0.27, 0.432],
    [0.09, 0.27, 0.432],
  ])
  const star = new Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 0.22 : 0.384
    const x = r * Math.sin(a),
      y = r * Math.cos(a)
    if (i === 0) star.moveTo(x, y)
    else star.lineTo(x, y)
  }
  star.closePath()
  const sparkle = part(
    scene,
    new ExtrudeGeometry(star, { depth: 0.1, bevelThickness: 0.095, bevelSize: 0.079, bevelSegments: 6 }),
    yellow,
    2.03,
    1.88,
    -0.1,
  )
  const ring = part(scene, new TorusGeometry(0.355, 0.15, 20, 38), yellow, -2.43, -1.67, 0.15)
  ring.rotation.set(0.54, 0.45, -0.5)
  cord(scene, ivory, 0.113, [
    [1.8, -1.72, 0],
    [2.01, -1.79, 0],
    [2.3, -1.4, 0],
    [2.63, -1.58, 0],
    [2.91, -1.24, 0],
  ])
  for (let i = -1; i <= 1; i++)
    box(scene, yellow, 0.54, 0.148, 0.14, 0.069, -2.5 + 0.07 * i * i, 0.92 + i * 0.37, 0).rotation.z =
      i * -0.5
  let tx = 0,
    ty = 0,
    x = 0,
    y = 0,
    frame = 0,
    jump = -2000,
    smile = false,
    last = 0
  function draw(now: number) {
    frame = 0
    const smoothing = 1 - Math.exp(-Math.min(50, now - last) / 76)
    last = now
    x += (tx - x) * smoothing
    y += (ty - y) * smoothing
    const phase = Math.min(1, Math.max(0, (now - jump) / 890))
    const bounce = Math.sin(phase * Math.PI) ** 2
    if (smile !== phase < 1) {
      smile = phase < 1
      pixels(smile)
    }
    body.position.set(-0.18, 0.49 + 0.19 * bounce, 0)
    body.rotation.set(
      -0.026 + 0.15 * y - 0.14 * bounce,
      0.37 + 0.32 * x,
      -0.093 + 0.054 * x + 0.15 * bounce,
      'YXZ',
    )
    shoes.forEach((foot, i) => {
      foot.rotation.x = -0.7 + (i === 0 ? -0.12 : 0.12) + bounce * (i === 0 ? 0.35 : -0.31)
    })
    keyboard.rotation.x = 0.51 + 0.08 * bounce
    cube.rotation.y = 0.36 - 0.34 * x
    cube.position.y = 0.11 - 0.18 * y + 0.17 * bounce
    sparkle.rotation.z = -0.32 + 0.12 * x + phase * ((Math.PI * 2) / 5)
    ring.rotation.y = 0.56 + 0.21 * y + 0.6 * bounce
    renderer.render(scene, camera)
    if (Math.abs(x - tx) + Math.abs(y - ty) > 0.002 || phase < 1) wake()
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  const resize = new ResizeObserver(() => {
    if (!host.clientWidth) return
    renderer.setSize(host.clientWidth, host.clientHeight, false)
    wake()
  })
  resize.observe(host)
  return {
    look(dx: number, dy: number) {
      tx = dx
      ty = dy
      wake()
    },
    cheer() {
      jump = performance.now()
      wake()
    },
    dispose() {
      resize.disconnect()
      cancelAnimationFrame(frame)
      const used = new Set<Material>()
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose()
          used.add(o.material)
        }
      })
      used.forEach((m) => m.dispose())
      texture.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
