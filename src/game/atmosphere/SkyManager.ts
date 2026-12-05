import {
  Color3,
  DefaultRenderingPipeline,
  DirectionalLight,
  Effect,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from '@babylonjs/core';
import type {
  AtmosphereStudioConfig,
  CloudsFogStudioConfig,
  LightingStudioConfig,
} from '../world/StudioConfig';
import type { WorldConfig } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import { AtmosphericLighting } from './AtmosphericLighting';
import {
  computeCinematicSkyFrame,
  getSkyRaymarchQuality,
  resolveCinematicSkyParams,
  type CinematicSkyFrameOutput,
  type CinematicSkyParams,
  type CinematicSkyPresetId,
} from './CinematicSkyModel';
import {
  createCinematicSkyNoiseTextures,
  type CinematicSkyNoiseTextures,
} from './CinematicSkyNoise';
import { CloudSystem, computeCloudVisualParams } from './CloudSystem';
import { ProceduralSkyIBL } from './ProceduralSkyIBL';
import { SunSystem, type SunProfile, type TimeOfDayPreset } from './SunSystem';

const D2R = Math.PI / 180;

const CIN_SKY_FLOATS = [
  'uTime',
  'uRay',
  'uMie',
  'uG',
  'uOzone',
  'uSunI',
  'uMoonI',
  'uSunSize',
  'uNight',
  'uCover',
  'uType',
  'uDens',
  'uBase',
  'uThick',
  'uScale',
  'uErode',
  'uAmbK',
  'uSilver',
  'uEvolve',
  'uCirrus',
  'uAlto',
  'uRain',
  'uFlash',
  'uBoltAz',
  'uBoltOn',
  'uBoltSeed',
  'uSea',
  'uSteps',
  'uAtmN',
] as const;

const CIN_SKY_VEC3 = [
  'uSun',
  'uMoon',
  'uLDir',
  'uLCol',
  'uLHi',
  'uAmb',
  'uSunDisc',
  'uTwiA',
  'uTwiB',
] as const;

let skyShadersRegistered = false;
function ensureSkyShaders(): void {
  if (skyShadersRegistered) return;
  skyShadersRegistered = true;

  // Volumetric WebGL2 Cinematic Sky Shader (from babylon-sky-playground)
  Effect.ShadersStore['cinSkyVertexShader'] = `precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(){
  vDir=position;
  gl_Position=worldViewProjection*vec4(position,1.);
}`;

  Effect.ShadersStore['cinSkyFragmentShader'] = `precision highp float;
precision highp sampler3D;
varying vec3 vDir;
uniform sampler3D uShape;
uniform sampler3D uDetail;
uniform vec3 uSun,uMoon,uLDir,uLCol,uLHi,uAmb,uSunDisc,uTwiA,uTwiB;
uniform vec2 uOff;
uniform float uTime,uRay,uMie,uG,uOzone,uSunI,uMoonI,uSunSize,uNight,uCover,uType,uDens,uBase,uThick,uScale,uErode,uAmbK,uSilver,uEvolve,uCirrus,uAlto,uRain,uFlash,uBoltAz,uBoltOn,uBoltSeed,uSea,uSteps,uAtmN;
#define PI 3.14159265
#define MAXS 128
float sat(float x){return clamp(x,0.,1.);}
float remap(float v,float a,float b,float c,float d){return c+(v-a)/(b-a+1e-5)*(d-c);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn1(float x,float s){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h12(vec2(i,s)),h12(vec2(i+1.,s)),f);}
float phHG(float mu,float g){float g2=g*g;return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*mu,1.5));}

/* ---------------- atmosphere: single scattering, Rayleigh + Mie + ozone ---------------- */
const float Rg=6360.;
const float Ra=6420.;
const vec3 bR=vec3(5.8e-3,13.5e-3,33.1e-3);
const vec3 bO=vec3(.65e-3,1.881e-3,.085e-3);
vec2 raySph(vec3 p,vec3 d,float R){float b=dot(p,d),c=dot(p,p)-R*R,D=b*b-c;if(D<0.)return vec2(-1.);float s=sqrt(D);return vec2(-b-s,-b+s);}
float phM(float mu,float g){float g2=g*g;return 3./(8.*PI)*((1.-g2)*(1.+mu*mu))/((2.+g2)*pow(1.+g2-2.*g*mu,1.5));}
float phR(float mu){return 3./(16.*PI)*(1.+mu*mu);}
vec3 atmo(vec3 rd,vec3 L,float I,float jit){
 vec3 p0=vec3(0.,Rg+.002,0.);
 float tmax=raySph(p0,rd,Ra).y;
 float mu=dot(rd,L);
 vec3 sR=vec3(0.),sM=vec3(0.);float odR=0.,odM=0.,odO=0.;
 for(int i=0;i<24;i++){
  if(float(i)>=uAtmN)break;
  float u0=float(i)/uAtmN,u1=float(i+1)/uAtmN;
  float t0=tmax*u0*u0,t1=tmax*u1*u1,tm=mix(t0,t1,jit),ds=t1-t0;
  vec3 p=p0+rd*tm;float r=length(p),h=r-Rg;
  float dR=exp(-h/8.)*ds,dM=exp(-h/1.2)*ds,dO=max(0.,1.-abs(h-25.)/15.)*ds;
  odR+=dR;odM+=dM;odO+=dO;
  float k=Rg/r,ch=-sqrt(max(1.-k*k,0.));
  if(dot(p,L)/r<ch)continue;
  float lt=raySph(p,L,Ra).y;
  float lR=0.,lM=0.,lO=0.;
  for(int j=0;j<5;j++){
   float a0=float(j)/5.,a1=float(j+1)/5.;
   float s0=lt*a0*a0,s1=lt*a1*a1,sm=.5*(s0+s1),sd=s1-s0;
   float hh=length(p+L*sm)-Rg;
   lR+=exp(-hh/8.)*sd;lM+=exp(-hh/1.2)*sd;lO+=max(0.,1.-abs(hh-25.)/15.)*sd;}
  vec3 tau=bR*uRay*(odR+lR)+vec3(21e-3*1.11)*uMie*(odM+lM)+bO*uOzone*(odO+lO);
  vec3 att=exp(-tau);
  sR+=dR*att;sM+=dM*att;}
 return I*(sR*bR*uRay*phR(mu)+sM*vec3(21e-3)*uMie*phM(mu,uG));}

/* ---------------- volumetric clouds (units: km) ---------------- */
float wmask(vec2 xz){return texture(uShape,vec3((xz+uOff)*(.011/uScale),.37)).r;}
float cdens(vec3 p,bool det,float wm){
 float h=(p.y-uBase)/uThick;
 if(h<0.||h>1.)return 0.;
 float cov=clamp(uCover+(wm-.74)*1.4,0.,1.)*step(.01,uCover);
 float wt=sat((wm-.62)*4.);
 float tm=mix(.3,mix(.5,.95,wt),smoothstep(0.,.5,uType));
 tm=mix(tm,mix(.8,1.,wt),smoothstep(.55,1.,uType));
 float prof=smoothstep(0.,.08,h)*(1.-smoothstep(tm-.3,tm,h));
 vec3 q=vec3(p.x+uOff.x,p.y*.8,p.z+uOff.y)*(.1/uScale);
 q.y+=uTime*.0006*uEvolve;
 vec4 s=texture(uShape,q);
 float wf=dot(s.gba,vec3(.625,.25,.125));
 float base=sat(remap(s.r,wf-1.,1.,0.,1.));
 float thr=mix(.965,.70,cov)+(1.-prof)*.2;
 float d=sat(remap(base,thr,.95,0.,1.))*smoothstep(0.,.06,h)*(1.-smoothstep(.92,1.,h));
 if(det&&d>0.){
  vec3 dq=vec3(p.x+uOff.x*1.2,p.y,p.z+uOff.y*1.2)*(.55/uScale);
  dq.y+=uTime*.003*uEvolve;
  vec3 dd=texture(uDetail,dq).rgb;
  float df=dot(dd,vec3(.625,.25,.125));
  float md=mix(df,1.-df,sat(h*4.));
  d=max(remap(d,md*uErode*.55,1.,0.,1.),0.);}
 return d;}

vec4 clouds(vec3 rd,vec3 L,vec3 Lc,vec3 amb,float jit,out float tEntry){
 tEntry=0.;
 if(rd.y<.03||uCover<.015)return vec4(0.,0.,0.,1.);
 float y0=.002;
 float t0=(uBase-y0)/rd.y,t1=(uBase+uThick-y0)/rd.y;
 float tEnd=min(t1,t0+16.);
 tEntry=t0;
 float dt=(tEnd-t0)/uSteps,t=t0+dt*jit,T=1.;vec3 col=vec3(0.);
 float mu=dot(rd,L);
 float g1=.5+.3*uSilver;
 vec3 bp=vec3(sin(uBoltAz),0.,cos(uBoltAz))*4.;bp.y=uBase+uThick*.35;
 for(int i=0;i<MAXS;i++){
  if(float(i)>=uSteps||T<.015)break;
  vec3 p=rd*t;p.y+=y0;
  float wm=wmask(p.xz);
  float d=cdens(p,true,wm);
  if(d>.002){
   float sk=uDens*12.,sg=d*sk;
   float od=0.,ls=.07;vec3 lp=p;
   for(int j=0;j<6;j++){lp+=L*ls;od+=cdens(lp,false,wm)*sk*ls;ls*=1.85;}
   float sun=0.,a=1.,b=1.,c=1.;
   for(int k=0;k<4;k++){
    float ph=mix(phHG(mu,g1*c),phHG(mu,-.25*c),.3)*4.*PI;
    sun+=b*ph*exp(-od*a);
    a*=.5;b*=.5;c*=.5;}
   float hh=sat((p.y-uBase)/uThick);
   vec3 S=Lc*sun*.55+amb*uAmbK*mix(.55,1.1,hh);
   S+=vec3(.62,.72,1.)*uFlash*(.35+3.*exp(-length(p-bp)*.6));
   float tr=exp(-sg*dt);
   col+=T*S*(1.-tr);T*=tr;}
  t+=dt;}
 float fd=smoothstep(.03,.17,rd.y);
 return vec4(col*fd,mix(1.,T,fd));}

vec4 hiClouds(vec3 rd,vec3 L,vec3 Lh,vec3 amb){
 if(rd.y<.02)return vec4(0.,0.,0.,1.);
 float mu=dot(rd,L),fade=smoothstep(.02,.2,rd.y);
 vec3 col=vec3(0.);float T=1.;
 vec2 pc=rd.xz/rd.y*9.;
 vec3 q=vec3((pc.x+uOff.x*.7)*.035,pc.y*.11,.31);
 q.xy+=(texture(uShape,vec3(pc*.012+uOff*.01,.62)).gb-.5)*.35;
 float n=texture(uShape,q).r*.6+texture(uShape,q*2.7+.17).r*.4;
 float c=smoothstep(.72,.9,n+(uCirrus-.5)*.35)*min(1.,uCirrus*1.5)*fade*.85;
 float fw=pow(sat(mu),3.);
 col+=T*c*(Lh*(.35+1.2*fw)+amb*.6);T*=1.-c*.75;
 vec2 pa=rd.xz/rd.y*4.6;
 vec3 qa=vec3((pa+uOff*.9)*.085,.83);
 float d0=texture(uShape,qa).r;
 vec2 sd=normalize(L.xz+1e-4)*.04;
 float d1=texture(uShape,vec3(qa.xy+sd,.83)).r;
 float ca=smoothstep(mix(.78,.52,uAlto),mix(.92,.68,uAlto),d0)*step(.01,uAlto)*fade;
 float edge=sat(.5+(d0-d1)*6.);
 vec3 ac=mix(amb*.55,Lh*1.05+amb*.4,edge);
 col+=T*ca*ac;T*=1.-ca*.8;
 return vec4(col,T);}

void main(){
 vec3 v=normalize(vDir);
 float jit=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec3 vv=v;float F=1.;vec3 deep=vec3(0.);
 if(v.y<0.){
  if(uSea>.001){
   float tt=2./max(-v.y,.0004);
   vec2 w=v.xz*tt;
   float am=.28*uSea/(1.+tt*.0025);
   vec2 g1=texture(uDetail,vec3(w*.05+uOff*3.,uTime*.02)).rg-.5;
   vec2 g2=texture(uDetail,vec3(w*.23-uOff*2.,uTime*.035+.3)).rg-.5;
   vec3 n=normalize(vec3((g1.x+g2.x*.6)*am*2.,1.,(g1.y+g2.y*.6)*am*2.));
   vec3 r=reflect(v,n);r.y=abs(r.y)+.0015;vv=normalize(r);
   F=.02+.98*pow(1.-clamp(dot(-v,n),0.,1.),5.);
   deep=(uAmb*1.1+uLCol*.12*max(uLDir.y,0.))*vec3(.05,.2,.24);
  }else{
   vv=vec3(v.x,.002,v.z);vv=normalize(vv);
  }
 }
 float cs=dot(vv,uSun);
 vec3 sky=vec3(0.);
 if(uSunI>.001)sky+=atmo(vv,uSun,uSunI,jit);
 if(uMoonI>.0003)sky+=atmo(vv,uMoon,uMoonI,jit);
 sky+=vec3(.0035,.006,.014)*uNight*(1.-.6*smoothstep(0.,.4,vv.y));
 float hzf=1.-clamp(vv.y,0.,1.);
 float side=.5+.5*dot(normalize(vv.xz+1e-4),normalize(uSun.xz+1e-4));
 sky+=uTwiA*(.35+.65*pow(hzf,3.))*(.6+.4*side)+uTwiB*pow(hzf,6.)*pow(side,3.);
 float tE;
 vec4 lo=clouds(vv,uLDir,uLCol,uAmb,jit,tE);
 vec4 hc=hiClouds(vv,uLDir,uLHi,uAmb);
 float aer=exp(-tE*(.010+.012*uMie));
 lo.rgb=lo.rgb*aer+sky*(1.-aer)*(1.-lo.a);
 vec3 add=vec3(0.);
 float ang=acos(clamp(cs,-1.,1.)),R=.0047*uSunSize;
 float lr=ang/R,ld=1.-.55*(1.-sqrt(max(1.-lr*lr,0.)));
 add+=uSunDisc*(1.-smoothstep(R*.9,R,ang))*ld*step(0.,vv.y);
 add+=uSunDisc*(.012*exp(-ang*90.)+.0015*exp(-ang*14.));
 float cr=uCirrus*.4+uAlto*.1;
 vec3 rq=(vec3(ang)-vec3(.372,.384,.396))/.011;
 vec3 ring=exp(-rq*rq);
 add+=uSunDisc*.035*ring*cr;
 float mdot=dot(vv,uMoon),illum=.5*(1.-dot(uSun,uMoon)),mvis=mix(.15,1.,uNight);
 vec3 mt=normalize(cross(vec3(0.,1.,0.),uMoon)+vec3(1e-5,0.,0.));
 vec3 mb=cross(uMoon,mt);
 float MR=.0092;
 vec2 mp=vec2(dot(vv,mt),dot(vv,mb))/MR;
 float mr2=dot(mp,mp);
 if(mdot>.99&&mr2<1.){
  vec3 mn=vec3(mp,sqrt(1.-mr2));
  vec3 Ls=normalize(vec3(dot(uSun,mt),dot(uSun,mb),dot(uSun,uMoon)));
  float lit=sat(dot(mn,Ls));
  float maria=smoothstep(.72,.82,texture(uShape,vec3(mp*.35+.5,.2)).r);
  add+=vec3(1.,.96,.88)*((.85-.4*maria)*lit*2.6+.05)*(1.-smoothstep(.9,1.,mr2))*mvis;}
 float ma=acos(clamp(mdot,-1.,1.));
 add+=vec3(.8,.9,1.)*(exp(-ma*45.)*.05+exp(-ma*9.)*.004)*illum*mvis;
 add+=vec3(.9,.95,1.)*.02*ring.g*cr*illum*mvis;
 if(uNight>.02&&vv.y>0.){
  float sv=0.;
  vec3 c1=floor(vv*520.);float h1=h13(c1);
  if(h1>.992){vec3 f=fract(vv*520.)-.5-(vec3(h13(c1+1.),h13(c1+2.),h13(c1+3.))-.5)*.6;
   sv+=(1.-smoothstep(0.,.16,length(f)))*(.4+3.*pow(h13(c1+4.),3.))*(1.+.25*sin(uTime*(3.+h1*40.)+h1*100.));}
  vec3 c2=floor(vv*1100.);float h2=h13(c2+9.);
  if(h2>.988){vec3 f=fract(vv*1100.)-.5-(vec3(h13(c2+1.),h13(c2+2.),h13(c2+3.))-.5)*.6;sv+=(1.-smoothstep(0.,.2,length(f)))*.35;}
  float band=dot(vv,normalize(vec3(.35,.8,.45)));
  float mw=exp(-band*band/.012)*(.4+.9*texture(uShape,vv*1.7+.5).r)*(1.-.6*smoothstep(.5,.75,texture(uDetail,vv*2.3).g));
  add+=(vec3(.85,.9,1.)*sv+vec3(.5,.55,.75)*mw*.05+vec3(.9,.7,.5)*mw*.012)*uNight*smoothstep(0.,.15,vv.y);}
 vec3 col=hc.rgb+hc.a*(sky+add);
 col=lo.rgb+lo.a*col;
 if(uRain>.01&&v.y>-.01){
  float tn=max(v.y,.003)/length(v.xz+1e-4);
  vec2 hd=normalize(v.xz+1e-4);
  float m=smoothstep(.72,.9,wmask(hd*7.))*uRain;
  float v1=1.-smoothstep(uBase/7.*.5,uBase/7.*1.05,tn);
  float streak=texture(uDetail,vec3(atan(hd.x,hd.y)*5.,tn*3.,uTime*.05)).b;
  vec3 rc=(uAmb*1.1+uLCol*.04)*vec3(.9,.95,1.);
  col=mix(col,rc,m*v1*(.45+.5*streak)*.75);}
 if(uBoltOn>.5){
  float az=atan(v.x,v.z),el=asin(clamp(v.y,-1.,1.));
  float dx=az-uBoltAz;dx-=2.*PI*floor((dx+PI)/(2.*PI));dx*=cos(el);
  float j=(vn1(el*14.,uBoltSeed)-.5)*.045+(vn1(el*45.,uBoltSeed+3.)-.5)*.014+(vn1(el*120.,uBoltSeed+7.)-.5)*.004;
  float dd=abs(dx-j);
  float top=atan(uBase/4.5);
  float bm=smoothstep(0.,.03,el)*(1.-smoothstep(top*.7,top,el));
  col+=vec3(.78,.86,1.)*(18./(1.+pow(dd/.0011,2.))+exp(-dd/.03)*.45)*bm;}
 if(v.y<0.){
  if(uSea>.001)col=mix(deep,col,F);
  else col=mix(col,(uAmb*1.2+uTwiA*.6)*0.85,smoothstep(0.,-.35,v.y));
 }
 gl_FragColor=vec4(max(col,0.),1.);}`;

  // Lightweight fallback shader for NullEngine / unit tests
  Effect.ShadersStore['proceduralAtmosphereVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    varying vec3 vLocalDir;
    void main(void) {
      gl_Position = worldViewProjection * vec4(position, 1.0);
      vLocalDir = normalize(position);
    }
  `;

  Effect.ShadersStore['proceduralAtmosphereFragmentShader'] = `
    precision highp float;
    varying vec3 vLocalDir;
    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    void main(void) {
      float y = normalize(vLocalDir).y;
      vec3 c = mix(uTopColor, uHorizonColor, pow(1.0 - clamp(y, 0.0, 1.0), 2.0));
      c = mix(c, uGroundColor, clamp(-y * 3.0, 0.0, 1.0));
      gl_FragColor = vec4(c, 1.0);
    }
  `;
}

export interface SkyManagerBindings {
  scene: Scene;
  sunLight: DirectionalLight | null;
  hemiLight: HemisphericLight | null;
  defaultPipeline?: DefaultRenderingPipeline | null;
  baseSunDirection: readonly [number, number, number];
  baseSunIntensity: number;
  baseHemiIntensity: number;
  biome: BiomeKind;
  config: WorldConfig;
}

export function computeSkyPalette(
  weather: WorldWeatherState,
  timeOfDay: TimeOfDayPreset
): { top: RgbTuple; horizon: RgbTuple; ground: RgbTuple } {
  let top: RgbTuple = [...weather.skyTopColor];
  let horizon: RgbTuple = [...weather.skyHorizonColor];
  let ground: RgbTuple = [...weather.fogColor];

  if (timeOfDay === 'sunrise') {
    top = [top[0] * 0.8 + 0.08, top[1] * 0.78 + 0.08, top[2] * 0.85 + 0.1];
    horizon = [
      Math.min(1, horizon[0] * 0.65 + 0.34),
      Math.min(1, horizon[1] * 0.68 + 0.19),
      Math.min(1, horizon[2] * 0.72 + 0.1),
    ];
    ground = [
      Math.min(1, ground[0] * 0.75 + 0.2),
      Math.min(1, ground[1] * 0.75 + 0.14),
      Math.min(1, ground[2] * 0.75 + 0.1),
    ];
  } else if (timeOfDay === 'sunset') {
    top = [top[0] * 0.75 + 0.12, top[1] * 0.64 + 0.05, top[2] * 0.82 + 0.08];
    horizon = [
      Math.min(1, horizon[0] * 0.6 + 0.38),
      Math.min(1, horizon[1] * 0.55 + 0.16),
      Math.min(1, horizon[2] * 0.65 + 0.08),
    ];
    ground = [
      Math.min(1, ground[0] * 0.7 + 0.24),
      Math.min(1, ground[1] * 0.7 + 0.12),
      Math.min(1, ground[2] * 0.7 + 0.08),
    ];
  } else if (timeOfDay === 'overcast') {
    top = [
      top[0] * 0.45 + 0.16,
      top[1] * 0.45 + 0.19,
      top[2] * 0.45 + 0.24,
    ];
    horizon = [
      horizon[0] * 0.45 + 0.32,
      horizon[1] * 0.45 + 0.35,
      horizon[2] * 0.45 + 0.39,
    ];
  }

  return { top, horizon, ground };
}

function interpolateSkyParams(
  from: CinematicSkyParams,
  to: CinematicSkyParams,
  e: number
): CinematicSkyParams {
  const dh = ((to.hour - from.hour + 36) % 24) - 12;
  const hour = ((from.hour + dh * e) % 24 + 24) % 24;
  const dWind = ((to.windDir - from.windDir + 540) % 360) - 180;
  const windDir = ((from.windDir + dWind * e) % 360 + 360) % 360;
  const lerp = (a: number, b: number) => a + (b - a) * e;
  return {
    hour,
    heading: lerp(from.heading, to.heading),
    lat: lerp(from.lat, to.lat),
    season: lerp(from.season, to.season),
    moonPhase: lerp(from.moonPhase, to.moonPhase),
    sunSize: lerp(from.sunSize, to.sunSize),
    ray: lerp(from.ray, to.ray),
    mie: lerp(from.mie, to.mie),
    mieG: lerp(from.mieG, to.mieG),
    ozone: lerp(from.ozone, to.ozone),
    cover: lerp(from.cover, to.cover),
    type: lerp(from.type, to.type),
    dens: lerp(from.dens, to.dens),
    base: lerp(from.base, to.base),
    thick: lerp(from.thick, to.thick),
    scale: lerp(from.scale, to.scale),
    erode: lerp(from.erode, to.erode),
    ambK: lerp(from.ambK, to.ambK),
    silver: lerp(from.silver, to.silver),
    wind: lerp(from.wind, to.wind),
    windDir,
    evolve: lerp(from.evolve, to.evolve),
    cirrus: lerp(from.cirrus, to.cirrus),
    alto: lerp(from.alto, to.alto),
    lightning: lerp(from.lightning, to.lightning),
    rain: lerp(from.rain, to.rain),
    sea: lerp(from.sea, to.sea),
  };
}

export class SkyManager {
  private scene: Scene;
  private skyDome: Mesh;
  private skyMat: ShaderMaterial;
  private noiseTextures: CinematicSkyNoiseTextures | null = null;
  private volumetricActive = false;

  private sunSystem: SunSystem;
  private cloudSystem: CloudSystem;
  private atmosphericLighting: AtmosphericLighting;
  private skyIbl: ProceduralSkyIBL;
  private biome: BiomeKind;
  private config: WorldConfig;

  private readonly cloudOffsetVec = new Vector2(0, 0);
  private readonly dirScratch = new Vector3();
  private readonly posScratch = new Vector3();

  private elapsedSkyTime = 0;
  private liveParams: CinematicSkyParams | null = null;
  private transition: {
    from: CinematicSkyParams;
    elapsed: number;
    duration: number;
  } | null = null;
  private lastSkyPreset: CinematicSkyPresetId | null = null;
  private timelapseHour: number | null = null;

  // Lightning bolt & sheet flash visual state
  private nextStrikeTime = 2.5;
  private strikeStartTime = -9;
  private boltAzimuth = 0;
  private boltSeed = 1;
  private prevExternalFlash = 0;

  private latestSunProfile: SunProfile | null = null;
  private latestSkyFrame: CinematicSkyFrameOutput | null = null;

  constructor(bindings: SkyManagerBindings) {
    ensureSkyShaders();
    this.scene = bindings.scene;
    this.biome = bindings.biome;
    this.config = bindings.config;

    this.noiseTextures = createCinematicSkyNoiseTextures(bindings.scene);
    this.volumetricActive = this.noiseTextures !== null;

    this.skyDome = MeshBuilder.CreateSphere(
      'procedural-sky-dome',
      {
        diameter: 1000,
        segments: bindings.config.qualityTier === 'low' ? 16 : 24,
        sideOrientation: Mesh.BACKSIDE,
      },
      bindings.scene
    );
    this.skyDome.isPickable = false;
    this.skyDome.infiniteDistance = true;
    this.skyDome.alwaysSelectAsActiveMesh = true;
    this.skyDome.renderingGroupId = 0;

    if (this.volumetricActive && this.noiseTextures) {
      const mat = new ShaderMaterial(
        'cinematic-sky-shader-mat',
        bindings.scene,
        { vertex: 'cinSky', fragment: 'cinSky' },
        {
          attributes: ['position'],
          uniforms: ['worldViewProjection', 'uOff', ...CIN_SKY_FLOATS, ...CIN_SKY_VEC3],
          samplers: ['uShape', 'uDetail'],
          needAlphaBlending: false,
        }
      );
      mat.setTexture('uShape', this.noiseTextures.shapeTex);
      mat.setTexture('uDetail', this.noiseTextures.detailTex);
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      mat.onError = (_effect, err) => {
        console.error('[CinematicSky Shader Error]', err);
      };
      this.skyMat = mat;
    } else {
      const mat = new ShaderMaterial(
        'procedural-sky-shader-mat',
        bindings.scene,
        { vertex: 'proceduralAtmosphere', fragment: 'proceduralAtmosphere' },
        {
          attributes: ['position'],
          uniforms: ['worldViewProjection', 'uTopColor', 'uHorizonColor', 'uGroundColor'],
          needAlphaBlending: false,
        }
      );
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      this.skyMat = mat;
    }
    this.skyDome.material = this.skyMat;

    this.sunSystem = new SunSystem();
    this.sunSystem.attach(
      bindings.sunLight,
      bindings.baseSunDirection,
      bindings.baseSunIntensity
    );

    this.atmosphericLighting = new AtmosphericLighting();
    this.atmosphericLighting.attach({
      scene: bindings.scene,
      sunLight: bindings.sunLight,
      hemiLight: bindings.hemiLight,
      defaultPipeline: bindings.defaultPipeline,
      baseSunIntensity: bindings.baseSunIntensity,
      baseHemiIntensity: bindings.baseHemiIntensity,
    });

    this.cloudSystem = new CloudSystem(
      bindings.scene,
      bindings.config.qualityTier,
      bindings.config.cloudDriftScale
    );
    this.cloudSystem.setVolumetricActive(this.volumetricActive);
    this.skyIbl = new ProceduralSkyIBL(bindings.scene);
  }

  public setLevelLighting(
    biome: BiomeKind,
    baseSunDirection: readonly [number, number, number],
    baseSunIntensity: number,
    baseHemiIntensity: number
  ): void {
    this.biome = biome;
    this.sunSystem.setBaseLevelSun(baseSunDirection, baseSunIntensity);
    this.atmosphericLighting.setBaseIntensities(baseSunIntensity, baseHemiIntensity);
  }

  public setPipeline(pipeline: DefaultRenderingPipeline | null): void {
    this.atmosphericLighting.setPipeline(pipeline);
  }

  public setTimeOfDay(preset: TimeOfDayPreset, transitionSeconds = 1.4): void {
    const prev = this.sunSystem.getTimeOfDay();
    this.sunSystem.setTimeOfDay(preset);
    if (prev !== preset && this.liveParams) {
      this.timelapseHour = null;
      this.triggerSmoothTransition(transitionSeconds);
    }
  }

  public getTimeOfDay(): TimeOfDayPreset {
    return this.sunSystem.getTimeOfDay();
  }

  public triggerSmoothTransition(durationSeconds: number): void {
    if (!this.liveParams) return;
    this.transition = {
      from: { ...this.liveParams },
      elapsed: 0,
      duration: Math.max(0, durationSeconds),
    };
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.config = config;
    this.cloudSystem.applyQualityTier(config.qualityTier, config.cloudDriftScale);
  }

  public getSkyMesh(): Mesh {
    return this.skyDome;
  }

  public getCloudMeshes(): Mesh[] {
    return this.volumetricActive ? [] : this.cloudSystem.getCloudMeshes();
  }

  public getLatestSunProfile(): SunProfile | null {
    return this.latestSunProfile;
  }

  public getLatestSkyFrame(): CinematicSkyFrameOutput | null {
    return this.latestSkyFrame;
  }

  public getCurrentSkyHour(): number {
    return this.liveParams?.hour ?? 14.3;
  }

  public update(
    weather: WorldWeatherState,
    windX: number,
    windZ: number,
    dt: number,
    lightningFlash = 0,
    studio?: {
      atmosphere?: Partial<AtmosphereStudioConfig>;
      lighting?: Partial<LightingStudioConfig>;
      cloudsAndFog?: Partial<CloudsFogStudioConfig>;
      baseBloomEnabled?: boolean;
    }
  ): SunProfile {
    const clampedDt = Math.max(0, Math.min(0.1, dt));
    this.elapsedSkyTime += clampedDt;

    const tod = this.sunSystem.getTimeOfDay();
    const cf = studio?.cloudsAndFog;
    const atm = studio?.atmosphere;

    const skyWeather: WorldWeatherState = cf
      ? {
          ...weather,
          cloudCoverage:
            cf.cloudCoverageOverride !== undefined && cf.cloudCoverageOverride !== null
              ? cf.cloudCoverageOverride
              : weather.cloudCoverage,
          cloudDensity:
            cf.cloudDensityOverride !== undefined && cf.cloudDensityOverride !== null
              ? cf.cloudDensityOverride
              : weather.cloudDensity,
          fogColor: cf.fogColorOverride ? [...cf.fogColorOverride] : weather.fogColor,
        }
      : weather;

    // Detect Sky Preset transitions
    const nextPreset = atm?.skyPreset ?? null;
    if (nextPreset !== this.lastSkyPreset && this.liveParams) {
      this.lastSkyPreset = nextPreset;
      this.timelapseHour = null;
      this.triggerSmoothTransition(atm?.timeTransitionSeconds ?? 1.4);
    } else {
      this.lastSkyPreset = nextPreset;
    }

    const targetParams = resolveCinematicSkyParams(skyWeather, tod, this.biome, {
      atmosphere: atm,
      cloudsAndFog: cf,
    });

    if (!this.liveParams) {
      this.liveParams = { ...targetParams };
    } else if (this.transition) {
      const tr = this.transition;
      tr.elapsed += clampedDt;
      const p = tr.duration > 0 ? Math.min(1, tr.elapsed / tr.duration) : 1;
      const e = p * p * (3 - 2 * p);
      this.liveParams = interpolateSkyParams(tr.from, targetParams, e);
      if (p >= 1) {
        this.transition = null;
      }
    } else {
      this.liveParams = { ...targetParams };
    }

    // Time-lapse advancement
    const timelapse = atm?.skyTimelapseSpeed ?? 0;
    if (timelapse > 0.001 && !this.transition) {
      if (this.timelapseHour === null) {
        this.timelapseHour = this.liveParams.hour;
      }
      this.timelapseHour = (this.timelapseHour + clampedDt * timelapse) % 24;
      this.liveParams = { ...this.liveParams, hour: this.timelapseHour };
    } else if (timelapse <= 0.001) {
      this.timelapseHour = null;
    }

    const activeParams = this.liveParams;
    const frame = computeCinematicSkyFrame(
      activeParams,
      atm?.sunElevationDegOverride,
      atm?.sunAzimuthDegOverride
    );
    this.latestSkyFrame = frame;

    // Derive SunProfile synchronized with physical sky output so Fog/Water/Terrain agree
    const sunProfile = this.sunSystem.update(skyWeather, lightningFlash, clampedDt, atm);
    const syncedSunColor: RgbTuple = atm?.sunColorOverride
      ? [...atm.sunColorOverride]
      : [
          frame.keyColorNormalized[0] * 0.72 + skyWeather.sunColor[0] * 0.28,
          frame.keyColorNormalized[1] * 0.72 + skyWeather.sunColor[1] * 0.28,
          frame.keyColorNormalized[2] * 0.72 + skyWeather.sunColor[2] * 0.28,
        ];

    const syncedProfile: SunProfile = this.volumetricActive
      ? {
          ...sunProfile,
          lightDirection: frame.lightDirection,
          skyDirection: frame.keyDir,
          elevationRad: Math.asin(Math.max(-1, Math.min(1, frame.keyDir[1]))),
          sunColor: syncedSunColor,
          haloColor: frame.twiB[0] > 0.02 ? [1.0, 0.58, 0.34] : sunProfile.haloColor,
          sunVisibility: Math.max(
            0,
            Math.min(1, (1 - activeParams.cover * 0.75) * (1 - frame.night * 0.85))
          ),
        }
      : sunProfile;
    this.latestSunProfile = syncedProfile;

    // Drive directional light orientation, shadow camera & tint cleanly
    if (this.volumetricActive && this.sunSystem && bindingsHasSunLight(this.scene, this.sunSystem)) {
      const sunLight = this.scene.lights.find((l) => l instanceof DirectionalLight) as
        | DirectionalLight
        | undefined;
      if (sunLight) {
        this.dirScratch.set(
          frame.lightDirection[0],
          frame.lightDirection[1],
          frame.lightDirection[2]
        );
        sunLight.direction.copyFrom(this.dirScratch);
        this.posScratch.set(
          frame.keyDir[0] * 125,
          Math.max(26, frame.keyDir[1] * 125),
          frame.keyDir[2] * 125
        );
        sunLight.position.copyFrom(this.posScratch);
        sunLight.diffuse.set(syncedSunColor[0], syncedSunColor[1], syncedSunColor[2]);
        sunLight.specular.set(
          Math.min(1, syncedSunColor[0] * 0.9 + 0.1),
          Math.min(1, syncedSunColor[1] * 0.9 + 0.1),
          Math.min(1, syncedSunColor[2] * 0.9 + 0.1)
        );
      }
    }

    // Lighting + Post-processing sync
    this.atmosphericLighting.apply(
      skyWeather,
      syncedProfile,
      tod,
      this.biome,
      lightningFlash,
      atm,
      studio?.lighting,
      studio?.baseBloomEnabled,
      this.volumetricActive ? frame : null
    );

    // Storm bolt + cloud sheet-flash visual scheduling
    let camYaw = 0;
    const cam = this.scene.activeCamera;
    if (cam) {
      const fwd = cam.getForwardRay().direction;
      camYaw = Math.atan2(fwd.x, fwd.z);
    }
    if (lightningFlash > 0.35 && this.prevExternalFlash <= 0.35) {
      this.strikeStartTime = this.elapsedSkyTime;
      this.boltAzimuth = camYaw + (Math.random() - 0.5) * 1.35;
      this.boltSeed = Math.random() * 90;
    } else if (activeParams.lightning > 0.01 && this.elapsedSkyTime > this.nextStrikeTime) {
      this.strikeStartTime = this.elapsedSkyTime;
      this.boltAzimuth = camYaw + (Math.random() - 0.5) * 1.5;
      this.boltSeed = Math.random() * 90;
      this.nextStrikeTime =
        this.elapsedSkyTime + (2 + Math.random() * 7) / Math.max(0.1, activeParams.lightning);
    }
    this.prevExternalFlash = lightningFlash;

    let internalFlash = 0;
    let boltOn = 0;
    const st = this.elapsedSkyTime - this.strikeStartTime;
    if (st >= 0 && st < 1) {
      internalFlash = Math.max(
        Math.exp(-st * 14),
        st > 0.12 ? 0.8 * Math.exp(-(st - 0.12) * 12) : 0,
        st > 0.3 ? 0.6 * Math.exp(-(st - 0.3) * 8) : 0
      );
      boltOn = st < 0.14 || (st > 0.16 && st < 0.21) ? 1 : 0;
    }
    const totalSkyFlash = Math.max(
      Math.min(1, lightningFlash),
      internalFlash * Math.min(1, activeParams.lightning * 2)
    );

    // Advance volumetric cloud wind offset (km)
    const wa = activeParams.windDir * D2R;
    this.cloudOffsetVec.x += (Math.sin(wa) * activeParams.wind) / 60 * clampedDt;
    this.cloudOffsetVec.y += (Math.cos(wa) * activeParams.wind) / 60 * clampedDt;

    if (this.volumetricActive) {
      const rayQ = getSkyRaymarchQuality(
        this.config.qualityTier,
        this.config.isSoftwareRenderer,
        cf?.skyRaymarchStepsOverride
      );

      this.skyMat.setVector2('uOff', this.cloudOffsetVec);
      this.skyMat.setVector3('uSun', new Vector3(frame.sunDir[0], frame.sunDir[1], frame.sunDir[2]));
      this.skyMat.setVector3(
        'uMoon',
        new Vector3(frame.moonDir[0], frame.moonDir[1], frame.moonDir[2])
      );
      this.skyMat.setVector3('uLDir', new Vector3(frame.keyDir[0], frame.keyDir[1], frame.keyDir[2]));
      this.skyMat.setVector3('uLCol', new Vector3(frame.lCol[0], frame.lCol[1], frame.lCol[2]));
      this.skyMat.setVector3('uLHi', new Vector3(frame.lHi[0], frame.lHi[1], frame.lHi[2]));
      this.skyMat.setVector3('uAmb', new Vector3(frame.amb[0], frame.amb[1], frame.amb[2]));
      this.skyMat.setVector3(
        'uSunDisc',
        new Vector3(frame.sunDisc[0], frame.sunDisc[1], frame.sunDisc[2])
      );
      this.skyMat.setVector3('uTwiA', new Vector3(frame.twiA[0], frame.twiA[1], frame.twiA[2]));
      this.skyMat.setVector3('uTwiB', new Vector3(frame.twiB[0], frame.twiB[1], frame.twiB[2]));

      this.skyMat.setFloat('uTime', this.elapsedSkyTime);
      this.skyMat.setFloat('uRay', activeParams.ray);
      this.skyMat.setFloat('uMie', activeParams.mie);
      this.skyMat.setFloat('uG', activeParams.mieG);
      this.skyMat.setFloat('uOzone', activeParams.ozone);
      this.skyMat.setFloat('uSunI', frame.sunI);
      this.skyMat.setFloat('uMoonI', frame.moonI);
      this.skyMat.setFloat('uSunSize', activeParams.sunSize);
      this.skyMat.setFloat('uNight', frame.night);
      this.skyMat.setFloat('uCover', activeParams.cover);
      this.skyMat.setFloat('uType', activeParams.type);
      this.skyMat.setFloat('uDens', activeParams.dens);
      this.skyMat.setFloat('uBase', activeParams.base);
      this.skyMat.setFloat('uThick', activeParams.thick);
      this.skyMat.setFloat('uScale', activeParams.scale);
      this.skyMat.setFloat('uErode', activeParams.erode);
      this.skyMat.setFloat('uAmbK', activeParams.ambK);
      this.skyMat.setFloat('uSilver', activeParams.silver);
      this.skyMat.setFloat('uEvolve', activeParams.evolve);
      this.skyMat.setFloat('uCirrus', activeParams.cirrus);
      this.skyMat.setFloat('uAlto', activeParams.alto);
      this.skyMat.setFloat('uRain', activeParams.rain);
      this.skyMat.setFloat('uFlash', totalSkyFlash);
      this.skyMat.setFloat('uBoltAz', this.boltAzimuth);
      this.skyMat.setFloat('uBoltOn', boltOn);
      this.skyMat.setFloat('uBoltSeed', this.boltSeed);
      this.skyMat.setFloat('uSea', activeParams.sea);
      this.skyMat.setFloat('uSteps', rayQ.steps);
      this.skyMat.setFloat('uAtmN', rayQ.atmN);

      // Keep IBL reflection probe aligned with volumetric sky & clouds
      this.skyIbl.update({
        top: frame.topPalette,
        horizon: frame.horizonPalette,
        ground: [...skyWeather.fogColor],
        sunDir: frame.keyDir,
        sunColor: syncedSunColor,
        haloColor: syncedProfile.haloColor,
        sunVisibility: syncedProfile.sunVisibility,
        lightningFlash: totalSkyFlash,
        skyMeshes: [this.skyDome],
        signatureSuffix: `${Math.round(activeParams.cover * 10)}-${Math.round(activeParams.hour * 4)}-${Math.round(activeParams.type * 4)}`,
      });
    } else {
      const palette = computeSkyPalette(skyWeather, tod);
      this.skyMat.setColor3('uTopColor', new Color3(palette.top[0], palette.top[1], palette.top[2]));
      this.skyMat.setColor3(
        'uHorizonColor',
        new Color3(palette.horizon[0], palette.horizon[1], palette.horizon[2])
      );
      this.skyMat.setColor3(
        'uGroundColor',
        new Color3(palette.ground[0], palette.ground[1], palette.ground[2])
      );
      this.skyIbl.update({
        top: palette.top,
        horizon: palette.horizon,
        ground: palette.ground,
        sunDir: syncedProfile.skyDirection,
        sunColor: syncedProfile.sunColor,
        haloColor: syncedProfile.haloColor,
        sunVisibility: syncedProfile.sunVisibility,
        lightningFlash,
        skyMeshes: [this.skyDome, ...this.cloudSystem.getCloudMeshes()],
      });
      this.cloudSystem.update(skyWeather, syncedProfile, windX, windZ, clampedDt, lightningFlash, cf);
    }

    return syncedProfile;
  }

  public dispose(): void {
    this.skyIbl.dispose();
    this.cloudSystem.dispose();
    this.sunSystem.dispose();
    this.atmosphericLighting.dispose();
    this.skyDome.dispose();
    this.skyMat.dispose();
    this.noiseTextures?.dispose();
    this.noiseTextures = null;
  }
}

function bindingsHasSunLight(scene: Scene, _sunSystem: SunSystem): boolean {
  return scene.lights.some((l) => l instanceof DirectionalLight);
}

// Re-export computeCloudVisualParams for tests expecting it via atmosphere modules if needed
export { computeCloudVisualParams };
