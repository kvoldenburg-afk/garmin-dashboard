/* A real valley. Heights: Copernicus GLO-30. Colour: Sentinel-2, 13 July 2022. Lauterbrunnen, looking south.
   x runs east, z runs south, y is up. One unit is one kilometre. */
import * as THREE from "three";
import { SkyClock } from "./sky";

export async function createWorld(canvas, opt = {}) {
  const T = THREE,
    SPAN = 24.576,
    HALF = SPAN / 2,
    N = 1024,
    phone = opt.phone;
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL2 is needed");
  renderer.autoClear = false;
  renderer.debug.checkShaderErrors = !!opt.debug;
  const load = (src) =>
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error("Could not load " + src));
      i.src = src;
    });
  const step = opt.onStep || (() => {});
  const rest = () => new Promise((r) => setTimeout(r));
  const [hi, gi] = await Promise.all([load("/alps/height.png").then((i) => (step(0.25), i)), load("/alps/ground.jpg").then((i) => (step(0.25), i))]);

  /* ---------------- heights, slopes, shelter ---------------- */
  const cv = document.createElement("canvas");
  cv.width = cv.height = N;
  const cx = cv.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  cx.drawImage(hi, 0, 0);
  const px = cx.getImageData(0, 0, N, N).data,
    H = new Float32Array(N * N),
    F = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    H[i] = ((px[i * 4] * 256 + px[i * 4 + 1]) / 16 + 600) / 1000;
    H[i] = 0.8 + (H[i] - 0.8) * 1.14;
    F[i] = px[i * 4 + 2] / 255;
  }
  const half = T.DataUtils.toHalfFloat,
    cell = SPAN / N;
  const blur = (src, r) => {
    const t = new Float32Array(N * N),
      o = new Float32Array(N * N),
      w = 2 * r + 1;
    for (let y = 0; y < N; y++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[y * N + Math.min(N - 1, Math.max(0, k))];
      for (let x = 0; x < N; x++) {
        t[y * N + x] = s / w;
        s += src[y * N + Math.min(N - 1, x + r + 1)] - src[y * N + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += t[Math.min(N - 1, Math.max(0, k)) * N + x];
      for (let y = 0; y < N; y++) {
        o[y * N + x] = s / w;
        s += t[Math.min(N - 1, y + r + 1) * N + x] - t[Math.max(0, y - r) * N + x];
      }
    }
    return o;
  };
  const b1 = blur(H, 3);
  await rest();
  const b2 = blur(H, 14),
    b3 = blur(H, 46);
  await rest();
  const hT = new Uint16Array(N * N * 4),
    nT = new Uint16Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x,
        l = H[y * N + Math.max(0, x - 1)],
        r = H[y * N + Math.min(N - 1, x + 1)],
        u = H[Math.max(0, y - 1) * N + x],
        d = H[Math.min(N - 1, y + 1) * N + x];
      const gx = (r - l) / (2 * cell),
        gz = (d - u) / (2 * cell),
        ao = Math.min(1, Math.max(0.12, 1 - Math.max(0, b1[i] - H[i]) * 4 - Math.max(0, b2[i] - H[i]) * 1.5 - Math.max(0, b3[i] - H[i]) * 0.55));
      hT[i * 4] = half(H[i] - 2.2);
      hT[i * 4 + 1] = half(F[i]);
      hT[i * 4 + 2] = half(ao);
      hT[i * 4 + 3] = half(Math.hypot(gx, gz));
      nT[i * 4] = half(-gx);
      nT[i * 4 + 1] = half(-gz);
      nT[i * 4 + 2] = half(F[i]);
      nT[i * 4 + 3] = half(ao);
    }
  const ht = (x, z) => {
    const u = Math.min(N - 1.001, Math.max(0, (x + HALF) / cell - 0.5)),
      v = Math.min(N - 1.001, Math.max(0, (z + HALF) / cell - 0.5)),
      a = u | 0,
      b = v | 0,
      s = u - a,
      t = v - b,
      i = b * N + a;
    return (H[i] * (1 - s) + H[i + 1] * s) * (1 - t) + (H[i + N] * (1 - s) + H[i + N + 1] * s) * t;
  };
  const fo = (x, z) => F[Math.min(N - 1, Math.max(0, ((z + HALF) / cell) | 0)) * N + Math.min(N - 1, Math.max(0, ((x + HALF) / cell) | 0))];
  const tex = (data, w, h, o = {}) => {
    const t = new T.DataTexture(data, w, h, o.format || T.RGBAFormat, o.type || T.UnsignedByteType);
    t.minFilter = o.min || T.LinearFilter;
    t.magFilter = T.LinearFilter;
    t.wrapS = t.wrapT = o.wrap || T.ClampToEdgeWrapping;
    t.generateMipmaps = !!o.mip;
    t.anisotropy = o.aniso || 1;
    t.needsUpdate = true;
    return t;
  };
  const hTex = tex(hT, N, N, { type: T.HalfFloatType }),
    nTex = tex(nT, N, N, { type: T.HalfFloatType });
  const gTex = new T.Texture(gi);
  gTex.flipY = false;
  gTex.minFilter = T.LinearMipmapLinearFilter;
  gTex.anisotropy = 8;
  gTex.needsUpdate = true;
  step(0.15);
  await rest();

  /* ---------------- noise ---------------- */
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const NS = 256,
    noise = new Uint8Array(NS * NS * 4);
  {
    const fb = (oct, base) => {
      const o = new Float32Array(NS * NS);
      let amp = 1,
        tot = 0,
        f = base;
      for (let k = 0; k < oct && f <= NS; k++, f *= 2, amp *= 0.52) {
        const g = Float32Array.from({ length: f * f }, rnd);
        tot += amp;
        for (let y = 0; y < NS; y++)
          for (let x = 0; x < NS; x++) {
            const u = (x / NS) * f,
              v = (y / NS) * f,
              a = u | 0,
              b = v | 0;
            let s = u - a,
              t = v - b;
            s = s * s * (3 - 2 * s);
            t = t * t * (3 - 2 * t);
            const c = (a + 1) % f,
              d = (b + 1) % f;
            o[y * NS + x] += amp * ((g[b * f + a] * (1 - s) + g[b * f + c] * s) * (1 - t) + (g[d * f + a] * (1 - s) + g[d * f + c] * s) * t);
          }
      }
      return o.map((v) => v / tot);
    };
    const A = fb(6, 4),
      B = fb(6, 5),
      C = fb(3, 32);
    for (let i = 0; i < NS * NS; i++) {
      noise[i * 4] = A[i] * 255;
      noise[i * 4 + 1] = B[i] * 255;
      noise[i * 4 + 2] = C[i] * 255;
      noise[i * 4 + 3] = rnd() * 255;
    }
  }
  const nz = tex(noise, NS, NS, { wrap: T.RepeatWrapping, mip: true, min: T.LinearMipmapLinearFilter, aniso: 4 });
  const V = 48,
    vol = new Uint8Array(V * V * V * 4);
  {
    const val = (f) => {
      const g = Float32Array.from({ length: f * f * f }, rnd);
      return (x, y, z) => {
        const u = x * f,
          v = y * f,
          w = z * f,
          a = u | 0,
          b = v | 0,
          c = w | 0,
          S = (q) => q * q * (3 - 2 * q),
          s = S(u - a),
          t = S(v - b),
          r = S(w - c),
          A = a % f,
          B = b % f,
          C = c % f,
          A1 = (a + 1) % f,
          B1 = (b + 1) % f,
          C1 = (c + 1) % f,
          G = (i, j, k) => g[(k * f + j) * f + i],
          m = (p, q, e) => p + (q - p) * e;
        return m(
          m(m(G(A, B, C), G(A1, B, C), s), m(G(A, B1, C), G(A1, B1, C), s), t),
          m(m(G(A, B, C1), G(A1, B, C1), s), m(G(A, B1, C1), G(A1, B1, C1), s), t),
          r,
        );
      };
    };
    const wor = (f) => {
      const p = Array.from({ length: f * f * f }, () => [rnd(), rnd(), rnd()]);
      return (x, y, z) => {
        const a = Math.floor(x * f),
          b = Math.floor(y * f),
          c = Math.floor(z * f);
        let m = 9;
        for (let k = -1; k < 2; k++)
          for (let j = -1; j < 2; j++)
            for (let i = -1; i < 2; i++) {
              const q = p[(((c + k + f) % f) * f + ((b + j + f) % f)) * f + ((a + i + f) % f)],
                dx = a + i + q[0] - x * f,
                dy = b + j + q[1] - y * f,
                dz = c + k + q[2] - z * f,
                d = dx * dx + dy * dy + dz * dz;
              if (d < m) m = d;
            }
        return 1 - Math.min(1, Math.sqrt(m));
      };
    };
    const v1 = val(4),
      v2 = val(8),
      v3 = val(16),
      w1 = wor(4),
      w2 = wor(8);
    for (let z = 0, o = 0; z < V; z++) {
      for (let y = 0; y < V; y++)
        for (let x = 0; x < V; x++, o += 4) {
          const a = x / V,
            b = y / V,
            c = z / V,
            w = w1(a, b, c);
          vol[o] = (v1(a, b, c) * 0.42 + v2(a, b, c) * 0.2 + w * 0.38) * 255;
          vol[o + 1] = (w2(a, b, c) * 0.6 + v3(a, b, c) * 0.4) * 255;
          vol[o + 2] = v2(a, b, c) * 255;
          vol[o + 3] = 255;
        }
      if (z % 12 === 11) await rest();
    }
  }
  const vTex = new T.Data3DTexture(vol, V, V, V);
  vTex.format = T.RGBAFormat;
  vTex.minFilter = vTex.magFilter = T.LinearFilter;
  vTex.wrapS = vTex.wrapT = vTex.wrapR = T.RepeatWrapping;
  vTex.needsUpdate = true;
  step(0.15);
  await rest();

  /* ---------------- shared uniforms and shader parts ---------------- */
  const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
    u = (value) => ({ value });
  const U = {
    uH: u(hTex),
    uN: u(nTex),
    uG: u(gTex),
    uNz: u(nz),
    uVol: u(vTex),
    uSh: u(null),
    uT: u(0),
    uCam: u(v3()),
    uL: u(v3(0, 1, 0)),
    uLc: u(v3()),
    uZen: u(v3()),
    uHor: u(v3()),
    uGlow: u(v3()),
    uAmb: u(v3()),
    uSun: u(v3()),
    uMoon: u(v3()),
    uMoonP: u(new T.Vector2(0, 0)),
    uNight: u(0),
    uSnow: u(2.6),
    uFog: u(0.4),
    uCov: u(0.27),
    uStars: u(0),
    uDisc: u(v3()),
  };
  const common = `precision highp float; precision highp sampler3D;
    uniform sampler2D uH,uN,uG,uNz,uSh; uniform sampler3D uVol; uniform float uT,uNight,uSnow,uFog,uCov,uStars; uniform vec3 uCam,uL,uLc,uZen,uHor,uGlow,uAmb,uSun,uMoon,uDisc; uniform vec2 uMoonP;
    const float SPAN=24.576;
    vec2 toUv(vec2 p){return p/SPAN+.5;}
    vec4 cubic(sampler2D s,vec2 uv){ vec2 p=uv*1024.-.5,f=fract(p);p-=f; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3; vec2 a=w0+w1,b=w2+w3; vec2 o0=(p-.5+w1/a+.0)/1024.,o1=(p+1.5+w3/b)/1024.; return (texture(s,vec2(o0.x,o0.y))*a.x+texture(s,vec2(o1.x,o0.y))*b.x)*a.y+(texture(s,vec2(o0.x,o1.y))*a.x+texture(s,vec2(o1.x,o1.y))*b.x)*b.y; }
    float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    vec3 air(vec3 d){ float e=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.62,e),.62)); float m=max(dot(d,uSun),0.); c+=uGlow*(pow(m,5.)*.22+pow(m,38.)*.5)*mix(1.,.35,smoothstep(0.,.5,e)); return c; }
    vec3 haze(vec3 col,vec3 p){ vec3 r=p-uCam; float d=length(r); vec3 dir=r/d; float low=exp(-max(p.y-.7,0.)/.55), thin=exp(-max((p.y+uCam.y)*.5-.8,0.)/2.2); vec3 ext=exp(-d*vec3(.011,.019,.037)*(thin*1.15+.1)); float mist=1.-exp(-uFog*low*smoothstep(.4,7.,d)*2.2*(.55+.9*texture(uNz,p.xz*.12+uT*.0016).r)); vec3 in1=air(normalize(vec3(dir.x,.045,dir.z))); col=col*ext+in1*(1.-ext)*.92; return mix(col,in1*1.02+uLc*.02,mist); }`;
  const mat = (vs, fs, o = {}) =>
    new T.ShaderMaterial({
      uniforms: { ...U, ...(o.u || {}) },
      vertexShader: common + vs,
      fragmentShader: common + fs,
      glslVersion: T.GLSL3,
      depthTest: o.dt ?? true,
      depthWrite: o.dw ?? true,
      transparent: !!o.tr,
      side: o.side ?? T.DoubleSide,
      ...(o.x || {}),
    });
  const quad = new T.BufferGeometry();
  quad.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const fsv = `out vec2 vUv; void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,.99999,1.);}`;
  const cam2 = new T.Camera(),
    pass = (m) => {
      const s = new T.Scene(),
        q = new T.Mesh(quad, m);
      q.frustumCulled = false;
      s.add(q);
      return s;
    };
  const rt = (w, h, o = {}) =>
    new T.WebGLRenderTarget(w, h, {
      type: o.type || T.UnsignedByteType,
      format: T.RGBAFormat,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer: !!o.depth,
      samples: o.samples || 0,
      generateMipmaps: false,
    });
  const draw = (s, target, c = cam2) => {
    renderer.setRenderTarget(target);
    renderer.render(s, c);
  };

  /* light reaching the ground, marched over the heights */
  const shRT = rt(1024, 1024);
  U.uSh.value = shRT.texture;
  const shMat = mat(
      fsv,
      `in vec2 vUv; out vec4 o; void main(){ vec2 p=(vUv-.5)*SPAN; float y=texture(uH,vUv).r+2.2+.006, s=1.; vec3 l=uL; float t=.03; for(int i=0;i<72;i++){ vec3 q=vec3(p.x,y,p.y)+l*t; if(q.y>4.2)break; float h=texture(uH,toUv(q.xz)).r+2.2; s=min(s,.5+.5*(q.y-h)/(t*.022+.004)); if(s<=0.)break; t+=.03+t*.045; } s=clamp(s,0.,1.); o=vec4(s*s*(3.-2.*s),0.,0.,1.); }`,
      { dt: false, dw: false },
    ),
    shScene = pass(shMat);

  /* ---------------- terrain ---------------- */
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(34, 1, 0.02, 80);
  const grid = (na, nr) => {
    const p = new Float32Array(na * nr * 3),
      ix = new Uint32Array((na - 1) * (nr - 1) * 6);
    let o = 0;
    for (let j = 0; j < nr; j++)
      for (let i = 0; i < na; i++) {
        p[o++] = (i / (na - 1)) * 2 - 1;
        p[o++] = j / (nr - 1);
        p[o++] = 0;
      }
    o = 0;
    for (let j = 0; j < nr - 1; j++)
      for (let i = 0; i < na - 1; i++) {
        const a = j * na + i,
          b = a + 1,
          c = a + na,
          d = c + 1;
        ix[o++] = a;
        ix[o++] = c;
        ix[o++] = b;
        ix[o++] = b;
        ix[o++] = c;
        ix[o++] = d;
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.setIndex(new T.BufferAttribute(ix, 1));
    return g;
  };
  const uFan = u(new T.Vector4(0, 0, 0.6, 0));
  const groundFs = `
    float crag(vec3 q){ vec4 v=texture(uVol,q); return 1.-abs(v.r*2.-1.)*1.5+(v.g-.5)*.5; }
    in vec3 vP; out vec4 o;
    void main(){
      vec2 uv=toUv(vP.xz); if(any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))discard;
      float dist=length(vP-uCam); vec4 nn=cubic(uN,uv); float slope=length(nn.xy);
      vec2 w=vP.xz; vec4 n1=texture(uNz,w*1.7),n2=texture(uNz,w*6.3+n1.xy*.1),n3=texture(uNz,vec2(w.x+w.y,vP.y*2.6)*2.1),n4=texture(uNz,w*21.);
      float near=smoothstep(9.,.8,dist);
      float forest=smoothstep(.35,.75,nn.z+(n2.r-.5)*mix(.10,.35,near));
      vec3 sat=texture(uG,uv+(n2.rg-.5)*.0006).rgb; sat*=sat; float lum=dot(sat,vec3(.3,.55,.15));
      float bare=smoothstep(.02,-.02,sat.g-max(sat.r,sat.b)*1.02), rock=smoothstep(.80,1.35,slope+(n1.g-.5)*.8+(n3.r-.5)*.5)*(1.-forest*.5);
      vec3 col=sat; col=mix(col,col*vec3(.92,1.12,.72)*1.15,(1.-bare)*(1.-forest)*(1.-smoothstep(.25,.4,lum)));
      col*=mix(1.,.62+.76*n2.r,.7)*mix(1.,.7+.6*n4.g,near*.8);
      vec3 k0=vec3(n1.r,n1.g,n1.b)*.35; vec3 q1=vP*vec3(1.15,.26,1.15)+.13, q2=vP*vec3(4.3,1.15,4.3)+k0; float c1=crag(q1), c2=crag(q2), fine=smoothstep(11.,3.,dist); const float E=.022;
      vec3 k1=vec3(crag(q1+vec3(E,0.,0.)),crag(q1+vec3(0.,E,0.)),crag(q1+vec3(0.,0.,E)))-c1, k2=vec3(crag(q2+vec3(E,0.,0.)),crag(q2+vec3(0.,E,0.)),crag(q2+vec3(0.,0.,E)))-c2; float cr=c1*.7+c2*.3*fine+.15*(1.-fine);
      rock=smoothstep(.74,1.25,slope+(cr-.55)*.75)*(1.-forest*.55);
      float strata=.5+.5*sin(vP.y*95.+n1.r*9.+n3.g*5.); vec3 stone=mix(vec3(.105,.098,.092),vec3(.33,.305,.275),clamp(cr*.75+.12*strata+(n1.b-.5)*.3,0.,1.)); stone=mix(stone,vec3(.052,.056,.045),smoothstep(.35,.05,c1)*.55); col=mix(col,stone,rock*.93);
      col=mix(col,vec3(.017,.033,.017)*(.55+1.1*n4.r)*(.8+.5*n2.g),forest*.86);
      float ice=smoothstep(.36,.52,lum)*(1.-smoothstep(.85,1.35,slope+(cr-.55)*1.1)), line=uSnow+(n1.r-.5)*.75+(n2.g-.5)*.25;
      float snow=max(ice,smoothstep(-.16,.24,vP.y-line)*(1.-smoothstep(.72,1.15,slope+(cr-.55)*1.25))); snow=max(snow,smoothstep(3.,3.5,vP.y+(n1.g-.5)*.5)*(1.-smoothstep(.85,1.35,slope+(cr-.55)*1.3)));
      snow*=mix(1.,mix(.30,.12+.40*n4.g,near),forest);
      col=mix(col,vec3(.80,.83,.88)*(.92+.12*n2.r),snow);
      vec3 nrm=normalize(vec3(nn.x,1.,nn.y)); float e=.012; float b0=n2.r*.6+n3.r*.5; vec2 g2=vec2(texture(uNz,(w+vec2(e,0.))*6.3+n1.xy*.1).r-n2.r,texture(uNz,(w+vec2(0.,e))*6.3+n1.xy*.1).r-n2.r)/e, g3=vec2(texture(uNz,(w+vec2(e*.3,0.))*21.).r-n4.r,texture(uNz,(w+vec2(0.,e*.3))*21.).r-n4.r)/(e*.3);
      float rough=mix(.022,.06,rock)*(1.-snow*.55); rough=mix(rough,mix(.035,.08,near),forest); nrm=normalize(nrm-vec3(g2.x,0.,g2.y)*rough*1.6-vec3(g3.x,0.,g3.y)*rough*.35*near);
      nrm=normalize(nrm-(k1*1.25*mix(.25,1.25,smoothstep(.3,.7,n1.b))+k2*1.0*fine*mix(.4,1.1,n2.g))*mix(.10,1.,rock)*(1.-snow*.35)); float sh=texture(uSh,uv).r, dl=dot(nrm,uL), ndl=mix(max(dl,0.),smoothstep(-.18,.95,dl)*.92,.55); ndl=mix(ndl,ndl*.75+.12,forest); float ao=nn.w*mix(1.,.55+.6*cr,rock);
      vec3 sky=uAmb*(.45+.55*nrm.y)*ao+uHor*.22*(1.-nrm.y*.6)*ao; vec3 bounce=uLc*.045*ao*(1.+snow*1.6);
      vec3 lit=col*(uLc*ndl*sh+sky+bounce);
      lit+=snow*uLc*sh*pow(max(dot(reflect(-uL,nrm),normalize(uCam-vP)),0.),14.)*.05;
      o=vec4(haze(lit,vP),dist);
    }`;
  const terrMat = mat(
    `uniform vec4 uFan; out vec3 vP; void main(){ float a=position.x*uFan.z+uFan.w, r=.22+23.6*pow(position.y,1.62); vec2 p=uFan.xy+vec2(-sin(a),cos(a))*r; vec2 uv=toUv(p); vec4 h=cubic(uH,uv); float y=h.r+2.2; vec4 n=texture(uNz,p*1.7),m=texture(uNz,p*6.3); float rk=smoothstep(.8,1.8,h.a); y+=rk*((n.g-.5)*.07+(m.r-.5)*.03)+h.g*(m.g-.35)*.016; vP=vec3(p.x,y,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    groundFs,
    { u: { uFan } },
  );
  const terr = new T.Mesh(phone ? grid(380, 620) : grid(760, 760), terrMat);
  terr.frustumCulled = false;
  scene.add(terr);

  /* ---------------- sky, stars, moon ---------------- */
  const uInv = u(new T.Matrix4()),
    uPx = u(0.001);
  const skyMat = mat(
    `uniform mat4 uInv; out vec3 vD; void main(){ vec4 a=uInv*vec4(position.xy,1.,1.); vD=a.xyz/a.w-uCam; gl_Position=vec4(position.xy,1.,1.); }`,
    `uniform float uPx; in vec3 vD; out vec4 o;
    float fbm(vec2 p){return texture(uNz,p).r*.62+texture(uNz,p*2.7+.3).g*.26+texture(uNz,p*7.1).b*.12;}
    void main(){ vec3 d=normalize(vD); vec3 c=air(d); float m=dot(d,uSun);
      if(uStars>.01){ vec2 q=vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.))); for(int k=0;k<2;k++){ float s=k==0?120.:260.; vec2 g=q*s,i=floor(g),f=fract(g)-.5; float h=hash(i+float(k)*17.); vec2 j=(vec2(hash(i+3.1),hash(i+7.7))-.5)*.7; float b=step(k==0?.88:.80,h)*pow(fract(h*91.7),k==0?6.:3.)*(k==0?1.9:.42); float tw=.72+.28*sin(uT*(1.5+4.*fract(h*37.))+h*50.); float r=uPx*s; c+=b*tw*uStars*smoothstep(r*(1.+fract(h*91.7)*.5),0.,length(f-j))*mix(vec3(.72,.82,1.),vec3(1.,.86,.7),fract(h*13.))*smoothstep(.02,.25,d.y); }
        float band=dot(d,normalize(vec3(.62,.35,-.5))); float mw=exp(-band*band*22.)*(.35+1.1*pow(fbm(q*.35),1.6)*2.); mw*=1.-.75*smoothstep(.5,.66,fbm(q*.8+.4))*exp(-band*band*110.); c+=uStars*mw*vec3(.030,.034,.052)*smoothstep(.02,.4,d.y); }
      float mm=dot(d,uMoon); if(uMoon.y>-.1){ vec3 mr=normalize(cross(uMoon,vec3(0.,1.,0.))),mu=cross(mr,uMoon); vec2 q=vec2(dot(d,mr),dot(d,mu))/.0165; float r=length(q); if(mm>0.&&r<1.){ vec3 n=vec3(q,sqrt(1.-r*r)); float pa=uMoonP.x*6.2832; vec3 ls=vec3(sin(pa),0.,-cos(pa)); float li=smoothstep(-.06,.12,dot(n,ls)); float mare=.72+.5*texture(uNz,q*.16+.37).r-.42*smoothstep(.5,.62,texture(uNz,q*.09+.11).g); c=mix(c,vec3(.95,.93,.86)*mare*mix(.8,1.5,uNight)*li+c*(1.-li),smoothstep(1.,.93,r)*mix(.45,1.,uNight)); } c+=uNight*uMoonP.y*vec3(.34,.42,.6)*(.10*pow(max(mm,0.),160.)+.035*pow(max(mm,0.),12.)); }
      c+=uDisc*(smoothstep(.99990,.99995,m)*26.+pow(max(m,0.),900.)*2.2+pow(max(m,0.),7000.)*5.);
      if(d.y>.015){ vec2 p=d.xz/(d.y+.09); vec2 wv=vec2(uT*.0011,uT*.0004); float a=fbm(p*vec2(.055,.085)+wv); float b=fbm(p*vec2(.21,.34)+wv*2.+a*.18); float ci=smoothstep(.54,.90,a*.62+b*.5)*smoothstep(.015,.16,d.y)*.40; float back=pow(max(m,0.),6.); vec3 cc=uLc*(.15+.3*back)+uHor*.45+uAmb*.3; c=mix(c,cc,.8*ci*mix(.85,.5,uNight)); }
      o=vec4(c,200.); }`,
    { dw: false, u: { uInv, uPx } },
  );
  const sky = new T.Mesh(quad, skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  /* ---------------- forest, chalets, lamps ---------------- */
  const eye = opt.eye || { x: -0.32, z: -10.35, up: 0.62, yaw: 0.035, pitch: 0.012 };
  const treeGeo = new T.InstancedBufferGeometry();
  {
    const p = [],
      idx = [],
      sides = 6;
    [
      [0.0, 0.34, 0.62],
      [0.38, 0.23, 1.0],
    ].forEach(([y0, r, y1]) => {
      const b = p.length / 3;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * 6.2832;
        p.push(Math.cos(a) * r, y0, Math.sin(a) * r);
      }
      p.push(0, y1, 0);
      for (let i = 0; i < sides; i++) idx.push(b + i, b + ((i + 1) % sides), b + sides);
    });
    treeGeo.setAttribute("position", new T.BufferAttribute(new Float32Array(p), 3));
    treeGeo.setIndex(idx);
  }
  {
    const max = phone ? 18000 : 76000,
      at = new Float32Array(max * 4),
      ex = new Float32Array(max * 2);
    let n = 0,
      tries = 0;
    const wide = phone ? 0.42 : 0.72,
      far = phone ? 3.6 : 5.2;
    while (n < max && tries++ < max * 14) {
      const r = 0.25 + (far - 0.25) * Math.pow(rnd(), 0.72),
        a = eye.yaw + (rnd() * 2 - 1) * wide,
        x = eye.x - Math.sin(a) * r,
        z = eye.z + Math.cos(a) * r,
        f = fo(x, z);
      if (f < 0.45 || rnd() > f) continue;
      const h = ht(x, z);
      if (h > 1.98) continue;
      at.set([x, h - 0.001, z, (0.009 + rnd() * 0.014) * (1 + r * 0.09)], n * 4);
      ex.set([rnd(), rnd()], n * 2);
      n++;
    }
    treeGeo.setAttribute("aAt", new T.InstancedBufferAttribute(at, 4));
    treeGeo.setAttribute("aEx", new T.InstancedBufferAttribute(ex, 2));
    treeGeo.instanceCount = n;
  }
  const trees = new T.Mesh(
    treeGeo,
    mat(
      `in vec4 aAt; in vec2 aEx; out vec3 vP; out vec3 vN; out vec3 vI; void main(){ float c=cos(aEx.x*6.28),s=sin(aEx.x*6.28); vec3 p=position; p.xz=mat2(c,-s,s,c)*p.xz; vN=normalize(vec3(p.x,.16,p.z)); p.xz*=.62+.4*aEx.y; p*=aAt.w; p.x+=position.y*position.y*aAt.w*.05*sin(uT*1.3+aAt.x*9.+aAt.z*5.); vP=aAt.xyz+p; vI=vec3(position.y,aEx); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `in vec3 vP; in vec3 vN; in vec3 vI; out vec4 o; void main(){ vec2 uv=toUv(vP.xz); vec4 nn=texture(uN,uv); vec3 g=normalize(vec3(nn.x,1.,nn.y)), n=normalize(vN+g*.7); float sh=texture(uSh,uv).r, k=texture(uNz,vP.xz*40.+vP.y*60.).b; vec3 c=mix(vec3(.010,.022,.013),vec3(.030,.044,.018),vI.y*vI.y)*(.5+.9*vI.x)*(.6+.8*k); float sn=smoothstep(-.1,.35,vP.y-uSnow)*smoothstep(.1,.7,n.y+k*.5); c=mix(c,vec3(.55,.60,.68),sn*.40*(.4+.9*k)); vec3 l=c*(uLc*(max(dot(n,uL),0.)*.85+.06)*sh+uAmb*(.35+.5*vI.x)*nn.w+uLc*.03); o=vec4(haze(l,vP),length(vP-uCam)); }`,
    ),
  );
  trees.frustumCulled = false;
  scene.add(trees);

  const towns = [
    [-0.88, -7.75, 0.42, 1.25, 150],
    [-0.72, -8.75, 0.25, 0.8, 50],
    [0.95, -9.0, 0.55, 0.5, 120],
    [-1.25, -5.6, 0.25, 1.2, 40],
    [-2.35, -3.9, 0.35, 0.6, 70],
    [-1.55, -2.7, 0.2, 0.9, 26],
    [0.2, -8.9, 0.5, 0.6, 26],
    [0.45, -7.7, 0.4, 0.7, 70],
    [-1.35, -8.2, 0.3, 0.9, 50],
    [-0.95, -6.3, 0.2, 0.9, 40],
  ];
  const homes = [];
  towns.forEach(([x0, z0, w, l, c]) => {
    let k = 0;
    for (let i = 0; i < c * 30 && k < c; i++) {
      const x = x0 + (rnd() + rnd() - 1) * w,
        z = z0 + (rnd() + rnd() - 1) * l,
        h = ht(x, z),
        s = Math.hypot(ht(x + 0.02, z) - h, ht(x, z + 0.02) - h) / 0.02;
      if (s > 0.42 || fo(x, z) > 0.4) continue;
      if (homes.some((q) => Math.abs(q[0] - x) < 0.032 && Math.abs(q[2] - z) < 0.032)) continue;
      homes.push([x, h, z, rnd()]);
      k++;
    }
  });
  const hg = new T.InstancedBufferGeometry();
  {
    const w = 0.5,
      d = 0.62,
      y = 0.62,
      t = 1.12,
      e = 0.12,
      P = [];
    const q = (a, b, c, g) => P.push(...a, ...b, ...c, ...a, ...c, ...g);
    const tr = (a, b, c) => P.push(...a, ...b, ...c);
    q([-w, 0, -d], [w, 0, -d], [w, y, -d], [-w, y, -d]);
    q([w, 0, d], [-w, 0, d], [-w, y, d], [w, y, d]);
    q([w, 0, -d], [w, 0, d], [w, y, d], [w, y, -d]);
    q([-w, 0, d], [-w, 0, -d], [-w, y, -d], [-w, y, d]);
    tr([-w, y, -d], [w, y, -d], [0, t, -d]);
    tr([w, y, d], [-w, y, d], [0, t, d]);
    q([-w - e, y - 0.1, -d - e], [0, t + 0.04, -d - e], [0, t + 0.04, d + e], [-w - e, y - 0.1, d + e]);
    q([0, t + 0.04, -d - e], [w + e, y - 0.1, -d - e], [w + e, y - 0.1, d + e], [0, t + 0.04, d + e]);
    hg.setAttribute("position", new T.BufferAttribute(new Float32Array(P), 3));
    hg.computeVertexNormals();
  }
  hg.setAttribute("aAt", new T.InstancedBufferAttribute(new Float32Array(homes.flat()), 4));
  hg.instanceCount = homes.length;
  const houses = new T.Mesh(
    hg,
    mat(
      `in vec4 aAt; out vec3 vP; out vec3 vN; out vec3 vQ; out float vR; void main(){ float a=aAt.w*3.1; mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a)); vec3 p=position*(.010+.008*fract(aAt.w*7.)); p.xz=r*p.xz; vN=normal; vN.xz=r*normal.xz; vQ=position; vR=aAt.w; vP=aAt.xyz+p; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      `in vec3 vP; in vec3 vN; in vec3 vQ; in float vR; out vec4 o; void main(){ vec3 n=normalize(vN); if(n.y<0.)n=-n; float roof=step(.3,n.y); vec3 wood=mix(vec3(.10,.052,.026),vec3(.42,.38,.32),step(.62,fract(vR*5.))*step(vQ.y,.45)); vec3 c=mix(wood,mix(vec3(.12,.075,.06),vec3(.09,.085,.085),fract(vR*11.)),roof); c=mix(c,vec3(.75,.78,.82),roof*smoothstep(-.12,.12,vP.y-uSnow)); vec2 uv=toUv(vP.xz); float sh=texture(uSh,uv).r; vec3 l=c*(uLc*max(dot(n,uL),0.)*sh+uAmb*.8+uLc*.05); vec2 g=vec2((vQ.x+vQ.z)*3.+9.,vQ.y*3.2); float pane=(1.-roof)*step(.58,fract(g.x))*step(.5,fract(g.y)); l*=1.-.8*pane; float win=pane*step(.62,fract(sin(dot(floor(g),vec2(12.99,78.23))+vR*91.7)*43758.55)); l+=win*uNight*vec3(1.5,.82,.34); o=vec4(haze(l,vP),length(vP-uCam)); }`,
    ),
  );
  houses.frustumCulled = false;
  scene.add(houses);
  const add = {
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  };
  const lampGeo = new T.BufferGeometry();
  lampGeo.setAttribute("position", new T.BufferAttribute(new Float32Array(homes.flatMap(([x, h, z]) => [x, h + 0.007, z])), 3));
  lampGeo.setAttribute("aR", new T.BufferAttribute(new Float32Array(homes.map((h) => h[3])), 1));
  const uSz = u(900);
  const lamps = new T.Points(
    lampGeo,
    mat(
      `in float aR; uniform float uSz; out float vA; void main(){ vec4 p=viewMatrix*vec4(position,1.); float d=-p.z; gl_Position=projectionMatrix*p; gl_PointSize=clamp(uSz*.030/d,2.5,46.)*(.6+.8*fract(aR*17.)); vA=step(.18,fract(aR*31.))*(.85+.15*sin(uT*2.+aR*90.))*exp(-d*.05); }`,
      `in float vA; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; o=vec4(vec3(1.,.6,.25)*uNight*vA*(exp(-r*r*7.)*.55+smoothstep(.26,.0,r)*2.4)*step(r,1.),0.); }`,
      { tr: true, dw: false, x: add },
    ),
  );
  lamps.frustumCulled = false;
  scene.add(lamps);

  /* Staubbach and its neighbours: find the tallest drop near each point and hang water on it */
  const fallP = [],
    fallU = [],
    fallI = [];
  [
    [-1.24, -7.55, 1],
    [-1.33, -6.35, 0.7],
    [-0.62, -5.35, -0.8],
    [-1.42, -4.9, 0.7],
  ].forEach(([x0, z0, w], k) => {
    let best = null;
    for (let z = z0 - 0.3; z < z0 + 0.3; z += 0.03)
      for (let x = x0 - 0.35; x < x0 + 0.35; x += 0.012) {
        const s = Math.sign(w),
          d = ht(x, z) - ht(x + s * 0.1, z);
        if (!best || d > best.d) best = { d, x, z, s };
      }
    if (!best || best.d < 0.07) return;
    let xa = best.x,
      xb = best.x + best.s * 0.1;
    for (let i = 0; i < 12; i++) {
      if (ht(xa - best.s * 0.012, best.z) - ht(xa, best.z) > 0.011) xa -= best.s * 0.012;
      if (ht(xb, best.z) - ht(xb + best.s * 0.012, best.z) > 0.011) xb += best.s * 0.012;
    }
    const n = 14,
      W = 0.011 * Math.abs(w),
      b = fallP.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = xa + (xb - xa) * (0.25 + 0.75 * Math.pow(t, 0.8)) + best.s * 0.022,
        y0 = ht(xa, best.z),
        y1 = ht(xb, best.z),
        y = y0 + (y1 - y0) * Math.pow(t, 1.15),
        h = Math.max(y, ht(x, best.z) + 0.006),
        ww = W * (0.5 + 1.5 * t);
      fallP.push(x, h, best.z - ww, x, h, best.z + ww);
      fallU.push(0, t, 1, t);
      if (i < n) {
        const q = b + i * 2;
        fallI.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
  });
  const fg = new T.BufferGeometry();
  fg.setAttribute("position", new T.BufferAttribute(new Float32Array(fallP), 3));
  fg.setAttribute("uv", new T.BufferAttribute(new Float32Array(fallU), 2));
  fg.setIndex(fallI);
  const falls = new T.Mesh(
    fg,
    mat(
      `out vec2 vU; out vec3 vP; void main(){ vU=uv; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      `in vec2 vU; in vec3 vP; out vec4 o; void main(){ float t=vU.y; float s=texture(uNz,vec2(vU.x*.18+vP.z,sqrt(t)*.55-uT*.11)).r*.7+texture(uNz,vec2(vU.x*.5,t*1.3-uT*.23)).b*.4; float e=smoothstep(0.,.4,vU.x)*smoothstep(1.,.6,vU.x); float a=e*smoothstep(.3,.75,s)*mix(1.,.5,t)*smoothstep(0.,.03,t); vec3 c=haze(vec3(.8,.84,.9)*(uLc*.22*(.35+.65*texture(uSh,toUv(vP.xz)).r)+uAmb*1.1),vP); o=vec4(c*a,a); }`,
      {
        tr: true,
        dw: false,
        x: {
          blending: T.CustomBlending,
          blendEquation: T.AddEquation,
          blendSrc: T.OneFactor,
          blendDst: T.OneMinusSrcAlphaFactor,
          blendSrcAlpha: T.ZeroFactor,
          blendDstAlpha: T.OneFactor,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -40,
        },
      },
    ),
  );
  falls.frustumCulled = false;
  if (fallI.length) scene.add(falls);
  step(0.1);
  await rest();

  /* ---------------- clouds ---------------- */
  const uS = u(null),
    uC = u(null),
    uJ = u(0),
    uOld = u(null),
    uKeep = u(0);
  let tick = 0;
  const cloudMat = mat(
      `uniform mat4 uInv; out vec3 vD; out vec2 vUv; void main(){ vec4 a=uInv*vec4(position.xy,1.,1.); vD=a.xyz/a.w-uCam; vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,
      `uniform sampler2D uS,uOld; uniform float uJ,uKeep; in vec3 vD; in vec2 vUv; out vec4 o;
    const float LO=2.35,HI=3.45;
    float dens(vec3 p,bool fine){ float h=(p.y-LO)/(HI-LO); if(h<0.||h>1.)return 0.; vec3 q=p*vec3(.115,.21,.115)+vec3(uT*.0011,0.,uT*.0004); float b=texture(uVol,q).r; float cov=mix(.72,.36,uCov); float shape=smoothstep(0.,.18,h)*smoothstep(1.,.38,h); float d=b-cov-(1.-shape)*.34; if(d<=0.)return 0.; if(fine)d-=(texture(uVol,p*vec3(.62,.8,.62)+vec3(uT*.0035,uT*.001,0.)).g-.32)*.17; return clamp(d*4.6,0.,1.); }
    void main(){ vec3 d=normalize(vD); float lim=min(texture(uS,vUv).a,24.); vec3 acc=vec3(0.); float tr=1.;
      float t0=0.,t1=lim; float a=(LO-uCam.y)/d.y,b=(HI-uCam.y)/d.y; if(d.y<=.004&&uCam.y<LO){o=mix(vec4(0.,0.,0.,1.),texture(uOld,vUv),uKeep);return;} t0=max(min(a,b),0.);t1=min(max(a,b),lim);
      if(t1>t0){ const int NS=${phone ? 20 : 34}; float len=t1-t0, st; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uJ); float m=dot(d,uL); float ph=.32+.55*pow(max(dot(d,uSun),0.),9.)+.25*max(-m,0.);
        for(int i=0;i<NS;i++){ float f=(float(i)+j)/float(NS); float t=t0+len*f*(.35+.65*f); st=len*(.35+1.3*f)/float(NS); vec3 p=uCam+d*t; float q=dens(p,true); if(q>.002){ float s=dens(p+uL*.09,false)+dens(p+uL*.24,false)*1.4+dens(p+uL*.5,false)*1.3; float li=exp(-s*1.25)*.86+exp(-s*.3)*.16; float h=(p.y-LO)/(HI-LO); vec3 c=uLc*li*ph*1.15+uAmb*(.62+.55*h)+uHor*.18; c=mix(air(d),c,exp(-t*.055)); float al=1.-exp(-q*st*5.2); acc+=tr*al*c; tr*=1.-al; if(tr<.02)break; } } }
      o=mix(vec4(acc,tr),texture(uOld,vUv),uKeep); }`,
      { dt: false, dw: false, u: { uS, uInv, uJ, uOld, uKeep } },
    ),
    cloudScene = pass(cloudMat);

  /* ---------------- develop the picture ---------------- */
  const uExp = u(1),
    uRes = u(new T.Vector2(1, 1)),
    uCr = u(new T.Vector2(1, 1)),
    uSunS = u(new T.Vector4(0, 0, 0, 0));
  const devMat = mat(
      fsv,
      `uniform sampler2D uS,uC; uniform float uExp; uniform vec2 uCr; uniform vec4 uSunS; in vec2 vUv; out vec4 o;
    vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){ vec2 e=1./uCr; vec4 c=texture(uC,vUv)*.36+(texture(uC,vUv+vec2(e.x,e.y)*.8)+texture(uC,vUv+vec2(-e.x,e.y)*.8)+texture(uC,vUv+vec2(e.x,-e.y)*.8)+texture(uC,vUv-e*.8))*.16; vec3 s=texture(uS,vUv).rgb*c.a+c.rgb;
      if(uSunS.z>0.){ vec2 d=vUv-uSunS.xy; float g=0.; for(int i=1;i<=14;i++){ vec2 q=vUv-d*float(i)/15.; g+=smoothstep(60.,190.,texture(uS,q).a)*texture(uC,q).a*(1.-float(i)/18.); } s+=uGlow*uSunS.z*(g/14.)*exp(-length(d*vec2(uSunS.w,1.))*2.6)*.30; }
      s=aces(s*uExp); s=mix(vec3(dot(s,vec3(.3,.59,.11))),s,1.10); s=pow(s,vec3(1./2.2)); vec2 v=vUv-.5; s*=1.-dot(v,v)*.34; s+=(hash(gl_FragCoord.xy)-.5)/255.; o=vec4(s,1.); }`,
      { dt: false, dw: false, u: { uS, uC, uExp, uCr, uSunS } },
    ),
    devScene = pass(devMat);
  const uI = u(null),
    uDir = u(new T.Vector2()),
    blurMat = mat(
      fsv,
      `uniform sampler2D uI; uniform vec2 uDir; in vec2 vUv; out vec4 o; void main(){ vec3 c=texture(uI,vUv).rgb*.196; c+=(texture(uI,vUv+uDir*1.41).rgb+texture(uI,vUv-uDir*1.41).rgb)*.297; c+=(texture(uI,vUv+uDir*3.29).rgb+texture(uI,vUv-uDir*3.29).rgb)*.0945; c+=(texture(uI,vUv+uDir*5.18).rgb+texture(uI,vUv-uDir*5.18).rgb)*.0104; o=vec4(c,1.); }`,
      { dt: false, dw: false, u: { uI, uDir } },
    ),
    blurScene = pass(blurMat);

  /* ---------------- glass ---------------- */
  const MAXB = 22,
    uB = u(Array.from({ length: MAXB }, () => new T.Vector4())),
    uBx = u(Array.from({ length: MAXB }, () => new T.Vector4())),
    uNb = u(0),
    uP = u(null),
    uBl = u(null),
    uPtr = u(new T.Vector4(-999, -999, 0, 0)),
    uLd = u(new T.Vector2(0, 1)),
    uGo = u(0),
    uNeck = u(12);
  const glassMat = mat(
      fsv,
      `
    #define MB ${MAXB}
    uniform sampler2D uP,uBl; uniform vec4 uB[MB],uBx[MB]; uniform int uNb; uniform vec2 uRes,uLd; uniform vec4 uPtr; uniform float uGo,uNeck; in vec2 vUv; out vec4 o;
    /* uB: centre x, centre y, half width, half height. uBx: radius, strength, tint, press */
    float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
    float field(vec2 p,out vec4 x,out float sz){ float d=1e4,k=uNeck; x=vec4(0.); sz=40.; float w=0.; for(int i=0;i<MB;i++){ if(i>=uNb)break; if(uBx[i].y<.004)continue; vec2 q=p-uB[i].xy; float bd=max(abs(q.x)-uB[i].z,abs(q.y)-uB[i].w); if(bd>60.)continue; float e=box(q,uB[i].zw,uBx[i].x); float h=max(k-abs(d-e),0.)/k; if(e<d){x=uBx[i];sz=min(uB[i].z,uB[i].w);} d=min(d,e)-h*h*k*.25; } return d; }
    float f1(vec2 p){vec4 x;float s;return field(p,x,s);}
    void main(){ vec2 p=vec2(vUv.x,1.-vUv.y)*uRes; vec4 x; float sz; float d=field(p,x,sz); vec3 c=texture(uP,vUv).rgb;
      if(d<34.){ float a=x.y; c*=1.-.20*a*exp(-max(d,0.)*max(d,0.)/260.)*step(0.,d);
        if(d<1.){ vec2 g=vec2(f1(p+vec2(1.,0.))-f1(p-vec2(1.,0.)),f1(p+vec2(0.,1.))-f1(p-vec2(0.,1.))); g=normalize(g+1e-5); float R=clamp(sz*.62,14.,34.), t=clamp(-d/R,0.,1.), lens=pow(1.-t,2.6); float push=lens*(R*1.75)+x.w*7.*(1.-t);
          vec2 off=-g*push/uRes*vec2(1.,-1.); vec3 clear=vec3(texture(uP,vUv+off*1.07).r,texture(uP,vUv+off).g,texture(uP,vUv+off*.93).b), soft=texture(uBl,vUv+off*.6).rgb;
          float fr=mix(.62,.97,x.z)*smoothstep(0.,.55,t); vec3 q=mix(clear,soft,fr);
          float lum=dot(pow(q,vec3(2.2)),vec3(.21,.72,.07)), cap=mix(.150,.075,x.z); float k=min(1.,pow(cap/max(lum,1e-4),1./2.2)); float inner=smoothstep(.02,.5,t); q*=mix(1.,k,inner*mix(.94,1.,x.z)); q=mix(q,q*vec3(.90,.95,1.04),inner*.6); q+=.035*inner*(1.-x.z);
          float ld=dot(g,uLd), rim=smoothstep(1.7,.2,abs(d+.9)); float sp=pow(max(ld,0.),2.)*.95+pow(max(-ld,0.),3.)*.45+.16; q+=rim*sp*mix(vec3(1.),vec3(1.,.96,.9),.5); q+=lens*lens*(.03+.17*max(ld,0.));
          float pd=length(p-uPtr.xy); q+=uPtr.z*(exp(-pd*pd/5200.)*.11+rim*exp(-pd*pd/9000.)*.75); q+=x.w*.10;
          float cover=smoothstep(.7,-.7,d)*a; c=mix(c,clamp(q,0.,1.),cover); } }
      o=vec4(c*uGo,1.); }`,
      { dt: false, dw: false, u: { uP, uBl, uB, uBx, uNb, uRes, uPtr, uLd, uGo, uNeck } },
    ),
    glassScene = pass(glassMat);

  /* ---------------- hour by hour ---------------- */
  const KEY = [
    /* altitude, zenith, horizon, glow, sunlight, sky light, exposure */
    [-18, [0.0035, 0.0065, 0.02], [0.009, 0.015, 0.036], [0, 0, 0], [0, 0, 0], [0.01, 0.015, 0.031], 2.5],
    [-11, [0.0065, 0.013, 0.043], [0.028, 0.034, 0.07], [0.05, 0.03, 0.03], [0, 0, 0], [0.017, 0.025, 0.055], 2.25],
    [-6, [0.02, 0.04, 0.125], [0.23, 0.125, 0.15], [0.52, 0.17, 0.07], [0, 0, 0], [0.05, 0.06, 0.125], 1.8],
    [-2, [0.042, 0.088, 0.25], [0.56, 0.285, 0.205], [1.15, 0.38, 0.1], [0.35, 0.12, 0.05], [0.12, 0.135, 0.24], 1.18],
    [1.5, [0.04, 0.105, 0.31], [0.64, 0.33, 0.17], [1.45, 0.56, 0.13], [3.2, 1.25, 0.42], [0.15, 0.175, 0.31], 0.96],
    [7, [0.034, 0.12, 0.4], [0.37, 0.385, 0.44], [0.9, 0.5, 0.19], [4.5, 2.75, 1.35], [0.15, 0.205, 0.36], 0.9],
    [18, [0.036, 0.135, 0.46], [0.27, 0.44, 0.72], [0.62, 0.54, 0.42], [4.9, 4.15, 3.25], [0.16, 0.25, 0.43], 0.86],
    [60, [0.032, 0.13, 0.46], [0.25, 0.43, 0.72], [0.5, 0.48, 0.42], [5.2, 4.75, 4.1], [0.17, 0.27, 0.45], 0.84],
  ];
  const lerp = (a, b, t) => a + (b - a) * t,
    at = (alt) => {
      let i = 0;
      while (i < KEY.length - 2 && alt > KEY[i + 1][0]) i++;
      const A = KEY[i],
        B = KEY[i + 1],
        t = Math.min(1, Math.max(0, (alt - A[0]) / (B[0] - A[0])));
      return A.map((v, k) => (k === 0 ? alt : Array.isArray(v) ? v.map((q, j) => lerp(q, B[k][j], t)) : lerp(v, B[k], t)));
    };
  const aim = (phi, el, o) => o.set(-Math.sin(phi) * Math.cos(el), Math.sin(el), Math.cos(phi) * Math.cos(el));
  let fovX = 0.5,
    lastL = v3(9, 9, 9),
    expo = 1;
  const info = {};
  /** ms: the moment to show */
  function setTime(ms) {
    const s = SkyClock.sun(ms),
      m = SkyClock.moon(ms),
      d = SkyClock.day(ms),
      k = at(s.alt);
    const t = (ms - d.noon) / Math.max(1, ms < d.noon ? d.noon - d.rise : d.set - d.noon),
      tc = Math.max(-1.6, Math.min(1.6, t));
    /* The sun's path is squeezed so it stays inside the view. Height and colour follow the real altitude. */
    const reach = fovX * 0.8,
      phi = tc * reach,
      el = s.alt > -1 ? 0.075 + 0.16 * Math.pow(Math.max(0, Math.cos((tc * Math.PI) / 2)), 0.75) : 0.075 + (s.alt + 1) * 0.02;
    aim(phi, el, U.uSun.value);
    U.uZen.value.set(...k[1]);
    U.uHor.value.set(...k[2]);
    U.uGlow.value.set(...k[3]);
    U.uAmb.value.set(...k[5]);
    const night = Math.min(1, Math.max(0, (-s.alt - 3) / 7)),
      up = Math.max(0, Math.min(1, (m.alt + 2) / 8)),
      ml = m.lit * up;
    const mt = Math.max(-1, Math.min(1, m.az / 95));
    aim(mt * reach * 0.95, 0.095 + Math.max(-0.2, Math.min(0.13, (m.alt / 60) * 0.15)), U.uMoon.value);
    if (m.alt < -1) U.uMoon.value.y = -1;
    if (s.alt > -3) {
      const side = Math.max(-1, Math.min(1, tc));
      aim(
        side * 1.62 + (side >= 0 ? 0.12 : -0.12) * (1 - Math.abs(side)),
        Math.max(0.045, 0.06 + 0.86 * Math.pow(Math.max(0, Math.cos((side * Math.PI) / 2)), 0.8)),
        U.uL.value,
      );
      U.uLc.value.set(...k[4]);
    } else {
      aim(mt * 1.35 + 0.2, 0.35 + Math.max(0, m.alt / 90) * 0.5, U.uL.value);
      const f = Math.min(1, (-s.alt - 3) / 6) * (0.05 + ml);
      U.uLc.value.set(0.155 * f, 0.2 * f, 0.33 * f);
      U.uAmb.value.x += 0.006 * ml * night;
      U.uAmb.value.y += 0.009 * ml * night;
      U.uAmb.value.z += 0.017 * ml * night;
      U.uZen.value.z += 0.011 * ml * night;
      U.uZen.value.y += 0.0035 * ml * night;
      U.uHor.value.z += 0.022 * ml * night;
      U.uHor.value.y += 0.011 * ml * night;
    }
    U.uMoonP.value.set(m.phase, ml);
    U.uNight.value = night;
    U.uStars.value = Math.max(0, Math.min(1, (-s.alt - 6) / 7)) * (1 - ml * 0.45);
    const dk = s.alt > -1.2 ? 1 : 0;
    U.uDisc.value
      .set(1, lerp(0.5, 0.95, Math.min(1, Math.max(0, s.alt / 14))), lerp(0.2, 0.86, Math.min(1, Math.max(0, s.alt / 16))))
      .multiplyScalar(dk);
    const mo = new Date(ms).getMonth() + new Date(ms).getDate() / 31;
    U.uSnow.value = 2.75 - 1.25 * Math.pow(0.5 + 0.5 * Math.cos(((mo - 0.9) / 12) * 6.2832), 1.3);
    U.uFog.value = 0.05 + 0.13 * Math.exp(-Math.pow((s.alt - 2) / 7, 2)) + night * 0.04;
    expo = k[6];
    if (lastL.distanceTo(U.uL.value) > 0.0025) {
      lastL.copy(U.uL.value);
      draw(shScene, shRT);
    }
    Object.assign(info, { alt: s.alt, night, day: d, moon: m, t: tc });
    return info;
  }

  /* ---------------- camera and frame ---------------- */
  const look = { px: 0, py: 0, pan: 0, lift: 0, zoom: 0 };
  let W = 1,
    Hh = 1,
    q = 1,
    sRT,
    cRT,
    cOld,
    dRT,
    bA,
    bB,
    css = [1, 1];
  const ground = ht(eye.x, eye.z),
    base = opt.eyeY || ground + eye.up;
  function size(w, h, quality = q) {
    q = quality;
    css = [w, h];
    const dpr = Math.min(window.devicePixelRatio || 1, phone ? 2 : 1.5) * q;
    W = Math.max(2, Math.round(w * dpr));
    Hh = Math.max(2, Math.round(h * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(W, Hh, false);
    [sRT, cRT, cOld, dRT, bA, bB].forEach((r) => r?.dispose());
    sRT = rt(W, Hh, { type: T.HalfFloatType, depth: true, samples: q > 0.7 ? 4 : 2 });
    const cs = phone ? 0.36 : 0.5;
    cRT = rt(Math.ceil(W * cs), Math.ceil(Hh * cs), { type: T.HalfFloatType });
    cOld = rt(cRT.width, cRT.height, { type: T.HalfFloatType });
    tick = 0;
    dRT = rt(W, Hh);
    const bw = Math.ceil(w / 4),
      bh = Math.ceil(h / 4);
    bA = rt(bw, bh);
    bB = rt(bw, bh);
    uS.value = sRT.texture;
    uC.value = cRT.texture;
    uP.value = dRT.texture;
    uBl.value = bA.texture;
    uCr.value.set(cRT.width, cRT.height);
    uRes.value.set(w, h);
    uNeck.value = w < 680 ? 5 : 11;
    const asp = w / h;
    camera.aspect = asp;
    const fv = asp < 0.8 ? 46 : asp < 1.2 ? 40 : 34;
    camera.fov = fv;
    camera.updateProjectionMatrix();
    fovX = Math.atan(Math.tan((fv * Math.PI) / 360) * asp);
    uFan.value.z = Math.min(1.3, fovX * 1.22 + 0.09);
    uPx.value = ((fv * Math.PI) / 180 / Hh) * 1.15;
    uSz.value = Hh / Math.tan((fv * Math.PI) / 360);
    info.fovX = fovX;
  }
  const tmp = v3(),
    dirV = v3();
  /** bubbles: [{x,y,w,h,r,a,tint,press}] in CSS pixels */
  function frame(time, bubbles, go = 1) {
    const drift = time * 0.05,
      yaw = eye.yaw + look.pan + look.px * 0.018 + Math.sin(drift) * 0.004,
      pitch = eye.pitch + look.lift - look.py * 0.01 + Math.sin(drift * 0.7) * 0.002;
    camera.position.set(eye.x - look.px * 0.035 + Math.sin(drift * 0.8) * 0.012, base + look.py * 0.012 + look.zoom * 0.5, eye.z - look.zoom * 0.9);
    dirV.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(tmp.copy(camera.position).add(dirV));
    camera.updateMatrixWorld();
    U.uCam.value.copy(camera.position);
    uFan.value.x = camera.position.x;
    uFan.value.y = camera.position.z;
    uFan.value.w = yaw;
    uInv.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    U.uT.value = time;
    uExp.value = expo;
    uJ.value = (tick * 0.61803) % 1;
    uKeep.value = tick ? 0.88 : 0;
    tick++;
    tmp.copy(U.uSun.value).multiplyScalar(50).add(camera.position).project(camera);
    const vis = U.uDisc.value.x > 0.5 && tmp.z < 1 ? 1 : info.alt > -7 && info.alt < 0 ? 0.25 : 0;
    uSunS.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, vis, camera.aspect);
    info.sun = [(tmp.x * 0.5 + 0.5) * css[0], (0.5 - tmp.y * 0.5) * css[1], U.uDisc.value.x > 0.5];
    tmp.copy(U.uMoon.value).multiplyScalar(50).add(camera.position).project(camera);
    info.moonAt = [(tmp.x * 0.5 + 0.5) * css[0], (0.5 - tmp.y * 0.5) * css[1]];
    const src = info.sun[2] ? info.sun : info.moonAt;
    uLd.value.set(src[0] - css[0] / 2, src[1] - css[1] * 0.75).normalize();
    renderer.setRenderTarget(sRT);
    renderer.clear();
    renderer.render(scene, camera);
    {
      const c = cOld;
      cOld = cRT;
      cRT = c;
      uOld.value = cOld.texture;
      uC.value = cRT.texture;
    }
    draw(cloudScene, cRT);
    draw(devScene, dRT);
    const bw = 1 / bA.width,
      bh = 1 / bA.height;
    uI.value = dRT.texture;
    [0.6, 1, 1.5].forEach((k) => {
      uDir.value.set(bw * k, 0);
      draw(blurScene, bB);
      uI.value = bB.texture;
      uDir.value.set(0, bh * k);
      draw(blurScene, bA);
      uI.value = bA.texture;
    });
    let n = 0;
    for (const b of bubbles) {
      if (n >= MAXB) break;
      if (b.a < 0.004 || b.y > css[1] + 40 || b.y + b.h < -40) continue;
      uB.value[n].set(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2);
      uBx.value[n].set(Math.min(b.r, b.w / 2, b.h / 2), b.a, b.tint || 0, b.press || 0);
      n++;
    }
    uNb.value = n;
    uGo.value = go;
    draw(glassScene, null);
  }
  return {
    frame,
    size,
    setTime,
    look,
    info,
    ptr: uPtr.value,
    eye,
    camera,
    ht,
    U,
    stats: { trees: treeGeo.instanceCount, homes: homes.length, falls: fallI.length / 84 },
    get quality() {
      return q;
    },
    renderer,
  };
}
