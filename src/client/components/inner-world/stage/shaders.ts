import { AdditiveBlending, Color, DoubleSide, NormalBlending, ShaderMaterial, Vector3, type ColorRepresentation, type Texture, type Matrix4 } from 'three';
const U = <V>(value: V) => ({ value }), color = (c: ColorRepresentation) => U(new Color(c));

export function createSharedUniforms() {
  return {
    time: U(0), immortal: U(0), silent: U(0), storm: U(0), power: U(0),
    qi: color('#50ffde'), viewport: U(800), ripple: U(new Vector3()), elapsed: U(5)
  };
}
export type StageSharedUniforms = ReturnType<typeof createSharedUniforms>;

// Sanitize before any half-float write. clamp alone cannot repair a NaN on D3D11.
export const guards = `
  vec3 safeNorm(vec3 v){float l=dot(v,v);return l>1e-8 && l<1e30?v*inversesqrt(l):vec3(0.,0.,1.);}
  float safePow(float x,float p){return pow(x>1e-4?x:1e-4,p);}
  float finiteChannel(float x){return x>=0.?min(x,12.):0.;}
  vec3 safeRgb(vec3 c){return clamp(vec3(finiteChannel(c.r),finiteChannel(c.g),finiteChannel(c.b)),vec3(0.),vec3(12.));}
  vec4 safeClip(vec4 clip){
    if(!(abs(clip.w)>1e-5) || !(dot(clip,clip)<1e30)) return vec4(2.,2.,2.,1.);
    return clip;
  }
`;
const declarations = guards + `
  uniform float time, immortal, silent, storm, power, viewport, elapsed;
  uniform vec3 ink, qi, ripple;
  uniform float alpha;
  varying vec3 world, N;
  varying vec2 st;
  varying float depth;
`;
const vertex = (displacement: string) => declarations + `
  void main(){
    st=uv;
    vec3 p=position;
    ${displacement}
    vec3 n=normal;
    #ifdef USE_INSTANCING
      p=(instanceMatrix*vec4(p,1.)).xyz;
      n=mat3(instanceMatrix)*n;
    #endif
    world=(modelMatrix*vec4(p,1.)).xyz;
    N=safeNorm(normalMatrix*n);
    vec4 mv=modelViewMatrix*vec4(p,1.);
    depth=max(0.01,-mv.z);
    gl_Position=safeClip(projectionMatrix*mv);
  }
`;
const shading = `
  float edge(){
    vec3 eye=safeNorm((viewMatrix*vec4(cameraPosition-world,0.)).xyz);
    return clamp(1.-abs(dot(safeNorm(N),eye)),0.,1.);
  }
  float bell(float x){return exp(-min(x*x,40.));}
  float hash(vec2 p){return fract(sin(dot(p,vec2(41.31,73.71)))*4358.5453);}
  float noise(vec2 p){
    vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
  }
`;
export function createShaderFactory(shared: StageSharedUniforms = createSharedUniforms()) {
  function shader(c: ColorRepresentation, fragment: string, move = '', extra = {}, mode = 'add') {
    const mat = new ShaderMaterial({
      uniforms: { ...shared, ink: color(c), alpha: U(1), ...extra },
      vertexShader: vertex(move), fragmentShader: declarations + shading + fragment,
      side: DoubleSide, transparent: mode !== 'solid', depthWrite: mode === 'solid',
      blending: mode === 'add' ? AdditiveBlending : NormalBlending
    });
    mat.forceSinglePass = true;
    return mat;
  }

  // Stylized Xianxia silk, warm subsurface skin, anisotropic hair, and luminous lotus petals.
  function silk(c: ColorRepresentation, kind = 'robe') {
  const petal = kind === 'petal', cloth = kind === 'ribbon' || kind === 'cuff';
  const move = petal ? 'p.y+=.036*sin(time*1.12+p.z)*st.y*st.y;' :
    cloth ? `p.z+=.045*st.y*sin(time*1.65+p.x*3.5+st.y*6.);
             p.y+=.05*st.y*sin(time*1.25+st.y*9.);` : '';
  return shader(c, `
    uniform float flower, border, skin, shadow;
    void main(){
      vec3 n=safeNorm(N)*(gl_FrontFacing?1.:-1.);
      float nd=dot(n,safeNorm(vec3(-.46,.76,.58)));
      float key=smoothstep(-.62,.86,nd);
      float wrap=smoothstep(-.88,.72,nd);
      float rim=safePow(edge(),2.7);
      float sheen=safePow(dot(n,safeNorm(vec3(-.38,.66,.68))),16.);
      float hairBand=safePow(1.-abs(dot(n,safeNorm(vec3(.12,.86,.48)))-.34),10.);
      float cool=safePow(dot(n,safeNorm(vec3(.82,.34,.36))),5.);
      float grain=.97+.03*sin(520.*st.x+st.y*7.);
      vec3 gold=vec3(1.,.72,.28);
      vec3 light=mix(vec3(.24,.82,.96),gold,immortal);
      vec3 base=mix(ink,vec3(.42,.21,.045),immortal*(.58-.48*shadow-.58*skin));
      vec3 col;
      if(skin>.5){
        // Warm alabaster-ivory skin with soft subsurface blush; zero cold ghost Fresnel.
        vec3 sss=vec3(.34,.14,.09)*(1.-key)*wrap*.45;
        vec3 warmRim=mix(vec3(.78,.86,.82),vec3(1.,.86,.62),immortal);
        col=ink*(.36+wrap*.72)+sss+vec3(.14,.09,.06)*sheen+warmRim*rim*.17;
        col=mix(col,ink*(.48+wrap*.66)+vec3(1.,.94,.82)*rim*.22,silent);
      } else if(shadow>.5){
        // Lustrous dark-indigo hair with Genshin-style anisotropic crown highlight.
        vec3 hBase=mix(ink,vec3(.09,.07,.05),immortal*.4);
        col=hBase*(.32+key*.85)+mix(vec3(.34,.62,.78),gold,immortal)*(.22*hairBand+.16*rim);
        col=mix(col,vec3(.12,.12,.14)*(.45+key*.7)+vec3(1.,.92,.72)*(.26*hairBand+.28*rim),silent);
      } else {
        col=base*(.24+key*1.18)*grain+light*(.14*sheen+.07*cool);
        float d=min(st.x,1.-st.x);
        float piping=border*(1.-smoothstep(.014,.034,d)+.45*bell((d-.072)*92.));
        float veins=safePow(cos(st.x*31.416),22.);
        float tipGlow=safePow(st.y,3.2);
        col+=flower*(light*(.09*veins+.24*tipGlow)+gold*(piping*.48+.34*rim));
        col+=gold*piping*(.55+sheen)*(1.-flower);
        col+=light*rim*(.26+key*.22+power*.65)*(1.-flower*.45)+qi*.032*power;
        // Rank 39 OPM: serene pearlescent alabaster-white silk with crisp sculptural fold contrast & pale gold trim.
        vec3 opmSilk=mix(vec3(.62,.66,.74),vec3(.98,.95,.88),key*.82+.18);
        vec3 opmGold=vec3(1.,.86,.56)*(piping*.78+rim*.48+flower*tipGlow*.36);
        col=mix(col,opmSilk*(.36+key*.76)+opmGold+vec3(.18,.16,.12)*sheen,silent);
      }
      gl_FragColor=vec4(safeRgb(col),clamp(alpha,0.,1.));
    }`, move, {
    flower: U(+petal), border: U(+(petal || kind === 'ribbon')),
    skin: U(+(kind === 'skin')), shadow: U(+(kind === 'hair'))
  }, 'solid');
}

function flow(c: ColorRepresentation, speed = .48, start = 0) {
  return shader(c, `
    uniform float speed, start;
    void main(){
      float x=fract(st.x-time*speed+start);
      float pulse=bell((x-.5)*12.);
      float line=safePow(1.-edge(),1.8);
      vec3 col=ink*(.52+line*.68+pulse*1.75)+vec3(.92,1.,1.)*pulse*line;
      gl_FragColor=vec4(safeRgb(col*(1.+power*.9)),clamp(alpha*(.52+.48*line),0.,1.));
    }`, '', { speed: U(speed), start: U(start) });
}
function shell(c: ColorRepresentation, strength = 1) {
  return shader(c, `
    void main(){
      float f=edge();
      float glow=.026+.34*safePow(f,1.8)+1.85*safePow(f,4.8);
      gl_FragColor=vec4(safeRgb(ink*glow),clamp(alpha*smoothstep(.22,1.6,depth),0.,1.));
    }`, '', { alpha: U(strength) });
}
function shaft(c: ColorRepresentation) {
  return shader(c, `
    void main(){
      float softness=safePow(1.-edge(),2.)*safePow(sin(st.y*3.14159),1.25);
      float fog=smoothstep(1.,5.,depth)*exp(-.06*depth);
      float dust=.78+.22*sin(36.*st.x+time*.42+st.y);
      gl_FragColor=vec4(safeRgb(ink),clamp(alpha*softness*fog*dust*.062,0.,1.));
    }`);
}
// Breakthrough heaven-piercing light pillar with smooth fresnel & vertical falloff.
function pillar(c: ColorRepresentation) {
  return shader(c, `
    void main(){
      float core=safePow(1.-edge(),1.35);
      float vFade=smoothstep(0.,.10,st.y)*(1.-smoothstep(.76,1.,st.y));
      float streak=.82+.18*sin(st.x*36.-time*9.+st.y*8.);
      vec3 col=ink*(1.75+core*3.1)+vec3(1.,.98,.90)*core*core*2.6;
      gl_FragColor=vec4(safeRgb(col*streak),clamp(alpha*core*vFade*1.5,0.,1.));
    }`);
}
function ocean(mist: boolean) {
  return shader('#3deaff', `
    void main(){
      if(length(st-.5)>.5) discard;
      float foam=safePow(.5+.5*sin(31.*st.x+17.*st.y+time*1.5+sin(st.y*22.)),4.);
      if(alpha<.15) foam=.4+.13*noise(st*9.+vec2(0.,time*.22));
      gl_FragColor=vec4(safeRgb(ink*(.19+foam*.87)+foam*.35),clamp(alpha,0.,1.));
    }`, mist ? '' : `
      p.z+=.034*(sin(22.*p.x+time*2.)+cos(24.*p.y+time*2.6))*(1.-smoothstep(.04,.45,length(p.xy)));
    `, { alpha: U(mist ? .13 : .33) });
}
// Noble Xianxia Celestial Law Dome: geometric meridian/latitude arcs & star intersections (no sci-fi hex).
function dome(c: ColorRepresentation) {
  return shader(c, `
    void main(){
      float lon=abs(fract(st.x*12.+.5)-.5);
      float lat=abs(fract(st.y*6.+.5)-.5);
      float meridian=1.-smoothstep(.014,.045,lon);
      float parallel=1.-smoothstep(.016,.05,lat);
      float node=bell(length(vec2(lon,lat))*24.);
      float wave=bell((length(world-ripple)-elapsed*6.8)*3.8)*safePow(1.-elapsed/.65,2.);
      float f=safePow(edge(),2.1);
      float mist=.045+.035*noise(st*vec2(14.,8.)+vec2(time*.08,-time*.05));
      vec3 gold=vec3(1.,.82,.45);
      vec3 col=mix(ink,gold,clamp(meridian*.42+node*.85,0.,1.));
      float a=(mist+.14*(meridian+parallel)*.65+.35*node+.34*f+wave*(.75+node*2.2))*alpha;
      gl_FragColor=vec4(safeRgb(col*(1.+wave*1.3)),clamp(a,0.,1.));
    }`);
}
function tail(c: ColorRepresentation, earned: boolean) {
  return shader(c, `
    uniform float earned;
    void main(){
      float x=st.x, v=st.y;
      float fade=smoothstep(0.,.07,v)*(1.-smoothstep(.76,1.,v+.05*sin(x*26.+time)));
      float feather=safePow(sin(x*3.14159),.55);
      float spine=bell((x-.5)*14.);
      float edgeLight=bell((abs(x-.5)-.45)*34.);
      float fold=safePow(.5+.5*sin(x*22.+sin(9.*v+time*1.4)),4.);
      float surge=bell(8.*(fract(v-time*.42)-.5));
      vec3 silk=ink*(1.45+fold*.95+surge*1.9)+vec3(.95,.92,.86)*(spine*.52+edgeLight*.58);
      gl_FragColor=vec4(safeRgb(mix(vec3(.24,.42,.54),silk,earned)),
        clamp(fade*feather*(earned*(.34+fold*.34+surge*.34+spine*.25)+edgeLight*(.24+.48*earned)),0.,1.));
    }`, `
      p.y+=st.y*.13*sin(time*1.66+st.y*7.+p.x);
      p.z+=st.y*(.14*sin(st.y*10.+time)+.045*sin(st.x*20.+time));
    `, { earned: U(+earned) });
}
function shock(c: ColorRepresentation) {
  return shader(c, `
    void main(){
      float r=length(st-.5)*2.;
      float wave=bell((r-.85)*18.)+bell((r-.74)*7.)*.42;
      gl_FragColor=vec4(safeRgb(ink*2.8+vec3(.55,.48,.34)*wave),clamp(wave*alpha,0.,1.));
    }`);
}

// Analytic curl of a trigonometric vector field. All drift stays on the GPU.
function particles(c: ColorRepresentation, size: number, mode = 0) {
  return new ShaderMaterial({
    uniforms: { ...shared, ink: color(c), alpha: U(1), mode: U(mode), size: U(size), phase: U(0) },
    depthWrite: false, transparent: true, blending: AdditiveBlending,
    vertexShader: guards + `
      uniform float time, mode, size, phase, viewport;
      attribute float seed;
      varying float intensity;
      void main(){
        vec3 p=position;
        float u=fract(time*.14+seed);
        vec3 q=p*2.+time*.5;
        vec3 curl=cos(q.yzx)-sin(q.zxy);
        intensity=.62+.38*sin(time*(1.+seed)+seed*235.);
        if(mode==1. || mode==6.){
          p+=.16*curl;
          p.y+=u*3.;
          intensity*=sin(u*3.14159);
          if(mode==6.) p.y=mix(p.y,1.75,exp(-20.*abs(length(p.xz)-phase*3.)));
        }
        if(mode==2.) {
          float a=phase*8.5+seed*5.;
          p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
          p*=1.-phase*.92;
        }
        if(mode==3.) {
          p*=phase*(.85+seed*1.15);
          p.y+=phase*phase*1.2*seed;
        }
        if(mode==4.) {p.xz*=1.-phase;p.y+=phase*2.3;}
        if(mode==5.) {p.y-=u*4.; intensity*=sin(u*3.14159);}
        if(mode==7.) intensity=.55+phase*1.5;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=safeClip(projectionMatrix*mv);
        float pixels=viewport*size*(.6+.8*seed)/max(.1,-mv.z);
        gl_PointSize=pixels>1.3?min(pixels,84.):1.3;
      }`,
    fragmentShader: guards + `
      uniform vec3 ink;
      uniform float alpha;
      varying float intensity;
      void main(){
        float r=2.*length(gl_PointCoord-.5);
      if(!(r>=0. && r<=1.5)) discard;
        float f=exp(-5.*r*r)+2.*exp(-32.*r*r);
        gl_FragColor=vec4(safeRgb(ink*f),min(1.,finiteChannel(alpha*intensity)));
      }`
  });
}

// Smooth atmospheric Guilin / Huangshan ink-wash karst peaks + serene OPM twilight pearl horizon.
function sky() {
  return shader('#0b2546', `
    float karst(float x, float shift) {
      float a=sin(x*1.55+shift)*.5+.5;
      float b=sin(x*2.9-shift*1.3)*.5+.5;
      float c=noise(vec2(x*1.8+shift,2.1));
      return safePow(a,1.35)*.48 + safePow(b,1.7)*.28 + c*.24;
    }
    void main(){
      vec3 dir=safeNorm(world-cameraPosition);
      vec2 p=vec2(length(dir.xz)>1e-4?atan(dir.x,-dir.z):0.,dir.y);
      float dawn=bell((p.y+.04)*4.4);
      float mist=noise(p*5.+vec2(.012*time,0.))*.6+noise(p*11.)*.4;
      vec3 tint=mix(vec3(.018,.075,.12),vec3(.21,.03,.18),storm);
      vec3 col=vec3(.004,.012,.028)+tint*(.22+mist*mist*.8+dawn*(.52+mist*.6));
      for(int i=0;i<4;i++){
        float layer=float(i);
        float y=karst(p.x*(1.35+layer*.38),layer*2.17)*.24-.14-layer*.048;
        float rock=smoothstep(y-.016,y+.006,p.y);
        float valleyMist=bell((p.y-y+.04)*22.)*(.34-.06*layer);
        vec3 peakCol=vec3(.006,.014,.026)+tint*(.36-.075*layer+mist*.16+valleyMist);
        col=mix(peakCol,col,rock);
      }
      col+=vec3(.16,.018,.03)*storm*mist*bell(p.x*1.8);
      // Serene twilight-sapphire & warm champagne-pearl horizon mist for Rank 39 OPM.
      vec3 opmSky=mix(vec3(.062,.082,.128),vec3(.33,.285,.21),dawn*.9+mist*.12);
      opmSky+=vec3(.20,.175,.125)*bell((p.y+.01)*7.)*bell(p.x*.85);
      gl_FragColor=vec4(safeRgb(mix(col,opmSky,silent)),1.);
    }`, '', {}, 'solid');
}

function floor(texture: Texture, matrix: Matrix4) {
  return shader('#07323a', `
    uniform sampler2D mirror;
    uniform mat4 reflection;
    uniform float caustic;
    void main(){
      vec4 clip=safeClip(reflection*vec4(world,1.));
      vec2 uv=.5+.5*clip.xy/max(abs(clip.w),1e-4)*sign(clip.w>=0.?1.:-1.);
      float r=length(world.xz), drift=noise(world.xz*vec2(7.,32.)+time*.18);
      uv.y+=.014*(drift-.5);
      vec3 reflected=texture2D(mirror,clamp(uv,.001,.999)).rgb;
      if(r>7.4+drift*.22) discard;
      float wet=bell(r*.30)*(.28+drift*.18);
      vec3 col=vec3(.004,.012,.024)+ink*(.36+drift*.28)+reflected*wet;
      float light=safePow(.5+.5*sin(r*14.-time*1.5+drift*3.5),4.);
      col+=qi*(.042+caustic*light)*bell((r-1.7)*1.5);
      vec3 edgeFade=vec3(.004,.010,.022);
      // Gentle pearlescent mirror water with quiet white-gold ripples at Rank 39 OPM.
      float opmRing=safePow(.5+.5*sin(r*7.5-time*.55),6.)*bell(r*.38);
      vec3 opmWater=vec3(.075,.082,.105)+reflected*wet*.85+vec3(.42,.38,.28)*opmRing*.26;
      vec3 opmEdge=vec3(.055,.065,.092);
      vec3 finalCol=mix(mix(col,edgeFade,smoothstep(3.2,10.5,r)),
                        mix(opmWater,opmEdge,smoothstep(3.2,10.5,r)),silent);
      gl_FragColor=vec4(safeRgb(finalCol),1.);
    }`, '', { mirror: U(texture), reflection: U(matrix), caustic: U(0) }, 'solid');
  }

  return { shared, guards, silk, flow, shell, shaft, pillar, ocean, dome, tail, shock, particles, sky, floor };
}

export type ShaderFactory = ReturnType<typeof createShaderFactory>;
