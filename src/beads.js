// 분자 그리기. 원자 하나를 화면을 보는 네모 한 장에 놓고, 그 안에서 공과 시선이 만나는 점을 구한다.
// 한 번 그린 뒤 깊이를 읽어 틈의 그늘, 초점 흐림, 멀어질수록 잠기는 안개를 넣는다. 조명과 바탕은 결정 화면과 같다.
const BEAD_VS = `#version 300 es
precision highp float; layout(location=0) in vec4 P; layout(location=1) in vec4 Q; layout(location=2) in vec4 I;
uniform mat3 V; uniform vec3 eye; uniform vec2 foc; uniform vec3 off; uniform vec2 rad,mid2,near;
flat out vec4 C; flat out vec4 K; out vec3 D;
vec3 turn(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ int a=gl_VertexID/6,c=gl_VertexID-a*6; vec2 k=vec2((c==1||c==2||c==4)?1.:-1.,(c==2||c==4||c==5)?1.:-1.);
  vec3 h=a==0?vec3(0):vec3(a==1?.777:-.777,0.,.598); float R=(a==0?rad.x:rad.y)*P.w; vec3 v=V*(P.xyz+turn(Q,h)+off-eye); float z=-v.z; if(I.x<1.5) R*=smoothstep(near.x,near.y,-(V*(P.xyz+off-eye)).z);
  C=vec4(v,R); K=vec4(I.xyz,float(a)); if(R<.22||z<R*1.5||z>900.){ gl_Position=vec4(2,2,2,1); return; }
  float g=R/sqrt(max(1e-4,1.-R*R/dot(v,v)))*1.12; vec3 w=vec3(v.xy+k*g*(1.+.25*length(v.xy)/z),v.z); D=w; gl_Position=vec4(w.xy*foc+mid2*z,0.,z); }`;
const BEAD_FS = `#version 300 es
precision highp float; flat in vec4 C; flat in vec4 K; in vec3 D; layout(location=0) out vec4 o;
uniform vec3 L1,L2; uniform float warm;
void main(){ vec3 d=normalize(D); float b=dot(d,C.xyz),q=dot(C.xyz,C.xyz)-C.w*C.w,s=b*b-q; if(s<0.) discard; float t=b-sqrt(s); vec3 p=d*t,n=normalize(p-C.xyz); float z=-p.z; if(z<1.) discard;
  gl_FragDepth=clamp((1./2.-1./z)/(1./2.-1./900.),0.,1.);
  float gas=step(.5,K.x)*(1.-step(1.5,K.x)),wet=clamp(K.x-2.,0.,1.),oxy=1.-step(.5,K.w);
  vec3 ice=mix(vec3(.46,.68,.96),vec3(.07,.26,.72),oxy),air=mix(vec3(.93,.90,.92),vec3(.93,.15,.08),oxy),liq=mix(vec3(.55,.78,.92),vec3(.05,.33,.62),oxy);
  vec3 c=mix(mix(ice,liq,wet),air,gas); float e=K.y*K.y;
  c=mix(c,mix(vec3(1.,.90,.78),vec3(1.,.42,.12),oxy),e*.75*warm);
  float w1=max(0.,(dot(n,L1)+.25)/1.25),w2=max(0.,(dot(n,L2)+.15)/1.15),f=pow(1.-max(0.,-dot(n,d)),4.);
  vec3 h1=normalize(L1-d),h2=normalize(L2-d); float g1=pow(max(0.,dot(n,h1)),90.),g2=pow(max(0.,dot(n,h2)),40.);
  vec3 l=c*(w1*w1*vec3(1.0,1.25,1.5)*1.05+w2*vec3(1.35,.80,.45)*.42+vec3(.05,.09,.22)*(1.2+n.y*.7))+f*vec3(.16,.30,.62)*(.6+w1)+g1*vec3(1.5,1.8,2.1)*.9+g2*vec3(1.2,.75,.45)*.25;
  l+=c*e*warm*vec3(1.7,.8,.35); o=vec4(min(l,vec3(6.)),z); }`;
