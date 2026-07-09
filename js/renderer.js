// ===== renderer.js — WebGL1 渲染器 =====

const R = {
  gl: null, canvas: null,
  progMain: null, progSky: null, progStar: null, progFlat: null,
  atlasTex: null, cloudTex: null,
  quadIB: null, maxQuads: 0, ibType: 0,
  dynVBO: null,       // 动态四边形（日月/云/粒子）
  starVBO: null, starCount: 0,
  lineVBO: null,
  crackMeshes: {},
  itemMeshCache: new Map(),
  proj: M4.create(), view: M4.create(), viewRot: M4.create(),
  invVP: M4.create(), planes: new Float32Array(24),
  tmpM: M4.create(), tmpM2: M4.create(),
  camPos: [0, 0, 0],
  onShot: null,
  drawnChunks: 0,

  // ---------- 初始化 ----------
  init(canvas) {
    R.canvas = canvas;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) throw new Error('无法创建 WebGL 上下文');
    R.gl = gl;

    const compile = (vsSrc, fsSrc) => {
      const mk = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
          throw new Error('着色器编译失败: ' + gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS))
        throw new Error('着色器链接失败: ' + gl.getProgramInfoLog(p));
      const uniforms = {};
      const nU = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nU; i++) {
        const info = gl.getActiveUniform(p, i);
        uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name);
      }
      const attribs = {};
      const nA = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < nA; i++) {
        const info = gl.getActiveAttrib(p, i);
        attribs[info.name] = gl.getAttribLocation(p, info.name);
      }
      return { prog: p, u: uniforms, a: attribs };
    };

    // 主着色器（方块/实体/粒子/云/日月）
    R.progMain = compile(`
      attribute vec3 aPos; attribute vec2 aUV; attribute vec3 aLight;
      uniform mat4 uProj, uView, uModel;
      varying vec2 vUV; varying vec3 vLight; varying float vDist;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vec4 vp = uView * wp;
        gl_Position = uProj * vp;
        vUV = aUV; vLight = aLight; vDist = length(vp.xyz);
      }`, `
      precision mediump float;
      varying vec2 vUV; varying vec3 vLight; varying float vDist;
      uniform sampler2D uTex;
      uniform float uSun;
      uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
      uniform vec4 uTint; uniform vec2 uUniLight;
      void main() {
        vec4 tex = texture2D(uTex, vUV) * uTint;
        if (tex.a < 0.06) discard;
        float sky = vLight.x, blk = vLight.y, ao = vLight.z;
        if (uUniLight.x >= 0.0) { sky = uUniLight.x; blk = uUniLight.y; ao = 1.0; }
        float l = max(blk, sky * uSun) / 15.0;
        float b = 0.06 + 0.94 * pow(l, 1.5);
        vec3 col = tex.rgb * b * ao;
        float fog = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, tex.a);
      }`);

    // 天空渐变
    R.progSky = compile(`
      attribute vec2 aPos;
      uniform mat4 uInvVP;
      varying vec3 vDir;
      void main() {
        vec4 nearP = uInvVP * vec4(aPos, -1.0, 1.0);
        vec4 farP = uInvVP * vec4(aPos, 1.0, 1.0);
        vDir = farP.xyz / farP.w - nearP.xyz / nearP.w;
        gl_Position = vec4(aPos, 0.99999, 1.0);
      }`, `
      precision mediump float;
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon;
      void main() {
        float e = normalize(vDir).y;
        vec3 col = mix(uHorizon, uTop, smoothstep(0.02, 0.42, e));
        col = mix(col, uHorizon * vec3(0.6, 0.64, 0.68), clamp(-e * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`);

    // 星空（点精灵）
    R.progStar = compile(`
      attribute vec3 aPos;
      uniform mat4 uMVP;
      void main() { gl_Position = uMVP * vec4(aPos, 1.0); gl_PointSize = 2.0; }`, `
      precision mediump float;
      uniform float uAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        if (dot(d, d) > 0.25) discard;
        gl_FragColor = vec4(0.92, 0.94, 1.0, uAlpha);
      }`);

    // 纯色线框/几何
    R.progFlat = compile(`
      attribute vec3 aPos;
      uniform mat4 uProj, uView, uModel;
      void main() { gl_Position = uProj * uView * uModel * vec4(aPos, 1.0); }`, `
      precision mediump float;
      uniform vec4 uColor;
      void main() { gl_FragColor = uColor; }`);

    // 纹理
    R.atlasTex = R._makeTexture(Tex.canvas);
    R.cloudTex = R._makeTexture(Tex.cloudCanvas, true);

    // 共享四边形索引缓冲
    const uintExt = gl.getExtension('OES_element_index_uint');
    R.maxQuads = uintExt ? 120000 : 16380;
    R.ibType = uintExt ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    const idx = uintExt ? new Uint32Array(R.maxQuads * 6) : new Uint16Array(R.maxQuads * 6);
    for (let q = 0; q < R.maxQuads; q++) {
      const v = q * 4, o = q * 6;
      idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
      idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    }
    R.quadIB = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.quadIB);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    // 动态缓冲
    R.dynVBO = gl.createBuffer();

    // 星星
    const srand = U.mulberry32(777);
    const stars = [];
    for (let i = 0; i < 400; i++) {
      const t = srand() * Math.PI * 2, p = Math.acos(srand() * 2 - 1);
      stars.push(400 * Math.sin(p) * Math.cos(t), 400 * Math.cos(p), 400 * Math.sin(p) * Math.sin(t));
    }
    R.starVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, R.starVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(stars), gl.STATIC_DRAW);
    R.starCount = 400;

    // 线框立方体
    const e = 0.002, s0 = -e, s1 = 1 + e;
    const L = [];
    const corners = [[s0, s0, s0], [s1, s0, s0], [s1, s0, s1], [s0, s0, s1], [s0, s1, s0], [s1, s1, s0], [s1, s1, s1], [s0, s1, s1]];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (const [a, b] of edges) L.push(...corners[a], ...corners[b]);
    R.lineVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, R.lineVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.STATIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    R.resize();
  },

  _makeTexture(source, repeat) {
    const gl = R.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return t;
  },

  resize() {
    const c = R.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    c.width = Math.floor(c.clientWidth * dpr) || window.innerWidth;
    c.height = Math.floor(c.clientHeight * dpr) || window.innerHeight;
    R.gl.viewport(0, 0, c.width, c.height);
  },

  // ---------- 区块网格 ----------
  uploadChunk(chunk, data) {
    const gl = R.gl;
    if (!chunk.mesh) chunk.mesh = { vboO: null, nO: 0, vboW: null, nW: 0 };
    const m = chunk.mesh;
    const upload = (arr, vboKey, nKey) => {
      const quads = Math.min(arr.length / 32, R.maxQuads);
      if (quads === 0) {
        if (m[vboKey]) { gl.deleteBuffer(m[vboKey]); m[vboKey] = null; }
        m[nKey] = 0;
        return;
      }
      if (!m[vboKey]) m[vboKey] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, m[vboKey]);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      m[nKey] = quads;
    };
    upload(data.opaque, 'vboO', 'nO');
    upload(data.water, 'vboW', 'nW');
  },

  disposeChunk(chunk) {
    if (!chunk.mesh) return;
    const gl = R.gl;
    if (chunk.mesh.vboO) gl.deleteBuffer(chunk.mesh.vboO);
    if (chunk.mesh.vboW) gl.deleteBuffer(chunk.mesh.vboW);
    chunk.mesh = null;
  },

  buildMesh(f32) {
    const gl = R.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STATIC_DRAW);
    return { vbo, n: f32.length / 32 };
  },
  freeMesh(mesh) { if (mesh && mesh.vbo) R.gl.deleteBuffer(mesh.vbo); },

  // 立方体网格（实体/手持/掉落物用），sx/sy/sz 尺寸，ox/oy/oz 偏移，tiles=6面贴图
  makeBoxMesh(sx, sy, sz, ox, oy, oz, tiles) {
    const arr = [];
    const t6 = Array.isArray(tiles) ? tiles : [tiles, tiles, tiles, tiles, tiles, tiles];
    for (let f = 0; f < 6; f++) {
      const face = Mesher.FACES[f];
      const uvr = Tex.uv(t6[f]);
      const uvs = Mesher.FACE_UV[f];
      for (let ci = 0; ci < 4; ci++) {
        const cpos = face.corners[ci];
        const [u, v] = uvs[ci];
        arr.push(
          ox + cpos[0] * sx, oy + cpos[1] * sy, oz + cpos[2] * sz,
          uvr[0] + u * (uvr[2] - uvr[0]), uvr[1] + v * (uvr[3] - uvr[1]),
          15, 0, face.shade
        );
      }
    }
    return new Float32Array(arr);
  },

  // 平面物品卡片网格（双面）
  makeItemMesh(tileIdx) {
    const [u0, v0, u1, v1] = Tex.uv(tileIdx);
    const arr = [];
    const quad = (x0, z, x1, rev) => {
      const pts = [
        [x0, 1, z, u0, v0], [x1, 1, z, u1, v0], [x1, 0, z, u1, v1], [x0, 0, z, u0, v1],
      ];
      if (rev) pts.reverse();
      for (const p of pts) arr.push(p[0], p[1], p[2], p[3], p[4], 15, 0, 1);
    };
    quad(0, 0.5, 1, false);
    quad(0, 0.5, 1, true);
    return new Float32Array(arr);
  },

  // 获取（并缓存）物品的 3D 网格
  itemMesh(id) {
    let mesh = R.itemMeshCache.get(id);
    if (mesh) return mesh;
    let f32;
    if (It.isBlock(id)) {
      const def = BLOCKS[id];
      if (def.cross) f32 = R.makeItemMesh(def.tex6[0]);
      else f32 = R.makeBoxMesh(1, 1, 1, 0, 0, 0, def.tex6);
    } else {
      f32 = R.makeItemMesh(ITEMS[id].tile);
    }
    mesh = R.buildMesh(f32);
    R.itemMeshCache.set(id, mesh);
    return mesh;
  },

  crackMesh(stage) {
    let m = R.crackMeshes[stage];
    if (!m) {
      const e = 0.004;
      m = R.buildMesh(R.makeBoxMesh(1 + e * 2, 1 + e * 2, 1 + e * 2, -e, -e, -e, TILE.CRACK0 + stage));
      R.crackMeshes[stage] = m;
    }
    return m;
  },

  // ---------- 绑定顶点属性 ----------
  _bindMainAttribs(vbo) {
    const gl = R.gl, a = R.progMain.a;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(a.aPos);
    gl.enableVertexAttribArray(a.aUV);
    gl.enableVertexAttribArray(a.aLight);
    gl.vertexAttribPointer(a.aPos, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(a.aUV, 2, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(a.aLight, 3, gl.FLOAT, false, 32, 20);
  },

  _drawQuads(n) {
    const gl = R.gl;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.quadIB);
    gl.drawElements(gl.TRIANGLES, Math.min(n, R.maxQuads) * 6, R.ibType, 0);
  },

  // 绘制一个网格（主着色器已激活）
  drawMesh(mesh, model, opts = {}) {
    const gl = R.gl, u = R.progMain.u;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform2f(u.uUniLight, opts.uniSky !== undefined ? opts.uniSky : -1, opts.uniBlk || 0);
    const t = opts.tint || [1, 1, 1, 1];
    gl.uniform4f(u.uTint, t[0], t[1], t[2], t[3]);
    R._bindMainAttribs(mesh.vbo);
    R._drawQuads(mesh.n);
  },

  // 动态四边形数据直绘
  drawDynamic(f32, model, opts = {}) {
    if (f32.length === 0) return;
    const gl = R.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, R.dynVBO);
    gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STREAM_DRAW);
    R.drawMesh({ vbo: R.dynVBO, n: f32.length / 32 }, model || R.IDENT, opts);
  },

  IDENT: M4.create(),

  // ---------- 每帧渲染 ----------
  frame(G) {
    const gl = R.gl;
    const p = G.player, world = G.world, S = G.settings;
    const t = G.timeInfo; // {sun, top, horizon, fogColor, angle, night}

    // 相机
    const eyeY = p.eyeY() + p.bobOffset();
    R.camPos[0] = p.x; R.camPos[1] = eyeY; R.camPos[2] = p.z;
    const aspect = R.canvas.width / R.canvas.height;
    const fov = (S.fov + p.fovKick) * Math.PI / 180;
    M4.perspective(R.proj, fov, aspect, 0.08, 800);
    M4.identity(R.view);
    M4.rotateX(R.view, R.view, p.pitch);
    M4.rotateY(R.view, R.view, p.yaw);
    M4.identity(R.viewRot);
    M4.rotateX(R.viewRot, R.viewRot, p.pitch);
    M4.rotateY(R.viewRot, R.viewRot, p.yaw);
    M4.translate(R.view, R.view, -p.x, -eyeY, -p.z);
    M4.multiply(R.tmpM, R.proj, R.view);
    M4.frustumPlanes(R.planes, R.tmpM);

    const underwater = p.headInWater;
    const fogColor = underwater ? [0.06, 0.18, 0.42] : t.fogColor;
    const viewDist = S.renderDist * CHUNK;
    const fogNear = underwater ? 1 : viewDist * 0.7;
    const fogFar = underwater ? 14 : viewDist * 0.98;

    gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ---- 天空 ----
    if (!underwater) {
      M4.multiply(R.tmpM, R.proj, R.viewRot);
      if (M4.invert(R.invVP, R.tmpM)) {
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(R.progSky.prog);
        gl.uniformMatrix4fv(R.progSky.u.uInvVP, false, R.invVP);
        gl.uniform3f(R.progSky.u.uTop, t.top[0], t.top[1], t.top[2]);
        gl.uniform3f(R.progSky.u.uHorizon, t.horizon[0], t.horizon[1], t.horizon[2]);
        const skyA = R.progSky.a.aPos;
        gl.bindBuffer(gl.ARRAY_BUFFER, R.dynVBO);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STREAM_DRAW);
        gl.enableVertexAttribArray(skyA);
        gl.vertexAttribPointer(skyA, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // 星星
        if (t.night > 0.02) {
          gl.enable(gl.BLEND);
          gl.useProgram(R.progStar.prog);
          M4.identity(R.tmpM2);
          M4.rotateZ(R.tmpM2, R.tmpM2, t.angle);
          M4.multiply(R.tmpM2, R.viewRot, R.tmpM2);
          M4.multiply(R.tmpM2, R.proj, R.tmpM2);
          gl.uniformMatrix4fv(R.progStar.u.uMVP, false, R.tmpM2);
          gl.uniform1f(R.progStar.u.uAlpha, t.night * 0.9);
          const sa = R.progStar.a.aPos;
          gl.bindBuffer(gl.ARRAY_BUFFER, R.starVBO);
          gl.enableVertexAttribArray(sa);
          gl.vertexAttribPointer(sa, 3, gl.FLOAT, false, 0, 0);
          gl.drawArrays(gl.POINTS, 0, R.starCount);
          gl.disable(gl.BLEND);
        }
      }
    }

    // ---- 主着色器公共状态 ----
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(R.progMain.prog);
    const u = R.progMain.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, R.atlasTex);
    gl.uniform1i(u.uTex, 0);
    gl.uniformMatrix4fv(u.uProj, false, R.proj);
    gl.uniformMatrix4fv(u.uView, false, R.view);
    gl.uniform1f(u.uSun, t.sun);
    gl.uniform3f(u.uFogColor, fogColor[0], fogColor[1], fogColor[2]);
    gl.uniform1f(u.uFogNear, fogNear);
    gl.uniform1f(u.uFogFar, fogFar);

    // ---- 日月（无雾）----
    if (!underwater) {
      gl.uniform1f(u.uFogNear, 9000); gl.uniform1f(u.uFogFar, 9001);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      const drawSkyQuad = (tile, ang, size) => {
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const cx2 = p.x + dx * 420, cy2 = eyeY + dy * 420, cz2 = p.z;
        const rx = 0, ry = 0, rz = 1;                       // right = z 轴
        const ux = -dy, uy = dx, uz = 0;                    // up 在轨道平面内
        const [u0, v0, u1, v1] = Tex.uv(tile);
        const s = size;
        const q = [
          cx2 - rx * s - ux * s, cy2 - ry * s - uy * s, cz2 - rz * s - uz * s, u0, v1, 15, 0, 1,
          cx2 + rx * s - ux * s, cy2 + ry * s - uy * s, cz2 + rz * s - uz * s, u1, v1, 15, 0, 1,
          cx2 + rx * s + ux * s, cy2 + ry * s + uy * s, cz2 + rz * s + uz * s, u1, v0, 15, 0, 1,
          cx2 - rx * s + ux * s, cy2 - ry * s + uy * s, cz2 - rz * s + uz * s, u0, v0, 15, 0, 1,
        ];
        gl.disable(gl.CULL_FACE);
        R.drawDynamic(new Float32Array(q), R.IDENT, { uniSky: 15, uniBlk: 15 });
        gl.enable(gl.CULL_FACE);
      };
      drawSkyQuad(TILE.SUN, t.angle, 30);
      drawSkyQuad(TILE.MOON, t.angle + Math.PI, 22);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1f(u.uFogNear, fogNear); gl.uniform1f(u.uFogFar, fogFar);
    }

    // ---- 不透明区块 ----
    gl.uniform2f(u.uUniLight, -1, 0);
    gl.uniform4f(u.uTint, 1, 1, 1, 1);
    gl.uniformMatrix4fv(u.uModel, false, R.IDENT);
    const pcx = Math.floor(p.x / CHUNK), pcz = Math.floor(p.z / CHUNK);
    const rd = S.renderDist;
    const waterList = [];
    R.drawnChunks = 0;
    for (const ch of world.chunks.values()) {
      if (!ch.mesh) continue;
      if (Math.max(Math.abs(ch.cx - pcx), Math.abs(ch.cz - pcz)) > rd) continue;
      const bx = ch.cx * CHUNK, bz = ch.cz * CHUNK;
      if (!M4.aabbInFrustum(R.planes, bx, 0, bz, bx + CHUNK, WH, bz + CHUNK)) continue;
      if (ch.mesh.nO > 0) {
        R._bindMainAttribs(ch.mesh.vboO);
        R._drawQuads(ch.mesh.nO);
        R.drawnChunks++;
      }
      if (ch.mesh.nW > 0) {
        const dx = bx + 8 - p.x, dz = bz + 8 - p.z;
        waterList.push([dx * dx + dz * dz, ch]);
      }
    }

    // ---- 实体与生物 ----
    if (typeof Mobs !== 'undefined') Mobs.draw(R, G);
    if (typeof Ent !== 'undefined') Ent.draw(R, G);

    // ---- 云 ----
    if (!underwater) {
      gl.enable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindTexture(gl.TEXTURE_2D, R.cloudTex);
      const cs = 640, cy = 108;
      const drift = (G.worldTime * 0.9) % 768;
      const cuv = (wx, wz) => [(wx + drift) / 768, wz / 768];
      const [ua, va] = cuv(p.x - cs, p.z - cs), [ub, vb] = cuv(p.x + cs, p.z + cs);
      const cq = new Float32Array([
        p.x - cs, cy, p.z - cs, ua, va, 15, 0, 1,
        p.x + cs, cy, p.z - cs, ub, va, 15, 0, 1,
        p.x + cs, cy, p.z + cs, ub, vb, 15, 0, 1,
        p.x - cs, cy, p.z + cs, ua, vb, 15, 0, 1,
      ]);
      R.drawDynamic(cq, R.IDENT, { uniSky: 15, uniBlk: 0, tint: [1, 1, 1, 0.8] });
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, R.atlasTex);
    }

    // ---- 水（半透明，远→近）----
    if (waterList.length) {
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.uniform2f(u.uUniLight, -1, 0);
      gl.uniform4f(u.uTint, 1, 1, 1, 1);
      gl.uniformMatrix4fv(u.uModel, false, R.IDENT);
      waterList.sort((a, b) => b[0] - a[0]);
      for (const [, ch] of waterList) {
        R._bindMainAttribs(ch.mesh.vboW);
        R._drawQuads(ch.mesh.nW);
      }
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // ---- 挖掘裂纹 ----
    const tgt = p.target;
    if (tgt && p.breaking && p.breakProgress > 0.02) {
      const stage = Math.min(9, Math.floor(p.breakProgress * 10));
      gl.enable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -2);
      M4.identity(R.tmpM);
      M4.translate(R.tmpM, R.tmpM, tgt.x, tgt.y, tgt.z);
      const li = world.lightAt(tgt.x, tgt.y, tgt.z);
      R.drawMesh(R.crackMesh(stage), R.tmpM, { uniSky: 15, uniBlk: 15 });
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
    }

    // ---- 选中方块线框 ----
    if (tgt) {
      gl.useProgram(R.progFlat.prog);
      const fu = R.progFlat.u;
      gl.uniformMatrix4fv(fu.uProj, false, R.proj);
      gl.uniformMatrix4fv(fu.uView, false, R.view);
      M4.identity(R.tmpM);
      M4.translate(R.tmpM, R.tmpM, tgt.x, tgt.y, tgt.z);
      gl.uniformMatrix4fv(fu.uModel, false, R.tmpM);
      gl.uniform4f(fu.uColor, 0, 0, 0, 0.75);
      const fa = R.progFlat.a.aPos;
      gl.bindBuffer(gl.ARRAY_BUFFER, R.lineVBO);
      gl.enableVertexAttribArray(fa);
      gl.vertexAttribPointer(fa, 3, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.lineWidth(2);
      gl.drawArrays(gl.LINES, 0, 24);
      gl.disable(gl.BLEND);
    }

    // ---- 手持物品 ----
    R.drawHeld(G);

    if (R.onShot) { const f = R.onShot; R.onShot = null; f(R.canvas.toDataURL('image/png')); }
  },

  drawHeld(G) {
    const gl = R.gl, p = G.player;
    const item = p.heldItem();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(R.progMain.prog);
    const u = R.progMain.u;
    gl.uniformMatrix4fv(u.uView, false, R.IDENT);
    // 光照取眼睛处
    const li = G.world.lightAt(Math.floor(p.x), Math.floor(p.eyeY()), Math.floor(p.z));
    const swing = Math.sin(Math.min(p.swingT, 1) * Math.PI);
    const bob = p.bobPhase ? Math.sin(p.bobPhase) * 0.012 : 0;
    M4.identity(R.tmpM);
    M4.translate(R.tmpM, R.tmpM, 0.52, -0.52 - swing * 0.28 + bob, -0.82);
    M4.rotateY(R.tmpM, R.tmpM, -0.55 - swing * 0.5);
    M4.rotateX(R.tmpM, R.tmpM, swing * 0.9);
    if (item) {
      const isBlk = It.isBlock(item.id);
      const s = isBlk ? 0.34 : 0.42;
      M4.scale(R.tmpM, R.tmpM, s, s, s);
      if (!isBlk) M4.rotateY(R.tmpM, R.tmpM, Math.PI * 0.5 + 0.3);
      R.drawMesh(R.itemMesh(item.id), R.tmpM, { uniSky: li >> 4, uniBlk: li & 15 });
    }
    gl.uniformMatrix4fv(u.uView, false, R.view);
  },
};
