import {Batches, loadReel} from './reel.js';
import {vertex, surface, quad, blur, composite} from './metal.js';

function program(gl, vs, fs) {
  const result = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(result, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(result);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
    const detail = gl.getAttachedShaders(result).map(shader => gl.getShaderInfoLog(shader)).join(' ').trim();
    throw new Error(detail || gl.getProgramInfoLog(result) || 'Could not link the combat shaders');
  }
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(result, gl.ACTIVE_UNIFORMS); i++) {
    const {name} = gl.getActiveUniform(result, i);
    uniforms[name] = gl.getUniformLocation(result, name);
  }
  return {result, uniforms};
}

function buffer(gl, binding, data) {
  const id = gl.createBuffer();
  gl.bindBuffer(binding, id);
  if (data) gl.bufferData(binding, data, gl.STATIC_DRAW);
  return id;
}

// A small, repeating 3D density field. Only the parts of a spell that
// occupy a volume (smoke, plasma, fire) sample along the viewing ray.
function turbulence(gl) {
  const tex = gl.createTexture();
  const field = new Uint8Array(32 * 32 * 32);
  let seed = 0x6e239;
  for (let i = 0; i < field.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    field[i] = seed >>> 24;
  }
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 32, 32, 32, 0, gl.RED, gl.UNSIGNED_BYTE, field);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.activeTexture(gl.TEXTURE0);
}

function target(gl, w, h, depth) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  let z;
  if (depth) {
    z = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, z);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
  }
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('No combat framebuffer');
  return {frame,texture,w,h,dispose() {
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(texture);
    if (z) gl.deleteRenderbuffer(z);
  }};
}

// Reuse one context per stage, including repeated preview clicks. The log
// opens its own on demand so it can be scrubbed during a live turn.
export class CombatFX {
  constructor(redraw) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.className = 'combat-models';
    this.gl = this.canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false});
    if (!this.gl) return;
    this.redraw = redraw;
    this.canvas.addEventListener('webglcontextlost', event => {
      if (this.disposed) return;
      event.preventDefault();
      this.ready = this.drawn = false;
      this.targets = null;
      this.redraw?.();
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      if (this.reel && !this.disposed) this.initialize();
    });
    this.loading = loadReel().then(reel => {
      if (this.disposed) return;
      this.reel = reel;
      if (!this.gl.isContextLost()) this.initialize();
    }, error => this.fail(error));
  }

  initialize() {
    try {
      const {gl, reel} = this;
      this.scene = program(gl, vertex, surface);
      this.filter = program(gl, quad, blur);
      this.combine = program(gl, quad, composite);
      this.batches = new Batches(reel);
      turbulence(gl);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vertices = buffer(gl, gl.ARRAY_BUFFER, reel.vertices);
      this.indices = buffer(gl, gl.ELEMENT_ARRAY_BUFFER, reel.indices);
      gl.vertexAttribPointer(0,3,gl.SHORT,false,10,0);
      gl.vertexAttribPointer(1,3,gl.BYTE,true,10,6);
      gl.vertexAttribPointer(2,1,gl.UNSIGNED_BYTE,false,10,9);
      this.instances = buffer(gl, gl.ARRAY_BUFFER);
      for (let i=0; i<8; i++) {
        gl.enableVertexAttribArray(i);
        if (i < 3) continue;
        gl.vertexAttribPointer(i,4,gl.FLOAT,false,80,(i-3)*16);
        gl.vertexAttribDivisor(i,1);
      }
      gl.bindVertexArray(null);
      this.ready = true;
    } catch (error) {
      return this.fail(error);
    }
    this.redraw?.();
  }

  fail(error) {
    if (this.disposed) return;
    console.warn('3D effects unavailable', error);
    // A framebuffer can fail while the book is printing a panel. Finish that
    // draw before returning its controls to the static state.
    if (this.redraw) queueMicrotask(this.redraw);
    this.dispose();
  }

  resize(width, height) {
    const {gl, canvas} = this;
    const ratio = Math.min(1, Math.sqrt(1860000/(width*height)));
    const w = Math.max(1,Math.round(width*ratio)), h = Math.max(1,Math.round(height*ratio));
    if (this.targets && canvas.width === w && canvas.height === h) return;
    this.targets?.forEach(t => t.dispose());
    canvas.width = w;
    canvas.height = h;
    const blurTarget = () => target(gl, Math.ceil(w/4), Math.ceil(h/4), false);
    this.targets = [target(gl,w,h,true),blurTarget(),blurTarget()];
  }

  clear() {
    if (!this.ready || !this.drawn) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drawn = false;
  }

  draw(move, elapsed, width, height) {
    if (!this.ready || !width || !height) return false;
    try {
      this.batches.sample(move, elapsed, width/height);
      if (!this.batches.count) {
        this.clear();
        return false;
      }
      this.resize(width, height);
      this.render();
      this.drawn = true;
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  render() {
    const {gl, batches, scene, filter, combine, targets: [frame, small, wide]} = this;
    const {width, height, impact, pulse, light, ambient} = batches;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame.frame);
    gl.viewport(0,0,frame.w,frame.h);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(scene.result);
    gl.uniform1i(scene.uniforms.field,2);
    gl.uniform2f(scene.uniforms.view,width,height);
    gl.uniform3f(scene.uniforms.lamp,impact,0,.29);
    gl.uniform1f(scene.uniforms.pulse,pulse);
    gl.uniform1f(scene.uniforms.push,pulse*.124);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    let bright = false;
    for (const batch of batches.groups) {
      if (!batch.size) continue;
      if (!bright && batch.light) {
        bright = true;
        gl.depthMask(false);
        gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_COLOR,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.bufferData(gl.ARRAY_BUFFER,batch.data,gl.STREAM_DRAW,0,batch.size*20);
      gl.drawElementsInstanced(gl.TRIANGLES,batch.count,gl.UNSIGNED_SHORT,batch.start*2,batch.size);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(filter.result);
    gl.viewport(0,0,small.w,small.h);
    gl.activeTexture(gl.TEXTURE0);
    const pass = (from, to, dx, dy, bright) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER,to.frame);
      gl.bindTexture(gl.TEXTURE_2D,from.texture);
      gl.uniform2f(filter.uniforms.stepUV,dx/from.w,dy/from.h);
      gl.uniform1i(filter.uniforms.bright,bright);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
    pass(frame,small,1,.7,1);
    pass(small,wide,1.5,0,0);
    pass(wide,small,0,1.5,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,frame.w,frame.h);
    gl.useProgram(combine.result);
    const u = combine.uniforms;
    gl.bindTexture(gl.TEXTURE_2D,frame.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,small.texture);
    gl.uniform1i(u.bloom,1);
    gl.uniform1f(u.ambient,ambient);
    gl.uniform1f(u.pulse,pulse);
    gl.uniform2f(u.view,width,height);
    gl.uniform3f(u.lamp,impact,0,.29);
    gl.uniform3fv(u.pigment,light);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }

  dispose() {
    if (this.disposed) return;
    this.ready = false;
    this.disposed = true;
    this.redraw = null;
    this.canvas.remove();
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.reel = this.batches = this.targets = null;
  }
}
