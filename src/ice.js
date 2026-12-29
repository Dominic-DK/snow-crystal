// 얼음 그리기. 투명한 얼음에 빛이 꺾여 들어가고, 안에서 되비치고, 꺾여 나와 조명에 닿는 길을 그대로 따라간다.
// 조명은 눈송이 현미경 사진에서 쓰는 방식이다. 곧게 지나온 빛은 바탕색, 꺾인 빛은 꺾인 방향에 놓인 색 조명을 본다.
import { Haze } from './haze.js';
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FS = `
precision highp float; precision highp int; precision highp sampler2D;
#define STEP (px*.5)
#ifdef DEEP
#define LOOK 120
#else
#define LOOK 96
#endif
uniform sampler2D M0,M1,M2,M3; uniform vec2 size,dim,dim2,shift; uniform float ext,peak,zs,rnd_,wr,lag,cut,px,zoom,wide,lens,disp,dkr,crisp,amb,tint; uniform float near,thin; uniform mat3 rot; uniform int frame,nlamp,nover,extra;
uniform vec3 mid,dark,edge; uniform vec4 fall; uniform vec4 LA[8]; uniform vec3 LC[8]; uniform vec4 OA[6]; uniform vec3 OC[6];
layout(location=0) out vec4 o; layout(location=1) out vec2 o1;
// 움직일 때: 빛이 처음 닿은 자리가 지난 화면의 어디였는지 되짚어 그 색에 섞는다. PA 색, PB 깊이(가운데에서 잰 값)와 섞은 장수, old 폭·눈까지 거리·가운데, grown 폭과 높이(칸)와 지난 화면에서의 비율
uniform sampler2D PA,PB; uniform float past,blind; uniform mat3 rot0; uniform vec4 old,grown; vec3 hx,tone; vec2 hj; float ht,hc,near_,at_;
uint s; float idx,h3,h4,h5; float seq(float h,float k){ return fract(h+idx*k); }                      // 자리마다 다르게 시작해 고르게 메우는 수열. 몇 장만 섞어도 잡음이 적다
float rnd(){ s=s*747796405u+2891336453u; uint w=((s>>((s>>28u)+4u))^s)*277803737u; return float((w>>22u)^w)/4294967296.; }
// 어느 자리든 한 팔의 반쪽으로 접는다. 접은 뒤에 잰 기울기는 unfold 로 되돌린다
const vec2 A1=vec2(-.8660254,.5),A2=vec2(-.5,.8660254); vec2 f0; float f1,f2;
vec2 fold(vec2 p){ f0=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.); p=abs(p); f1=max(0.,dot(p,A1)); p-=2.*f1*A1; f2=max(0.,dot(p,A2)); p-=2.*f2*A2; return vec2(dot(p,vec2(.8660254,.5)),dot(p,vec2(.5,-.8660254))); }
vec2 unfold(vec2 g){ g=g.x*vec2(.8660254,.5)+g.y*vec2(.5,-.8660254); if(f2>0.) g-=2.*dot(g,A2)*A2; if(f1>0.) g-=2.*dot(g,A1)*A1; return g*f0; }
uniform sampler2D M5; uniform float melt;                                      // 줄어드는 동안: M0 에는 줄기 전 윤곽, M5 에는 줄어든 뒤의 윤곽. melt 만큼 옮겨 간 윤곽을 쓴다
vec4 tex(vec2 q){ q=(q/px+4.)/dim; vec4 t=textureLod(M0,q,0.); if(melt>=0.) t.x=mix(t.x,textureLod(M5,q,0.).x,melt); return t; }
vec2 more(vec2 q){ return textureLod(M1,(q/px+4.)/dim,0.).xy; }          // 갈라진 판의 아래쪽 면 높이, 비탈에 맞춘 걸음
// 얼음 밖과 안에서 곧장 나아가도 되는 거리. 둘레 2, 8, 32, 128칸 안의 가장 높은(낮은) 곳보다 위(아래)에 있으면 그만큼은 부딪힐 것이 없다
float most(vec4 z){ z=min(z,px*vec4(1.6,7.,29.,118.)); return max(max(z.x,z.y),max(z.z,z.w)); }
float free_(vec2 q,float az){ return most(az-textureLod(M2,(q/px+4.)*.5/dim2,0.)*zs-abs(1.-zs)*1.5*wr); }
float deep_(vec2 q,float az,float d){ vec4 z=textureLod(M3,(q/px+4.)*.5/dim2,0.)*zs-abs(1.-zs)*wr-az; return max(most(z-1.),min(most(z),d-rnd_)); }   // 둥글린 모서리(rnd_)에서 떨어져 있으면 여유가 필요 없다
float low_(vec2 q){ return more(q).x; }
#ifdef SPLIT
// 갈라진 두 판 사이에서 기둥의 옆면까지(기둥 안은 음수). 자리는 언 때(age)로 정하되, 늦게 언 자리 곁에서는 그 차이가 실제 거리보다 훨씬 크므로 거리 지도로 묶는다
uniform sampler2D M4; float core(vec2 q,float age){ float e=cut-age,r=textureLod(M4,(q/px+4.)/dim,0.).x; return e>0.?min(e,max(r,.5*px)):max(e,min(r,-.5*px)); }
#endif
float high(vec4 t){ return max((peak-t.z)*zs+wr*(t.y-1.),.12*wr); }          // 그 자리의 두께 절반
float edg(vec4 t){ return min(t.x,(t.w-lag+.5)*1.2); }                       // 가장자리까지 거리. 아직 자라지 않은 부분은 가린다. 반 칸은 칸의 가운데에서 바깥 테두리까지다
// 얼음 밖이면 양수, 안이면 음수
float fld(vec3 p){
  vec2 u=fold(p.xy); vec4 t=tex(u); float d=edg(t),h=high(t),az=abs(p.z);
#ifdef DEEP
  vec2 m=more(u);
#ifdef SPLIT
  if(d<=0.) return max(max(-d,free_(u,az)),min((m.x*zs-az)*m.y,core(u,t.w)))+.004;
#else
  if(d<=0.) return max(-d,free_(u,az))+.004;
#endif
#else
  if(d<=0.) return length(vec2(d,max(az-h,0.)))+.004;
#endif
  float rz=min(rnd_,h),k=min(d/rnd_,1.),q=sqrt(k*(2.-k)),g=az-(h-rz+rz*q);
#ifdef DEEP
  float near1=1.2*px; g=g>0.?max(min(g*m.y,near1),free_(u,az)):min(max(g*m.y,-near1),-deep_(u,az,d));     // 그 자리의 비탈은 바로 옆 칸까지만 믿는다
#else
  g*=.66;
#endif
#ifdef SPLIT
  float b=m.x*zs; if(b>0.) g=max(g,min((b+rz*(1.-q)*.5-az)*m.y,core(u,t.w)));
#endif
  return g<0.?-min(-g,d):g;
}
// 표면에서 얼마나 어긋났나. 걸음을 키우느라 부풀린 값이 없어서, 만난 자리를 좁힐 때 쓴다
float off_(vec3 p){
  vec2 u=fold(p.xy); vec4 t=tex(u); float d=edg(t); if(d<=0.) return .004-d; float h=high(t),az=abs(p.z),rz=min(rnd_,h),k=min(d/rnd_,1.),q=sqrt(k*(2.-k)),g=az-(h-rz+rz*q);
#ifdef SPLIT
  float b=low_(u)*zs; if(b>0.) g=max(g,min(b+rz*(1.-q)*.5-az,core(u,t.w)));
#endif
  return g<0.?-min(-g,d):g;
}
float meet(vec3 a,vec3 d,float lo,float hi,float sg){ float fl=sg*off_(a+d*lo),fh=sg*off_(a+d*hi); for(int k=0;k<3;k++){ float m=mix(lo,hi,clamp(fl/max(fl-fh,1e-6),.1,.9)),v=sg*off_(a+d*m); if(v<0.){ hi=m; fh=v; } else { lo=m; fl=v; } } return sg>0.?hi:lo; }
vec3 nrm(vec3 p){
  vec2 q=fold(p.xy); vec4 t=tex(q); float E=max(px,.36); vec4 gx=(tex(q+vec2(E,0))-tex(q-vec2(E,0)))*(.5/E),gy=(tex(q+vec2(0,E))-tex(q-vec2(0,E)))*(.5/E);
  float d=edg(t),h=high(t),az=abs(p.z),sg=p.z>=0.?1.:-1.,rz=min(rnd_,h),k=clamp(d/rnd_,.004,1.),c=sqrt(k*(2.-k)); vec2 gd=t.x<(t.w-lag+.5)*1.2?vec2(gx.x,gy.x):vec2(gx.w,gy.w)*1.2,gh=-vec2(gx.z,gy.z)*zs+wr*vec2(gx.y,gy.y);
#ifdef SPLIT
  float b=low_(q)*zs; if(b>0.){ vec2 gb=vec2(low_(q+vec2(E,0))-low_(q-vec2(E,0)),low_(q+vec2(0,E))-low_(q-vec2(0,E)))*(.5/E)*zs; float e=cut-t.w,w=(b+rz*(1.-c)*.5-az)/sqrt(1.+dot(gb,gb)),tp=(az-(h-rz+rz*c))/sqrt(1.+dot(gh,gh));
    if(min(w,e)>tp){ if(e<w) return vec3(unfold(-normalize(vec2(gx.w,gy.w)+1e-6)),0.); return normalize(vec3(unfold(gb-.5*rz*(1.-k)/(c*rnd_)*gd),-sg)); } }
#endif
  if(az<h-rz-.02) return vec3(-unfold(normalize(gd+1e-6)),0.);
  vec2 g=(rnd_<h?gh:gh*c)+rz*(1.-k)/(c*rnd_)*gd; return normalize(vec3(-unfold(g),sg));
}
vec2 span_(vec3 a,vec3 d){ vec3 b=vec3(ext,ext,peak*zs+wr*1.9+.1),i=1./(d+vec3(1e-7)),u=(-b-a)*i,v=(b-a)*i,n=min(u,v),f=max(u,v); return vec2(max(max(n.x,n.y),n.z),min(min(f.x,f.y),f.z)); }
// 바깥에서 얼음까지. 못 만나면 -1
float reach(vec3 a,vec3 d,float t,float t1,int n){ float pt=t,f=0.,pf=.01; for(int i=0;i<n;i++){ f=fld(a+d*t); if(f<0.) return meet(a,d,pt,t,1.);
  if(f<near_){ near_=f; at_=t; }
 float s=clamp((pf-f)/max(t-pt,1e-3),.35,1.); pt=t; pf=f; t+=max(min(f*.9/s,f*.9+thin),STEP); if(t>t1) return -1.; } return f<.05?t:-1.; }      // 걸음이 다 떨어졌어도 얼음에 거의 닿았으면 닿은 것으로 본다
// 얼음 안에서 표면까지
float leave(vec3 a,vec3 d,int n){ float t=0.,pt=0.,pf=.01; for(int i=0;i<n;i++){ float f=-fld(a+d*t); if(f<0.) return meet(a,d,pt,t,-1.); float s=clamp((pf-f)/max(t-pt,1e-3),.35,1.); pt=t; pf=f; t+=max(min(f*.9/s,f*.9+1.2),STEP); } return t; }
float fres(float c,float e){ float g=e*e-1.+c*c; if(g<0.) return 1.; g=sqrt(g); float a=(g-c)/(g+c),b=(c*(g+c)-1.)/(c*(g-c)+1.); return .5*a*a*(1.+b*b); }
vec3 back(vec2 q){ return mix(mid,edge,smoothstep(fall.x,fall.y,length(q-fall.zw))); }
vec3 under(vec2 k,vec2 q){ float r=length(k); vec2 u=r>1e-6?k/r:vec2(0); vec3 c=mix(dark+amb*mid*smoothstep(.5,1.5,r),back(q),exp(-pow(r/dkr,2.)));
  k+=q*near; r=length(k); u=r>1e-6?k/r:vec2(0);
  for(int i=0;i<nlamp;i++){ vec4 a=LA[i]; float g=pow(max(0.,.5+.5*dot(u,vec2(cos(a.x),sin(a.x)))),a.y); c+=LC[i]*g*smoothstep(a.z*crisp,a.z,r)*(1.-smoothstep(a.w*.55,a.w,r)); } return max(c,vec3(0)); }
vec3 over(vec3 d){ vec3 c=amb*mid; for(int i=0;i<nover;i++){ vec4 a=OA[i]; c+=OC[i]*smoothstep(a.w-.10,a.w+.02,dot(d,normalize(a.xyz))); } return c; }
vec3 env(vec3 X,vec2 k0,vec2 q){ return X.z<0.?under(X.xy/max(-X.z,.05)-k0,q):over(X); }
const vec3 lost=vec3(.10,.15,.30);                                      // 끝내 빠져나오지 못한 빛. 까맣게 비우지 않고 조명의 평균 밝기로 채운다
// 빛의 길 하나. i 는 한 장 안에서 몇 번째 길인지
vec3 ray(int i,float hue){
  idx=float((frame+i*331)&1023); float r1=sqrt(-2.*log(1.-seq(.5,.7548777)*.9999))*.48,r2=6.2831853*seq(.5,.5698403); vec2 jit=vec2(cos(r2),sin(r2))*min(r1,1.4);
  vec2 q=(2.*(gl_FragCoord.xy+jit)-size)/min(size.x,size.y),w=(q-shift)*wide/zoom; float D=wide*5.;
  float a1=6.2831853*seq(h3,.8191725),a2=sqrt(seq(h4,.6710436))*lens*wide; vec3 cam=vec3(vec2(cos(a1),sin(a1))*a2,D),dir=normalize(vec3(w,0)-cam); vec2 k0=dir.xy/-dir.z;
  mat3 inv=transpose(rot); vec3 a=inv*cam,d=inv*dir; vec2 sp2=span_(a,d); float t=-1.; if(sp2.y>max(sp2.x,0.)) t=reach(a,d,max(sp2.x,0.),sp2.y,LOOK);
  hj=jit; ht=t; hx=a+d*(t<0.?at_:t); tone=vec3(1); if(t<0.) return back(q); hc=1.;
  float wl=fract(seq(h5,.6180340)+float(i)*.25),n=1.31+disp*(.5-wl); vec3 sp=vec3(smoothstep(.45,.95,wl)*2.,1.-abs(wl-.5)*2.,smoothstep(.55,.05,wl)*2.)*vec3(1.77,2.,1.77)*1.02; tone=sp; sp=mix(vec3(1),sp,hue);
  vec3 c=vec3(0),p=a+d*t,N=nrm(p),R; float F=fres(clamp(-dot(d,N),0.,1.),n),T=1.; hc=max(-dot(d,N),.08);
  R=rot*reflect(d,N); c+=F*(R.z>0.?over(R):under(R.xy/-R.z-k0,q)); T-=F; d=refract(d,N,1./n); p-=N*.02;
#ifdef DEEP
  // 나온 빛이 다시 얼음에 들어갈 수 있는 모양(기둥, 겹판): 길을 하나씩 골라 끝까지 따라간다
  bool in_=true,held=true; for(int b=0;b<8;b++){
    if(in_){ p+=d*leave(p,d,56); N=-nrm(p); float f=fres(clamp(-dot(d,N),0.,1.),1./n); if(f>.25&&rnd()<f){ d=reflect(d,N); p+=N*.03; } else { if(f<=.25){ c+=T*f*env(rot*reflect(d,N),k0,q); T*=1.-f; } d=refract(d,N,n); p-=N*.03; in_=false; } }
    else { vec2 z=span_(p,d); float u=z.y>0.?reach(p,d,.04,z.y,80):-1.; if(u<0.){ c+=T*env(rot*d,k0,q); held=false; break; } p+=d*u; N=nrm(p); float f=fres(clamp(-dot(d,N),0.,1.),n); if(f<=.25){ c+=T*f*env(rot*reflect(d,N),k0,q); T*=1.-f; } if(f>.25&&rnd()<f){ d=reflect(d,N); p+=N*.03; } else { d=refract(d,N,1./n); p-=N*.03; in_=true; } }
  }
  if(held) c+=T*lost;
#else
  for(int b=0;b<5;b++){
    p+=d*leave(p,d,64); N=-nrm(p); float cs=clamp(-dot(d,N),0.,1.); vec3 x=refract(d,N,n); float f=dot(x,x)<.5?1.:fres(cs,1./n);
    if(f<1.){ vec3 X=rot*x; c+=T*(1.-f)*(X.z<0.?under(X.xy/max(-X.z,.05)-k0,q):over(X)); } T*=f; if(T<.004) break; d=reflect(d,N); p+=N*.02;
  }
  if(T>.004) c+=T*lost;
#endif
  return min(c*sp,vec3(24));
}
vec3 past_(vec2 p){ p-=.5; vec2 i=floor(p),f=p-i,a=f*(-.5+f*(1.-.5*f)),b=1.+f*f*(-2.5+1.5*f),c=f*(.5+f*(2.-1.5*f)),d=f*f*(-.5+.5*f),m=b+c,x0=(i-.5)/size,x1=(i+.5+c/m)/size,x2=(i+2.5)/size;
  #define P(x,y) textureLod(PA,vec2(x,y),0.).rgb
  return (P(x0.x,x0.y)*a.x+P(x1.x,x0.y)*m.x+P(x2.x,x0.y)*d.x)*a.y+(P(x0.x,x1.y)*a.x+P(x1.x,x1.y)*m.x+P(x2.x,x1.y)*d.x)*m.y+(P(x0.x,x2.y)*a.x+P(x1.x,x2.y)*m.x+P(x2.x,x2.y)*d.x)*d.y; }
void main(){
  s=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+1u; rnd(); rnd(); vec2 gp=gl_FragCoord.xy; h3=fract(52.9829189*fract(dot(gp,vec2(.06711056,.00583715)))),h4=fract(52.9829189*fract(dot(gp.yx+37.,vec2(.06711056,.00583715)))),h5=fract(52.9829189*fract(dot(gp+vec2(17.,71.),vec2(.06711056,.00583715)))); s+=uint(frame)*26699u;
  // 자라고 있는 가장자리의 좁은 띠에는 길을 몇 개 더 따라간다. 빛이 크게 꺾여 한두 길로는 색점이 남는 자리다
  int n=1; float D=wide*5.; if(extra>0){ float k=min(size.x,size.y); mat3 inv=transpose(rot); vec3 a=inv*vec3(0,0,D),d=inv*vec3(((2.*gp-size)/k-shift)*wide/zoom,-D); float e=edg(tex(fold(a.xy-d.xy*(a.z/d.z)))),u=2.*wide/zoom/k+(peak*zs+wr)*length(d.xy)/abs(d.z); if(e>-1.5*u&&e<rnd_*1.3+u) n+=extra; }
  near_=1e9; at_=D; vec3 c=ray(0,0.),X=hx,one=tone,h=vec3(0); vec2 jt=hj; float u=2.*wide/zoom/min(size.x,size.y),tt=ht,cc=hc,far=at_,k=0.; bool on=tt>0.,edge_=!on&&near_<2.*u,kept=false;
  if(past>0.&&(on||edge_)){
    vec3 Z=X*vec3(vec2(mix(1.,grown.y,smoothstep(.5,.86,length(X.xy)/grown.x))),mix(1.,grown.w,smoothstep(.5,.86,abs(X.z)/grown.z))),Y=rot0*Z; vec2 p=((Y.xy*(old.y/(old.y-Y.z))/old.x+old.zw)*min(size.x,size.y)+size)*.5-jt;
    if(all(greaterThan(p,vec2(1.5)))&&all(lessThan(p,size-1.5))){
      ivec2 b=ivec2(p-.5); vec2 f=fract(p-.5),k0=texelFetch(PB,b+ivec2(0,1),0).xy,k1=texelFetch(PB,b+ivec2(1,1),0).xy,k2=texelFetch(PB,b+ivec2(1,0),0).xy,k3=texelFetch(PB,b,0).xy; vec4 z=vec4(k0.x,k1.x,k2.x,k3.x),m=vec4(k0.y,k1.y,k2.y,k3.y),g=blind>0.||edge_?vec4(1):step(abs(z-length(vec3(0,0,old.y)-Y)+old.y),vec4(1.5+3.*u/cc)),w=vec4((1.-f.x)*f.y,f.x*f.y,f.x*(1.-f.y),(1.-f.x)*(1.-f.y))*g; float sum=dot(w,vec4(1));
      if(sum>.02){
        vec3 h0=texelFetch(PA,b+ivec2(0,1),0).rgb,h1=texelFetch(PA,b+ivec2(1,1),0).rgb,h2=texelFetch(PA,b+ivec2(1,0),0).rgb,h3=texelFetch(PA,b,0).rgb;
        if(dot(g,vec4(1))>3.5) h=clamp(past_(p),min(min(h0,h1),min(h2,h3)),max(max(h0,h1),max(h2,h3))); else h=(h0*w.x+h1*w.y+h2*w.z+h3*w.w)/sum;
        k=min(blind>0.?blind:dot(w,m)/sum,past); kept=true; } } }
  // 막 드러나 섞을 색이 없는 자리에서는 길을 더 따라가고, 파장에 따른 색은 어느 정도 섞인 뒤에 넣는다. 그러지 않으면 움직일 때 색점이 튄다
  float hue=n>1?1.-.28*float(extra):tint; if(past>0.&&(on||edge_)&&k<2.5) n+=k<1.5?3:1;
  c*=mix(vec3(1),one,hue*(past>0.?min(1.,k*.25):1.)); for(int i=1;i<n;i++) c+=ray(i,past>0.?hue*min(1.,.4+k*.15):hue); c/=float(n); if(kept) c=mix(h,c,1./(k+1.));
  o=vec4(c,1.); o1=vec2(on||edge_?(on?tt:far)-D:6e4,k+1.);
}`;
const POST = `#version 300 es
precision highp float; uniform sampler2D A,B; uniform vec2 size,at0; uniform vec3 hole; uniform float expo,glow,vign,fade; out vec4 o;
vec3 at(vec2 u,float l){ return textureLod(A,u,l).rgb; }
// 낮은 해상도로 그린 것을 키울 때: 아주 밝은 테두리가 계단으로 보이지 않게, 밝기를 눌러 둔 채 이웃 열여섯 칸을 이어 읽고 되돌린다
vec3 up(vec2 u){ ivec2 n=textureSize(A,0); if(float(n.x)>size.x*.97) return at(u,0.); vec2 p=u*vec2(n)-.5,i=floor(p),f=p-i; vec3 s=vec3(0);
  vec2 f2=f*f,f3=f2*f; vec2 w[4]=vec2[4]((-7.*f3+15.*f2-9.*f+1.)/18.,(21.*f3-36.*f2+16.)/18.,(-21.*f3+27.*f2+9.*f+1.)/18.,(7.*f3-6.*f2)/18.);
  for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec3 c=texelFetch(A,clamp(ivec2(i)+ivec2(x,y)-1,ivec2(0),n-1),0).rgb; s+=c/(1.+max(c.r,max(c.g,c.b)))*w[x].x*w[y].y; }
  s=clamp(s,0.,.98); return s/(1.-max(s.r,max(s.g,s.b))); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec2 u=(gl_FragCoord.xy-at0)/size; vec3 c=up(u),b=textureLod(B,u,0.).rgb; c=mix(c,b,glow)*expo;
  vec2 q=(u-.5)*2.; c*=1.-vign*smoothstep(.35,1.7,length(q)); c=max(c,0.); c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  c=clamp(c,0.,1.); c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); c+=(hash(gl_FragCoord.xy)+hash(gl_FragCoord.xy+17.3)-1.)*.006; float a=1.; if(hole.z>0.) a=1.-smoothstep(hole.z-1.4,hole.z,length(gl_FragCoord.xy-hole.xy)); o=vec4(c*fade,a); }`;

