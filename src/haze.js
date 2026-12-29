// 번짐: 밝은 곳 둘레로 퍼지는 흐린 빛. 어차피 흐리므로 화면의 4분의 1 크기에서 미리 계산해 두고, 마지막에 한 번만 읽는다.
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FS = (end, weight) => `#version 300 es
precision highp float; uniform sampler2D A; uniform vec2 size; out vec4 o;
vec3 at(vec2 u,float l){ return textureLod(A,u,l).rgb; }
vec3 soft(vec2 u,float l){ vec2 e=exp2(l)/vec2(textureSize(A,0)); vec3 c=at(u,l)*4.; c+=2.*(at(u+vec2(e.x,0),l)+at(u-vec2(e.x,0),l)+at(u+vec2(0,e.y),l)+at(u-vec2(0,e.y),l)); c+=at(u+e,l)+at(u-e,l)+at(u+vec2(e.x,-e.y),l)+at(u+vec2(-e.x,e.y),l); return c/16.; }
void main(){ vec2 u=gl_FragCoord.xy/size; vec3 b=vec3(0); for(int i=2;i<${end};i++) b+=soft(u,float(i))*${weight}; o=vec4(b,1.); }`;
export class Haze {
  constructor(g, end, weight) {
    this.g = g; const p = this.p = g.createProgram(); this.sh = [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS(end, weight)]].map(([t, s]) => { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); return h; }); g.linkProgram(p);
  }
  // T: 작은 그림들까지 만들어 둔 원래 그림, w x h: 화면에 놓일 크기. 번진 빛만 담은 그림을 돌려준다. 꼭짓점 배열은 부르는 쪽이 비워 둔 것을 쓴다
  make(T, w, h) {
    const g = this.g, W = Math.max(8, Math.ceil(w / 4)), H = Math.max(8, Math.ceil(h / 4)); if (!this.u) { if (!g.getProgramParameter(this.p, g.LINK_STATUS)) throw Error(this.sh.map(h => g.getShaderInfoLog(h)).join('\n') + g.getProgramInfoLog(this.p)); this.u = { A: g.getUniformLocation(this.p, 'A'), size: g.getUniformLocation(this.p, 'size') }; }
    if (this.w !== W || this.h !== H) { if (this.T) { g.deleteTexture(this.T); g.deleteFramebuffer(this.F); } this.w = W; this.h = H; this.T = g.createTexture(); this.F = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, this.T); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA16F, W, H); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.bindFramebuffer(g.FRAMEBUFFER, this.F); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.T, 0); }
    g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.bindFramebuffer(g.FRAMEBUFFER, this.F); g.viewport(0, 0, W, H); g.useProgram(this.p); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, T); g.uniform1i(this.u.A, 0); g.uniform2f(this.u.size, W, H); g.drawArrays(g.TRIANGLES, 0, 3); return this.T;
  }
}