const FULL = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
// 그늘과 안개. 둘레의 깊이는 4분의 1로 줄인 그림 Z 에서 읽는다(넓은 곳을 드문드문 읽어도 빠르다)
const SHADE = `#version 300 es
precision highp float; uniform sampler2D A,Z; uniform vec2 size,foc,org; uniform vec3 mid,edge; uniform vec4 fall; uniform vec2 fog; uniform float focus,blur,hs; out vec4 o;
void main(){ ivec2 i=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(A,i,0); vec2 u=gl_FragCoord.xy/size,q=(gl_FragCoord.xy-org)/hs; vec3 b=mix(mid,edge,smoothstep(fall.x,fall.y,length(q-fall.zw))); float z=c.a;
  if(z<=0.){ o=vec4(b,0.); return; }
  float R=7.*foc.y*size.y*.5/z,s=0.,a0=fract(dot(gl_FragCoord.xy,vec2(.7548776662,.5698402910)))*6.283; R=min(R,hs*.24); for(int k=0;k<20;k++){ float r=sqrt((float(k)+.5)/20.),a=a0+float(k)*2.39996; vec2 v=vec2(cos(a),sin(a))*r*R; float w=textureLod(Z,(gl_FragCoord.xy+v)/size,0.).a; if(w<=0.) continue; float d=z-w; s+=smoothstep(.25,2.6,d)*(1.-smoothstep(9.,26.,d)); }
  float ao=1.-s/20.; ao=ao*ao*(1.25-.25*ao); vec3 l=c.rgb*mix(vec3(.05,.10,.26),vec3(1.),ao); float f=smoothstep(fog.x,fog.y,z); l=mix(l,b,f);
  o=vec4(l,clamp((z-focus)/z*blur,-1.,1.)); }`;
// 초점 흐림. 가장 선명한 곳도 한 칸 남짓 섞어 둥근 가장자리의 톱니를 없앤다
const LENS = `#version 300 es
precision highp float; uniform sampler2D A; uniform vec2 size; uniform float most; out vec4 o;
void main(){ vec2 u=gl_FragCoord.xy/size; vec4 c=textureLod(A,u,0.); float r0=max(1.35,abs(c.a)*most); vec3 s=c.rgb; float w=1.; float R=max(r0,min(most,r0*1.6+2.)),a0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283;
  for(int k=0;k<32;k++){ float r=sqrt((float(k)+.5)/32.)*R,a=a0*step(3.,R)+float(k)*2.39996; vec4 t=textureLod(A,u+vec2(cos(a),sin(a))*r/size,0.); float rt=max(1.25,abs(t.a)*most),m=t.a>c.a?min(rt,r0*1.1):rt,g=smoothstep(r-.6,r+.6,m)/(1.+.02*rt*rt); s+=t.rgb*g; w+=g; }
  o=vec4(s/w,1.); }`;
const LAST = `#version 300 es
precision highp float; uniform sampler2D A,B; uniform vec2 size,at,org; uniform vec3 hole; uniform float expo,glow,vign,fade,hs; out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec2 g=gl_FragCoord.xy-at,u=g/size; vec3 c=textureLod(A,u,0.).rgb,b=textureLod(B,u,0.).rgb; c=mix(c,b,glow)*expo;
  vec2 q=(gl_FragCoord.xy-org)/hs; c*=1.-vign*smoothstep(.35,1.7,length(q)); c=max(c,0.); c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); c=clamp(c,0.,1.); c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); c+=(hash(gl_FragCoord.xy)-.5)*.007;
  float a=fade; if(hole.z>0.) a*=1.-smoothstep(hole.z-1.4,hole.z,length(gl_FragCoord.xy-hole.xy)); o=vec4(c,a); }`;