// 어두운 바탕에 꺾인 빛만 밝게. 왼쪽 위의 차가운 빛이 주인공이고 오른쪽의 따뜻한 빛이 모서리를 가른다
export const NIGHT = {
  mid: [.020, .050, .15], edge: [.003, .008, .03], fall: [0, 1.4, -.1, .15], dark: [.003, .006, .02], reach: .2, crisp: .3,
  lamps: [[125, 3.2, .4, 1.5, [1.2, 1.8, 2.3]], [-70, 2.2, .45, 1.3, [.05, .08, .40]], [22, 5, .35, 1.3, [1.9, 1.05, .5]], [215, 7, .4, 1.2, [.35, .12, .5]]],
  over: [[[-.4, .6, .8, .86], [4, 4.6, 5.4]], [[.6, -.3, .7, .93], [3, 2.3, 1.7]]],
};
// 돌림: 가로축 rx 만큼 눕히고, 세로축 ry, 화면 안에서 rz(도). 열 우선 3x3
export function turned(rx, ry, rz) {
  const r = Math.PI / 180, [cx, sx, cy, sy, cz, sz] = [Math.cos(rx * r), Math.sin(rx * r), Math.cos(ry * r), Math.sin(ry * r), Math.cos(rz * r), Math.sin(rz * r)];
  return [cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz, -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz, sy, -sx * cy, cx * cy];
}
export class Ice {
  constructor(canvas, share) {
    const g = this.g = share || canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!g) throw Error('WebGL2 를 쓸 수 없다');
    g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'); this.fine = !!(g.getExtension('OES_texture_float_linear') && g.getExtension('EXT_float_blend'));
    this.canvas = canvas; this.prog = {}; this.vao = g.createVertexArray(); this.n = 0; this.frame = 0; this.Q = this.build('', POST, true); this.haze = new Haze(g, 8, '(i<5?.2:.1333)'); this.use('');
  }
  build(defs, fs, whole) {
    const g = this.g, p = g.createProgram(), sh = []; for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, whole ? fs : '#version 300 es\n' + defs + fs]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); sh.push(h); }
    g.linkProgram(p); return { p, sh, u: null };
  }
  ready(q) { const g = this.g; if (q.u) return q; if (!g.getProgramParameter(q.p, g.LINK_STATUS)) throw Error(q.sh.map(h => g.getShaderInfoLog(h)).join('\n') + g.getProgramInfoLog(q.p)); q.u = {}; for (let i = 0; i < g.getProgramParameter(q.p, g.ACTIVE_UNIFORMS); i++) { const n = g.getActiveUniform(q.p, i).name; q.u[n.replace('[0]', '')] = g.getUniformLocation(q.p, n); } return q; }
  use(kind) { return this.prog[kind] ??= this.build(kind === 'cap' ? '#define DEEP\n#define SPLIT\n' : kind === 'deep' ? '#define DEEP\n' : '', FS); }
  // 성장 계산이 만든 지도를 올린다
  load(m) {
    const g = this.g, put = (t, W, H, i, f, d) => { if (!t.id) { t.id = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t.id); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); } else g.bindTexture(g.TEXTURE_2D, t.id);
      g.pixelStorei(g.UNPACK_ALIGNMENT, 2); if (t.W === W && t.H === H) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, W, H, f, g.HALF_FLOAT, d); else g.texImage2D(g.TEXTURE_2D, 0, i, W, H, 0, f, g.HALF_FLOAT, d); t.W = W; t.H = H; };
    g.activeTexture(g.TEXTURE0); put(this.t0 ??= {}, m.NU, m.NV, g.RGBA16F, g.RGBA, m.m0); if (m.m1) { put(this.t1 ??= {}, m.NU, m.NV, g.RG16F, g.RG, m.m1); put(this.t2 ??= {}, m.W2, m.V2, g.RGBA16F, g.RGBA, m.m2); put(this.t3 ??= {}, m.W2, m.V2, g.RGBA16F, g.RGBA, m.m3); } if (m.m4) put(this.t4 ??= {}, m.NU, m.NV, g.R16F, g.RED, m.m4); if (m.m5) put(this.t5 ??= {}, m.NU, m.NV, g.R16F, g.RED, m.m5); this.m = m;
  }
  target(w, h) {
    const g = this.g; if (this.tw === w && this.th === h) return; this.tw = w; this.th = h; this.n = 0; this.known = false; for (const [t, f] of [[this.T, this.F], [this.T2, this.F2]]) if (t) { g.deleteTexture(t); g.deleteFramebuffer(f); } for (const t of [this.D, this.D2]) if (t) g.deleteTexture(t); this.T2 = this.F2 = this.D = this.D2 = null; [this.T, this.F] = this.sheet(w, h);
  }
  sheet(w, h) {
    const g = this.g, T = g.createTexture(), F = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, T); g.texStorage2D(g.TEXTURE_2D, Math.min(9, 1 + Math.floor(Math.log2(Math.max(w, h)))), this.fine ? g.RGBA32F : g.RGBA16F, w, h); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    g.bindFramebuffer(g.FRAMEBUFFER, F); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, T, 0); return [T, F];
  }
  // 움직일 때 쓰는 자리: 색 옆에 깊이와 섞은 장수를 함께 적는다
  depth(F) { const g = this.g, D = g.createTexture(); g.bindTexture(g.TEXTURE_2D, D); g.texStorage2D(g.TEXTURE_2D, 1, g.RG16F, this.tw, this.th); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.bindFramebuffer(g.FRAMEBUFFER, F); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT1, g.TEXTURE_2D, D, 0); return D; }
  // 빛의 길을 times 번 더 따라가 섞는다. keep: 지난 그림을 몇 번치까지 믿을지(움직일 때는 작게)
  add(v, times = 1, keep = 1e9) {
    const g = this.g, m = this.m; if (!m) return; const cap = !!m.split, deep = m.tall, chase = keep < 1e6 && v.rot;
    if (chase) { g.activeTexture(g.TEXTURE0); if (!this.T2) [this.T2, this.F2] = this.sheet(this.tw, this.th); if (!this.D) { this.D = this.depth(this.F); this.D2 = this.depth(this.F2); this.known = false; } }
    const { p, u } = this.ready(this.use(cap ? 'cap' : deep ? 'deep' : '')), L = v.light || NIGHT;
    g.bindVertexArray(this.vao); g.disable(g.DEPTH_TEST); g.bindFramebuffer(g.FRAMEBUFFER, this.F); g.viewport(0, 0, this.tw, this.th); g.useProgram(p); for (let i = cap ? 4 : 3; i >= 0; i--) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, i && !deep ? null : this['t' + i].id); } g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, m.m5 ? this.t5.id : null); g.uniform1i(u.M5, 7); g.uniform1f(u.melt, m.m5 ? v.melt ?? 1 : -1); g.activeTexture(g.TEXTURE0);
    const one = (k, x) => u[k] && g.uniform1f(u[k], x), ease = (a, b) => a + (b - a) * m.deep, wr = m.wr, rn = Math.min(v.round ?? 4.5, .9 + m.tip * .011); g.uniform1i(u.M0, 0); if (u.M1) { g.uniform1i(u.M1, 1); g.uniform1i(u.M2, 2); g.uniform1i(u.M3, 3); g.uniform2f(u.dim2, m.W2, m.V2); } if (u.M4) g.uniform1i(u.M4, 4);
    g.uniform2f(u.size, this.tw, this.th); g.uniform2f(u.dim, m.NU, m.NV); g.uniform2fv(u.shift, v.shift || [0, 0]); g.uniformMatrix3fv(u.rot, false, v.rot || turned(0, 0, 0));
    one('ext', m.half); one('peak', m.peak); one('zs', v.zs ?? 1); one('rnd_', rn); one('wr', wr); one('lag', v.lag ?? -99); one('cut', m.split || 0); one('px', m.px); one('thin', Math.min(1.2, 1.7 * Math.max(m.low * (v.zs ?? 1) - wr, .12 * wr)));                                             // 더 나아가는 폭은 가장 얇은 판보다 작아야 판을 건너뛰지 않는다
     one('near', v.near ?? ease(.06, .34)); one('zoom', v.zoom ?? 1); one('wide', v.wide ?? m.half); one('lens', v.lens ?? .012); const young = Math.max(0, 1 - m.tip / 130); one('amb', young * 1.1); one('disp', v.disp ?? .015 * (1 - .8 * young)); one('dkr', L.reach); one('crisp', L.crisp); one('tint', deep && keep < 1e6 ? 1 - .85 * young : 1); g.uniform1i(u.extra, deep || keep > 1e6 ? 0 : Math.round((this.tw * this.th < 2e6 ? 3 : 2) * Math.min(1, young * 2.5)));       // 해상도가 낮을수록 점이 크게 보이므로 더 쓴다
    g.uniform3fv(u.mid, L.mid); g.uniform3fv(u.edge, L.edge); g.uniform3fv(u.dark, L.dark); g.uniform4fv(u.fall, L.fall); g.uniform1i(u.nlamp, L.lamps.length); g.uniform4fv(u.LA, L.lamps.flatMap(a => [a[0] * Math.PI / 180, a[1], a[2], a[3]])); g.uniform3fv(u.LC, L.lamps.flatMap(a => a[4].map(x => x * (v.dim ?? 1))));
    g.uniform1i(u.nover, L.over.length); if (L.over.length) { g.uniform4fv(u.OA, L.over.flatMap(a => a[0])); g.uniform3fv(u.OC, L.over.flatMap(a => a[1].map(x => x * ease(1, .35)))); }
    { g.uniform1i(u.PA, 5); g.uniform1i(u.PB, 6); one('past', 0); for (const i of [5, 6]) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, null); } g.activeTexture(g.TEXTURE0); }
    // 보는 자세와 자란 크기. 움직이는 동안에는 지난 화면을 자리마다 깊이를 따라 되짚어 섞는다
    const now = { rot: v.rot, at: [(v.wide ?? m.half) / (v.zoom ?? 1), (v.wide ?? m.half) * 5, ...(v.shift || [0, 0])], tip: Math.max(3, .5 + (v.tip ?? m.tip - Math.max(0, v.lag ?? 0))), top: Math.max(1, m.peak * (v.zs ?? 1)) };
    if (chase) {
      g.disable(g.BLEND);
      for (let i = 0; i < times; i++) {
        const a = this.seen || now; one('past', this.n < 1 ? 0 : keep); one('blind', this.known ? 0 : Math.min(this.n, keep)); g.uniformMatrix3fv(u.rot0, false, a.rot); g.uniform4fv(u.old, a.at); g.uniform4f(u.grown, now.tip, a.tip / now.tip, now.top, a.top / now.top); for (const [k, t] of [[5, this.T], [6, this.D]]) { g.activeTexture(g.TEXTURE0 + k); g.bindTexture(g.TEXTURE_2D, t); } g.activeTexture(g.TEXTURE0);
        g.bindFramebuffer(g.FRAMEBUFFER, this.F2); g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]); g.uniform1i(u.frame, this.frame = (this.frame + 1) & 0xffff); g.drawArrays(g.TRIANGLES, 0, 3); g.drawBuffers([g.COLOR_ATTACHMENT0]);
        [this.T, this.F, this.D, this.T2, this.F2, this.D2] = [this.T2, this.F2, this.D2, this.T, this.F, this.D]; this.n = Math.min(this.n + 1, keep); this.seen = now; this.known = true;
      }
      for (const k of [5, 6]) { g.activeTexture(g.TEXTURE0 + k); g.bindTexture(g.TEXTURE_2D, null); } g.activeTexture(g.TEXTURE0); return;
    }
    if (v.rot) { this.seen = now; if (this.n < 1) this.known = false; }
    g.enable(g.BLEND); g.blendFunc(g.CONSTANT_ALPHA, g.ONE_MINUS_CONSTANT_ALPHA); this.n = Math.min(this.n, keep);
    for (let i = 0; i < times; i++) { g.blendColor(0, 0, 0, 1 / (this.n + 1)); g.uniform1i(u.frame, this.frame = (this.frame + 1) & 0xffff); g.drawArrays(g.TRIANGLES, 0, 3); this.n = Math.min(this.n + 1, keep); } g.disable(g.BLEND);
  }
  show(o = {}, fb = null, box) {
    const g = this.g, { p, u } = this.ready(this.Q), [x, y, w, h] = box || [0, 0, this.canvas.width, this.canvas.height]; g.bindVertexArray(this.vao); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.T); g.generateMipmap(g.TEXTURE_2D); const B = this.haze.make(this.T, w, h); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, B); g.activeTexture(g.TEXTURE0); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.viewport(x, y, w, h); g.useProgram(p);
    g.uniform1i(u.A, 0); g.uniform1i(u.B, 1); g.uniform2f(u.size, w, h); g.uniform2f(u.at0, x, y); g.uniform3fv(u.hole, o.hole || [0, 0, 0]); if (o.hole) { g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); } g.uniform1f(u.expo, o.expo ?? 1.3); g.uniform1f(u.glow, o.glow ?? .06); g.uniform1f(u.vign, o.vign ?? .2); g.uniform1f(u.fade, o.fade ?? 1); g.drawArrays(g.TRIANGLES, 0, 3); g.disable(g.BLEND);
  }
}
