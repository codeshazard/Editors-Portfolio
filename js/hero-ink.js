const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  vec2 position = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = position;
  gl_Position = vec4(position * 2.0 - 1.0, 0., 1.);
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D field, source;
uniform vec2 cell, pointer, impulse;
uniform float dt, decay, aspect, radius, density;
uniform int pass;

vec2 sampleVelocity(vec2 point) {
  vec2 value = texture(field, point).xy / cell;
  if (point.x < 0. || point.x > 1.) value.x = -value.x;
  if (point.y < 0. || point.y > 1.) value.y = -value.y;
  return value;
}

void main() {
  vec2 x = vec2(cell.x, 0.);
  vec2 y = vec2(0., cell.y);
  if (pass == 0) { // Advect velocity or dye through the current velocity field.
    vec2 flow = texture(source, uv).xy;
    color = texture(field, uv - dt * flow) * decay;
  } else if (pass == 1 || pass == 2) { // Inject momentum or dye with a soft splat.
    vec2 offset = (uv - pointer) * vec2(aspect, 1.);
    float weight = exp(-dot(offset, offset) / (radius * radius));
    color = texture(field, uv);
    if (pass == 1) color.xy += impulse * weight;
    else color.x = min(color.x + density * weight, 1.5);
  } else if (pass == 3 || pass == 5) { // Curl or divergence in grid-cell units.
    vec2 left = sampleVelocity(uv - x), right = sampleVelocity(uv + x);
    vec2 down = sampleVelocity(uv - y), up = sampleVelocity(uv + y);
    float value = pass == 3 ? right.y - left.y - up.x + down.x
                            : right.x - left.x + up.y - down.y;
    color = vec4(.5 * value, 0., 0., 1.);
  } else if (pass == 4) { // Vorticity confinement restores small curls lost to advection.
    float curl = texture(source, uv).x;
    vec2 gradient = vec2(
      abs(texture(source, uv + y).x) - abs(texture(source, uv - y).x),
      abs(texture(source, uv - x).x) - abs(texture(source, uv + x).x));
    vec2 force = gradient / (length(gradient) + .001) * curl * 22. * cell;
    vec2 flow = texture(field, uv).xy + dt * force;
    color = vec4(clamp(flow, vec2(-1.6), vec2(1.6)), 0., 1.);
  } else if (pass == 6) { // One Jacobi iteration of the pressure solve.
    float neighbors = texture(field, uv - x).x + texture(field, uv + x).x
                    + texture(field, uv - y).x + texture(field, uv + y).x;
    color = vec4((neighbors - texture(source, uv).x) * .25, 0., 0., 1.);
  } else if (pass == 7) { // Project velocity onto a divergence-free field.
    vec2 gradient = vec2(texture(source, uv + x).x - texture(source, uv - x).x,
                         texture(source, uv + y).x - texture(source, uv - y).x);
    color = vec4(texture(field, uv).xy - .5 * gradient * cell, 0., 1.);
  } else {
    float ink = max(texture(field, uv).x, 0.);
    vec3 amber = vec3(.67, .36, .035);
    vec3 soot = vec3(.13, .075, .028);
    color = vec4(mix(amber, soot, smoothstep(.3, 1.1, ink)),
                 .29 * smoothstep(.015, .95, ink));
  }
}`;

function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const error = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(error);
}

function link(gl) {
  const program = gl.createProgram();
  const shaders = [];
  try {
    shaders.push(compile(gl, gl.VERTEX_SHADER, vertexSource));
    shaders.push(compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
    shaders.forEach((shader) => gl.attachShader(program, shader));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    shaders.forEach((shader) => gl.deleteShader(shader));
  }
}

export function createInk(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: true, premultipliedAlpha: false, antialias: false, depth: false,
    stencil: false, powerPreference: "low-power"
  });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;

  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  const lowQuality = (navigator.hardwareConcurrency || 8) <= 4;
  const samples = [];
  const targets = [];
  let program, uniforms, velocity, dye, pressure, curl, divergence;
  let width, height, aspect, frame = 0, lastFrame = 0, lastInput = 0;
  let active = false;
  let available = false;

  function releaseTargets() {
    for (const target of targets) {
      gl.deleteFramebuffer(target.buffer);
      gl.deleteTexture(target.texture);
    }
    targets.length = 0;
  }

  function target(filter) {
    const result = { texture: gl.createTexture(), buffer: gl.createFramebuffer() };
    targets.push(result);
    gl.bindTexture(gl.TEXTURE_2D, result.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, result.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, result.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("Ink framebuffer unavailable");
    }
    return result;
  }

  function pair(filter) {
    return { read: target(filter), write: target(filter) };
  }

  function clear(output = null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function resize() {
    if (!available) return;
    try {
      releaseTargets();
      const displayWidth = Math.max(canvas.clientWidth, 1);
      const displayHeight = Math.max(canvas.clientHeight, 1);
      aspect = displayWidth / displayHeight;
      const scale = Math.min(devicePixelRatio || 1, 1.35, 1440 / displayWidth, 900 / displayHeight);
      canvas.width = Math.max(1, Math.round(displayWidth * scale));
      canvas.height = Math.max(1, Math.round(displayHeight * scale));
      const shortSide = lowQuality ? 64 : 96;
      const longSide = lowQuality ? 128 : 192;
      const size = Math.min(shortSide, longSide / Math.max(aspect, 1 / aspect));
      width = Math.max(2, Math.round(size * Math.max(1, aspect)));
      height = Math.max(2, Math.round(size * Math.max(1, 1 / aspect)));

      velocity = pair(gl.LINEAR);
      dye = pair(gl.LINEAR);
      pressure = pair(gl.NEAREST);
      curl = target(gl.NEAREST);
      divergence = target(gl.NEAREST);
      gl.useProgram(program);
      gl.uniform2f(uniforms.cell, 1 / width, 1 / height);
      gl.uniform1f(uniforms.aspect, aspect);
      targets.forEach(clear);
      clear();
    } catch {
      available = false;
      releaseTargets();
      clear();
      canvas.hidden = true;
    }
  }

  function setup() {
    if (!gl.getExtension("EXT_color_buffer_float")) return;
    try {
      program = link(gl);
      const names = ["field", "source", "cell", "pointer", "impulse", "dt", "decay", "aspect", "radius", "density", "pass"];
      uniforms = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
      gl.useProgram(program);
      gl.uniform1i(uniforms.field, 0);
      gl.uniform1i(uniforms.source, 1);
      gl.clearColor(0, 0, 0, 0);
      canvas.hidden = false;
      available = true;
      resize();
    } catch {
      available = false;
      canvas.hidden = true;
    }
  }

  function pass(mode, field, output, source) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null);
    gl.viewport(0, 0, output ? width : canvas.width, output ? height : canvas.height);
    gl.uniform1i(uniforms.pass, mode);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, field.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, (source || field).texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function swapPass(mode, field, source) {
    pass(mode, field.read, field.write, source);
    const previous = field.read;
    field.read = field.write;
    field.write = previous;
  }

  function draw(time) {
    frame = 0;
    if (!active || !available) return;
    if (time - lastInput > 2600) {
      targets.forEach(clear);
      clear();
      lastFrame = 0;
      return;
    }
    if (lastFrame && time - lastFrame < (lowQuality ? 30 : 15)) {
      frame = requestAnimationFrame(draw);
      return;
    }

    const dt = lastFrame ? Math.min((time - lastFrame) / 1000, .04) : 1 / 60;
    lastFrame = time;
    gl.uniform1f(uniforms.dt, dt);
    gl.uniform1f(uniforms.decay, Math.exp(-1.55 * dt));
    swapPass(0, velocity, velocity.read);
    for (const sample of samples) {
      const [x, y, dx, dy, strength] = sample;
      gl.uniform2f(uniforms.pointer, x, y);
      gl.uniform2f(uniforms.impulse, dx, dy);
      gl.uniform1f(uniforms.radius, .039);
      swapPass(1, velocity);
      gl.uniform1f(uniforms.radius, .032);
      gl.uniform1f(uniforms.density, strength);
      swapPass(2, dye);
    }
    samples.length = 0;
    pass(3, velocity.read, curl);
    swapPass(4, velocity, curl);
    pass(5, velocity.read, divergence);
    clear(pressure.read);
    for (let i = 0; i < (lowQuality ? 6 : 10); i++) swapPass(6, pressure, divergence);
    swapPass(7, velocity, pressure.read);
    gl.uniform1f(uniforms.decay, Math.exp(-2.65 * dt));
    swapPass(0, dye, velocity.read);
    pass(8, dye.read, null);
    frame = requestAnimationFrame(draw);
  }

  function setActive(value) {
    active = value;
    if (active) return;
    cancelAnimationFrame(frame);
    frame = lastFrame = 0;
    samples.length = 0;
    if (available) {
      targets.forEach(clear);
      clear();
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    available = false;
    cancelAnimationFrame(frame);
    frame = lastFrame = 0;
    samples.length = 0;
    targets.length = 0;
  }, options);
  canvas.addEventListener("webglcontextrestored", setup, options);
  setup();

  return {
    setActive,
    stir(x, y, dx, dy) {
      if (!available || !active) return;
      const speed = Math.hypot(dx * aspect, dy);
      if (speed < .001) return;
      const count = Math.min(4, Math.max(1, Math.ceil(speed / .025)));
      const gain = Math.min(17, .95 / speed);
      for (let point = 1; point <= count; point++) {
        const remaining = 1 - point / count;
        if (samples.length >= 8) samples.shift();
        samples.push([x - dx * remaining, y - dy * remaining,
          dx * gain / count, dy * gain / count, Math.min(.62, .18 + speed * 9) / count]);
      }
      lastInput = performance.now();
      if (!frame) frame = requestAnimationFrame(draw);
    },
    destroy() {
      setActive(false);
      lifetime.abort();
      observer.disconnect();
      releaseTargets();
      gl.deleteProgram(program);
    }
  };
}