import { NIGHT } from './ice.js';
import { Haze } from './haze.js';
export class Beads {
  constructor(gl) {
    const g = this.g = gl; g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'); const mk = (v, f) => { const p = g.createProgram(), sh = [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]].map(([t, s]) => { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); return h; }); g.linkProgram(p); return { p, sh }; };
    this.B = mk(BEAD_VS, BEAD_FS); this.S = mk(FULL, SHADE); this.D = mk(FULL, LENS); this.L = mk(FULL, LAST); this.haze = new Haze(g, 7, '.2'); this.none = g.createVertexArray(); this.vao = g.createVertexArray(); this.buf = g.createBuffer(); this.n = 0; this.data = new Float32Array(0);
    g.bindVertexArray(this.vao); g.bindBuffer(g.ARRAY_BUFFER, this.buf); for (let i = 0; i < 3; i++) { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 4, g.FLOAT, false, 48, i * 16); g.vertexAttribDivisor(i, 1); } g.bindVertexArray(null);
  }
  use(q) { const g = this.g; if (!q.u) { if (!g.getProgramParameter(q.p, g.LINK_STATUS)) throw Error(q.sh.map(h => g.getShaderInfoLog(h)).join('\n') + g.getProgramInfoLog(q.p)); q.u = {}; for (let i = 0; i < g.getProgramParameter(q.p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(q.p, i).name; q.u[n] = g.getUniformLocation(q.p, n); } } g.useProgram(q.p); return q.u; }
  // 분자마다 실수 12개: 자리 3, 크기, 방향 4, 종류(1 수증기, 2 얼음, 3 물), 데워진 정도, 빈칸 2
  fill(n, write) { if (this.data.length < n * 12) this.data = new Float32Array(Math.ceil(n * 1.2) * 12); this.n = write(this.data); const g = this.g; g.bindBuffer(g.ARRAY_BUFFER, this.buf); if (this.room !== this.data.length) { g.bufferData(g.ARRAY_BUFFER, this.data.byteLength, g.DYNAMIC_DRAW); this.room = this.data.length; } g.bufferSubData(g.ARRAY_BUFFER, 0, this.data, 0, this.n * 12); }
  surface(s) {
    this.fill(s.cap, d => { let o = 0, n = 0; const { kind, pos, quat, heat, fade } = s; for (let m = 0; m < s.cap; m++) { if (!kind[m]) continue; const p = m * 3, q = m * 4; d[o] = pos[p]; d[o + 1] = pos[p + 1]; d[o + 2] = pos[p + 2]; d[o + 3] = fade[m]; d[o + 4] = quat[q]; d[o + 5] = quat[q + 1]; d[o + 6] = quat[q + 2]; d[o + 7] = quat[q + 3]; d[o + 8] = kind[m]; d[o + 9] = heat[m]; o += 12; n++; } return n; });
  }
  droplet(w) { this.fill(w.n, d => { for (let m = 0, o = 0; m < w.n; m++, o += 12) { for (let k = 0; k < 3; k++) d[o + k] = w.pos[m * 3 + k]; d[o + 3] = 1; for (let k = 0; k < 4; k++) d[o + 4 + k] = w.quat[m * 4 + k]; d[o + 8] = 3 - w.ice[m]; d[o + 9] = w.heat[m]; } return w.n; }); }
  target(w, h) {
    const g = this.g; if (this.w === w && this.h === h) return; if (this.T) { for (const t of this.T) g.deleteTexture(t); for (const f of this.F) g.deleteFramebuffer(f); g.deleteRenderbuffer(this.Z); } this.w = w; this.h = h; this.T = []; this.F = [];
    for (let i = 0; i < 4; i++) { const t = g.createTexture(), f = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, i === 2 ? Math.min(8, 1 + Math.floor(Math.log2(Math.max(w, h)))) : 1, g.RGBA16F, i < 3 ? w : Math.ceil(w / 4), i < 3 ? h : Math.ceil(h / 4)); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, i === 2 ? g.LINEAR_MIPMAP_LINEAR : i === 1 ? g.LINEAR : g.NEAREST], [g.TEXTURE_MAG_FILTER, i % 3 ? g.LINEAR : g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); if (!i) { this.Z = g.createRenderbuffer(); g.bindRenderbuffer(g.RENDERBUFFER, this.Z); g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, w, h); g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, this.Z); } this.T.push(t); this.F.push(f); }
  }
  // v: { yaw, pitch(도), dist, aim:[x,y,z], fov(도), focus, blur, fog:[가까운,먼], wrap: 좌우로 이어 붙일 폭 }   box: 화면에서 그릴 자리
  draw(v, box, fb = null) {
    const g = this.g, [bx, by, bw, bh] = box, r = Math.PI / 180, cy = Math.cos(v.yaw * r), sy = Math.sin(v.yaw * r), cp = Math.cos(v.pitch * r), sp = Math.sin(v.pitch * r), back = [cp * sy, -cp * cy * -1, sp]; const fwd = back.map(x => -x), right = norm(cross(fwd, v.up || [0, 0, 1])), up = cross(right, fwd), eye = v.aim.map((x, i) => x + back[i] * v.dist);
    const M = [right[0], up[0], back[0], right[1], up[1], back[1], right[2], up[2], back[2]], f = 1 / Math.tan(v.fov * r / 2), short = Math.min(this.w, this.h) * (v.scale ?? 1), foc = [f * short / this.w, f * short / this.h], mid2 = v.shift || [0, 0], L = v.light || NIGHT, org = [(mid2[0] * .5 + .5) * this.w, (mid2[1] * .5 + .5) * this.h], kx = bw / this.w; g.bindVertexArray(this.vao); g.disable(g.BLEND);
    let u = this.use(this.B); g.bindFramebuffer(g.FRAMEBUFFER, this.F[0]); g.viewport(0, 0, this.w, this.h); g.clearColor(0, 0, 0, 0); g.enable(g.DEPTH_TEST); g.depthFunc(g.LESS); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.uniformMatrix3fv(u.V, false, M); g.uniform3fv(u.eye, eye); g.uniform2fv(u.foc, foc); g.uniform2fv(u.mid2, mid2); g.uniform2fv(u.rad, v.rad || [1.34, .92]); g.uniform2fv(u.near, v.near || [0, 1]); g.uniform1f(u.warm, v.warm ?? 1); g.uniform3fv(u.L1, norm([-.45, .72, .55])); g.uniform3fv(u.L2, norm([.8, -.05, .35]));
    for (const k of v.wrap ? [0, -1, 1, ...(v.wide ? [-2, 2] : [])] : [0]) { g.uniform3f(u.off, k * (v.wrap || 0), 0, 0); g.drawArraysInstanced(g.TRIANGLES, 0, 18, this.n); } g.disable(g.DEPTH_TEST);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, this.F[0]); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, this.F[3]); g.blitFramebuffer(0, 0, this.w, this.h, 0, 0, Math.ceil(this.w / 4), Math.ceil(this.h / 4), g.COLOR_BUFFER_BIT, g.NEAREST);
    g.bindVertexArray(this.none); g.activeTexture(g.TEXTURE0); u = this.use(this.S); g.bindFramebuffer(g.FRAMEBUFFER, this.F[1]); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.T[3]); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.T[0]); g.uniform1i(u.A, 0); g.uniform1i(u.Z, 1); g.uniform2f(u.size, this.w, this.h); g.uniform2fv(u.foc, foc); g.uniform2fv(u.org, org); g.uniform1f(u.hs, short / 2); g.uniform3fv(u.mid, L.mid); g.uniform3fv(u.edge, L.edge); g.uniform4fv(u.fall, L.fall); g.uniform2fv(u.fog, v.fog || [150, 420]); g.uniform1f(u.focus, v.focus ?? v.dist); g.uniform1f(u.blur, v.blur ?? 2.2); g.drawArrays(g.TRIANGLES, 0, 3);
    u = this.use(this.D); g.bindFramebuffer(g.FRAMEBUFFER, this.F[2]); g.bindTexture(g.TEXTURE_2D, this.T[1]); g.uniform1i(u.A, 0); g.uniform2f(u.size, this.w, this.h); g.uniform1f(u.most, (v.most ?? .018) * short); g.drawArrays(g.TRIANGLES, 0, 3); g.bindTexture(g.TEXTURE_2D, this.T[2]); g.generateMipmap(g.TEXTURE_2D); const B = this.haze.make(this.T[2], bw, bh); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, B); g.activeTexture(g.TEXTURE0);
    u = this.use(this.L); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.viewport(bx, by, bw, bh); g.uniform1i(u.A, 0); g.uniform1i(u.B, 1); g.uniform2f(u.size, bw, bh); g.uniform2f(u.at, bx, by); g.uniform1f(u.expo, v.expo ?? 1.15); g.uniform1f(u.glow, v.glow ?? .12); g.uniform1f(u.vign, v.vign ?? .25); g.uniform1f(u.fade, v.fade ?? 1); g.uniform2f(u.org, bx + org[0] * kx, by + org[1] * kx); g.uniform1f(u.hs, short / 2 * kx); g.uniform3fv(u.hole, v.hole || [0, 0, 0]); g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.drawArrays(g.TRIANGLES, 0, 3); g.disable(g.BLEND);
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
