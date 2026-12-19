// Paper and cover are tessellated in object space. Z is the distance above the bench.
const vtx = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 view, size;
uniform vec3 pos,rot;
uniform vec4 camera,bend;
uniform float shade,hinge;
out vec2 st;
out vec3 local;
out float foil;
vec2 turn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
void main(){
 st=uv;
 vec2 p=uv-.5;
 float cx=uv.x,cy=uv.y;
 vec3 m=vec3(p*size,0.);
 float curve=bend.x;
 float flap=bend.y;
 float k=2.6*curve;
 float y=cy-.5;
 if(abs(k)>.001){
   m.y=size.y*sin(k*y)/k;
   m.z=size.y*(1.-cos(k*y))/k;
 }
 m.z+=size.x*flap*(sin((cx*1.12+cy*.31)*3.75+bend.z)*(.25+cy*.7));
 float dog=pow(max(0.,cx+cy-1.70),2.)*size.x;
 m.z+=dog*bend.w+size.x*bend.w*.003*sin(cy*5.8+.7)*sin(cx*3.1416);
 m.xy-=vec2(.3,.3)*dog*bend.w;
 if(hinge!=0.){
   m.x+=size.x*.5;
   m.xz=turn(m.xz,hinge);
   m.x-=size.x*.5;
 }
 m.yz=turn(m.yz,rot.x);
 m.xz=turn(m.xz,rot.y);
 m.xy=turn(m.xy,rot.z);
 m+=pos;
 foil=clamp(1.-abs(hinge)*.25,.52,1.);
 if(shade>0.){float h=max(1.,m.z);m.xy+=vec2(.30,.68)*h;m.z=0.;}
 local=m;
 vec2 q=m.xy-view*.5;
 float lens=3000.;
 float depth=m.z*.89+q.y*.16;
 vec2 proj=vec2(q.x,q.y*.955-m.z*.36);
 float w=max(.2,1.-depth/lens);
 vec2 clip=(proj*camera.x+(camera.yz)*w)*2./view;
 gl_Position=vec4(clip.x,-clip.y,0.,w);
}`
const frag = `#version 300 es
precision highp float;
in vec2 st;
in vec3 local;
in float foil;
uniform sampler2D tex;
uniform vec4 tint,params;
uniform float shade;
uniform vec2 size,view;
out vec4 outColor;
void main(){
 if(shade>0.){
   vec2 edge=min(st,1.-st)*size;
   float radius=max(1.,.91*shade);
   float a=smoothstep(0.,radius,edge.x)*smoothstep(0.,radius,edge.y);
   outColor=vec4(.032,.014,.015,a*tint.a);return;
 }
 vec4 c=texture(tex,st);
 if(c.a<.002)discard;
 if(params.x<1.){
   float f=st.x+st.y*params.y;
   c.a*=1.-smoothstep(params.x-.012,params.x+.012,f);
 }
 vec3 n=normalize(cross(dFdx(local),dFdy(local)));
 float slope=clamp(dot(n,vec3(-.36,-.53,.74))+.74,-.85,.85);
 vec2 xy=local.xy/view;
 float sunlight=1.01-.13*xy.x+.062*sin(8.*(xy.y-xy.x*.55))+.09*exp(-12.25*(xy.y-xy.x*.47-.16)*(xy.y-xy.x*.47-.16));
 vec3 contrast=mix(vec3(.83,.89,.97),vec3(1.10,1.005,.89),clamp(.77-xy.x*.46+params.z,.0,1.));
 vec3 rgb=c.rgb*contrast*sunlight*(1.-.46*slope)*foil*tint.rgb;
 if(params.w>0.){
   float u=xy.x-xy.y*.27;
   float frame=(1.-smoothstep(.022,.069,abs(u-.137)))+(1.-smoothstep(.018,.066,abs(u-.596)));
   float mask=smoothstep(.110,.233,length((xy-vec2(.52,.608))*vec2(1.,.68)));
   vec3 shadeColor=mix(vec3(1.),vec3(.38,.57,.83),params.w*mask*(.23+.66*min(1.,frame)));
   rgb*=shadeColor;
 }
 outColor=vec4(rgb,c.a*tint.a);
}`
const quad = `#version 300 es
in vec2 uv;
out vec2 st;
void main(){st=uv;gl_Position=vec4(uv.x*2.-1.,1.-uv.y*2.,0.,1.);}`
const bg = `#version 300 es
precision highp float;
in vec2 st;
uniform sampler2D tex,second;
uniform vec4 param,frame,frost;
uniform vec2 view;
out vec4 outColor;
float h(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float win(float a,float b,float x,float r){return smoothstep(a-r,a+r,x)*(1.-smoothstep(b-r,b+r,x));}
float snow(vec2 uv,float t,float sc){
  vec2 p=uv*vec2(1.77,1.)*sc-vec2(.32,1.)*t;
  vec2 id=floor(p),s=fract(p);
  vec2 k=vec2(h(id),h(id+34.6));
  float d=length((s-.12-.75*k)*vec2(1.,.84));
  return (1.-smoothstep(.005,.076,d))*(.22+k.x*.68);
}
void main(){
 float t=param.x, warm=param.y, cold=param.z, aspect=view.x/view.y;
 vec2 p=(st-.5-frame.yz/view)/frame.x+.5;
 float a=aspect/1.777;
 vec2 uv=(p-.5)*vec2(min(a,1.),min(1.,1./a))+.5;
 uv.x+=(1.-min(a,1.))*(param.w-.5);
 uv=(uv-.5)*.967+.5;
 float x=uv.x,y=uv.y;
 vec3 b=texture(tex,uv).rgb;
 if(frame.w<.5){
   float pane=win(.121,.168,x,.003)+win(.177,.221,x,.002)+win(.231,.271,x,.002);
   pane*=1.-smoothstep(.094,.103,y);
   float reflection=win(.177,.221,x,.003)*(1.-smoothstep(.09,.115,y));
   b=mix(b,vec3(.24,.34,.446)+.025*h(gl_FragCoord.xy),reflection*.84);
   float diff=x-.163-y*.62;float ray=exp(-diff*diff*18.49-y*1.7);
   b*=mix(vec3(1.),vec3(.46,.64,.86),cold*.86);
   b+=vec3(.025,.061,.103)*cold*(1.-y)*.53;
   b+=vec3(.92,.505,.18)*warm*(ray*.57+pane*.64);
   b+=vec3(.205,.112,.034)*ray*(.52-cold*.39);
   b+=vec3(.79,.88,.97)*pane*(snow(uv,t*1.2,22.)*.76+snow(uv,t*1.8,35.)*.4)*(.29+cold);
   b+=vec3(.7,.42,.17)*exp(-length((uv-vec2(.114,.166))*vec2(4.,2.8))*2.7)*(.15+warm*.63);
   b+=vec3(.18,.12,.065)*frost.z*ray;
 }else if(frame.w>1.5){
   float prog=frost.x;
   float diag=p.x+p.y*.012;
   vec2 u2=(uv-.5)*.96+.5;
   vec2 u1=uv;
   float pillar=1.-diag-prog*1.27+.146;
   float flash=exp(-2916.*pillar*pillar);
   float cut=smoothstep(.06,.94,prog);
   u1.x+=.027*cut;u2.x-=.032*(1.-cut);
   vec3 here=texture(tex,u1).rgb,there=texture(second,u2).rgb;
   float side=1.-smoothstep(-.038,.038,pillar);
   b=mix(here,there,side);
   b*=.99-.53*(1.-smoothstep(.003,.068,abs(pillar-.026)))*sin(3.14159*prog);
   b+=vec3(1.,.66,.23)*flash*sin(3.14159*prog)*.51;
   float glass=smoothstep(.67,.95,prog)*side;
   b+=glass*vec3(.75,.85,.99)*(snow(uv,t*1.3,17.)*.38+snow(uv,t*.95,30.)*.24);
 }
 b*=1.-.46*dot(st-.5,st-.5);
 b+=(h(gl_FragCoord.xy+floor(t*12.))-.5)*.012;
 outColor=vec4(b*(1.-frost.y),1.);
}`
const dustVS = `#version 300 es
precision highp float;
uniform vec4 event;
uniform vec2 view;
uniform float pixels;
out vec4 col;
float h(float i){return fract(sin(i*83.12+7.)*1178.734);}
void main(){
 float n=float(gl_VertexID);
 float t=event.x;
 float a=6.283*h(n+.4),k=h(n+5.);
 vec2 d=vec2(cos(a),sin(a)*.78);
 float r=event.w;
 float fade=0.;
 vec2 p;
 if(r>0.){
    float u=clamp(t/(.4+k*.8),0.,1.);
    p=event.yz+d*r*(.76+(1.-pow(1.-u,3.))*(.11+h(n+3.)*1.19)) - vec2(0.,u*(1.-u)*330.*h(n+4.)+55.*u);
    fade=smoothstep(0.,.048,t)*(1.-smoothstep(.13,1.,u))*(.22+.67*h(n+.7));
 }else{
    p=vec2(h(n+11.)*view.x,h(n+33.)*view.y);
    p+=vec2(sin(n+t)*13.+t*4.,t*(4.+k*12.));
    fade=.34*(.5+.5*sin(n*.69+t*3.))*exp(-abs(p.x/view.x-p.y/view.y*.48-.1)*4.2);
 }
 col=vec4(1.,.84,.58,fade);
 gl_PointSize=max(1.,(1.6+4.5*k*k)*pixels);
 gl_Position=vec4(p.x/view.x*2.-1.,1.-p.y/view.y*2.,0.,1.);
}`
const dustFS = `#version 300 es
precision highp float;
in vec4 col;
out vec4 outColor;
void main(){outColor=vec4(col.rgb,col.a*(1.-smoothstep(.035,.5,distance(gl_PointCoord,vec2(.5)))));}`

// Turned mahogany handle, aged brass fittings, ebonite pad. A solid of revolution with a shallow bevel.
const sealVS = `#version 300 es
precision highp float;
in vec3 vertex;
in vec3 norm;
in vec2 attr;
uniform vec2 view;
uniform vec4 pose,tip,camera;
out vec3 normal,world;
out vec2 mtl;
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
void main(){
 vec3 p=vertex*pose.w,n=norm; p.z*=.83;
 p.yz=rot(p.yz,tip.x);n.yz=rot(n.yz,tip.x);
 p.xz=rot(p.xz,tip.y);n.xz=rot(n.xz,tip.y);
 p.xy=rot(p.xy,tip.z);n.xy=rot(n.xy,tip.z);
 p+=pose.xyz;
 vec2 q=p.xy-view*.5;
 float depth=p.z*.89+q.y*.16,w=max(.2,1.-depth/3000.);
 vec2 clip=(vec2(q.x,q.y*.955-p.z*.36)*camera.x+camera.yz*w)*2./view;
 gl_Position=vec4(clip.x,-clip.y,-depth/1800.*w,w);
 normal=n;world=vertex;mtl=attr;
}`
const sealFS = `#version 300 es
precision highp float;
in vec3 normal,world;
in vec2 mtl;
out vec4 outColor;
void main(){
  vec3 n=normalize(normal);
  vec3 light=normalize(vec3(-.63,-.34,.7)),eye=normalize(vec3(.06,.37,.95));
  float lit=max(0.,dot(n,light));
  vec3 h=normalize(light+eye);
  float shine=max(0.,dot(n,h));
  float grain=sin(world.z*1.4+world.x*.085+sin(world.y*.12)*4.);
  bool brass=mtl.x>1.5;
  vec3 base=brass?vec3(.71,.41,.137):mtl.x>.5?vec3(.37,.10,.045)*(.93+.1*grain):vec3(.075,.036,.039);
  float strip=pow(abs(sin(atan(n.y,n.x)*2.8+.18)),10.);
  vec3 c=base*(.25+lit*.94+strip*(brass?.37:.10));
  c+=vec3(.33,.48,.69)*pow(max(0.,dot(n,normalize(vec3(.86,-.2,.24)))),8.)*(brass?.49:.27);
  c+=vec3(1.,.8,.5)*(pow(shine,19.)*.13+pow(shine,76.)*.38);
  c+=vec3(.17,.074,.026)*pow(max(0.,1.-abs(dot(n,eye))),3.);
  c*=.91+.064*sin(world.x*4.+world.z*.4+world.y*2.);
  outColor=vec4(c,1.);
}`

export interface PaperPose {
  x: number
  y: number
  w: number
  h: number
  z: number
  a: number
  rx?: number
  ry?: number
  curl?: number
  flap?: number
  phase?: number
  corner?: number
  hinge?: number
}
interface Ink {
  alpha?: number
  shade?: number
  tint?: number
  progress?: number
  slant?: number
  blur?: number
  shadow?: number
}
export type Renderer = ReturnType<typeof renderer>
type Program = { link: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> }

export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, premultipliedAlpha: false })
  if (!gl) throw Error('WebGL 2 unavailable')
  const release: (() => void)[] = []
  function dispose() {
    gl?.useProgram(null)
    gl?.bindVertexArray(null)
    for (const destroy of release.splice(0).reverse()) destroy()
  }
  try {
    return { ...pipeline(gl, release), dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

function pipeline(gl: WebGL2RenderingContext, release: (() => void)[]) {
  function program(vs: string, fs: string): Program {
    const link = gl.createProgram()
    release.push(() => gl.deleteProgram(link))
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)
      if (!shader) throw Error('Shader unavailable')
      try {
        gl.shaderSource(shader, text)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed')
        }
        gl.attachShader(link, shader)
      } finally {
        gl.deleteShader(shader)
      }
    }
    gl.linkProgram(link)
    if (!gl.getProgramParameter(link, gl.LINK_STATUS)) {
      throw Error(gl.getProgramInfoLog(link) ?? 'Shader link failed')
    }
    const uniforms: Program['uniforms'] = {}
    for (let i = 0; i < gl.getProgramParameter(link, gl.ACTIVE_UNIFORMS); i++) {
      const active = gl.getActiveUniform(link, i)
      if (active) uniforms[active.name] = gl.getUniformLocation(link, active.name)
    }
    return { link, uniforms }
  }
  const paper = program(vtx, frag),
    back = program(quad, bg),
    dust = program(dustVS, dustFS),
    press = program(sealVS, sealFS)
  const tex = new Map<string, WebGLTexture>()
  function texture(key: string, image: TexImageSource) {
    const texture = gl.createTexture()
    release.push(() => gl.deleteTexture(texture))
    tex.set(key, texture)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  function buffer(target: number, data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) {
    const buffer = gl.createBuffer()
    release.push(() => gl.deleteBuffer(buffer))
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)
  }
  function attr(program: Program, vertices: number[], indices: number[], attrs: Record<string, number>) {
    const vao = gl.createVertexArray()
    release.push(() => gl.deleteVertexArray(vao))
    gl.bindVertexArray(vao)
    buffer(gl.ARRAY_BUFFER, new Float32Array(vertices))
    let offset = 0, stride = Object.values(attrs).reduce((a, b) => a + b)
    for (let [name, k] of Object.entries(attrs)) {
      const i = gl.getAttribLocation(program.link, name)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, k, gl.FLOAT, false, stride * 4, offset)
      offset += 4 * k
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices))
    return () => {
      gl.bindVertexArray(vao)
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    }
  }
  function grid(prog: Program, w: number, h: number) {
    let v = [], idx = []
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        v.push(i / w, j / h)
        const start = j * (w + 1) + i
        if (i < w && j < h) idx.push(start, start + 1, start + w + 2, start, start + w + 2, start + w + 1)
      }
    }
    return attr(prog, v, idx, { uv: 2 })
  }
  const surface = grid(paper, 32, 36), flat = grid(paper, 1, 1), world = grid(back, 1, 1)
  function lathe() {
    const rings = [
      [0, 0],
      [93, 0, 0],
      [96, 4, 0],
      [96, 12, 0],
      [101, 14, 2],
      [103, 19, 2],
      [102, 28, 2],
      [97, 30, 2],
      [96, 36, 1],
      [93, 41, 1],
      [77, 46, 1],
      [74, 48, 2],
      [72, 54, 2],
      [58, 59, 2],
      [51, 70, 2],
      [44, 73, 2],
      [46, 80, 1],
      [38, 85, 1],
      [30, 101, 1],
      [28, 115, 1],
      [30, 132, 1],
      [43, 160, 1],
      [54, 173, 1],
      [59, 191, 1],
      [58, 203, 1],
      [53, 218, 1],
      [44, 228, 1],
      [32, 235, 1],
      [17, 239, 1],
      [0, 240, 1],
    ]
    const vs = [], idx = []
    for (let j = 1; j < rings.length; j++) {
      let [r1, z1] = rings[j - 1], [r2, z2, mtl] = rings[j]
      for (let i = 0; i <= 72; i++) {
        const a = i * Math.PI / 36, c = Math.cos(a), s = Math.sin(a)
        let ix = vs.length / 8
        for (let [r, z] of [[r1, z1], [r2, z2]]) {
          vs.push(c * r, s * r, z, c * (z2 - z1), s * (z2 - z1), r1 - r2, mtl, 0)
        }
        if (i < 72) idx.push(ix, ix + 1, ix + 3, ix, ix + 3, ix + 2)
      }
    }
    return attr(press, vs, idx, { vertex: 3, norm: 3, attr: 2 })
  }
  const stamp = lathe()
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  let W: number, H: number, cam = [1, 0, 0, 0], heat = 0, night = 0
  function bind(key: string, unit = 0) {
    const texture = tex.get(key)
    if (!texture) throw Error('Missing texture ' + key)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  function begin(width: number, height: number, camera: number[], warm: number, shade = 0) {
    night = shade
    W = width
    H = height
    cam = camera
    heat = warm
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clear(gl.DEPTH_BUFFER_BIT)
  }
  function room(
    id: string,
    t: number,
    warm: number,
    cold: number,
    center = .5,
    sub = 0,
    wipe = 0,
    dark = 0,
    glow = 0,
  ) {
    gl.useProgram(back.link)
    gl.uniform2f(back.uniforms.view, W, H)
    bind(id)
    bind(sub === 2 ? 'outside' : id, 1)
    gl.uniform1i(back.uniforms.second, 1)
    gl.uniform4f(back.uniforms.param, t, warm, cold, center)
    gl.uniform4f(back.uniforms.frame, cam[0], cam[1], cam[2], sub)
    gl.uniform4f(back.uniforms.frost, wipe, dark, glow, 0)
    world()
  }
  function sheet(id: string, o: PaperPose, opt: Ink = {}) {
    let { x, y, w, h, z = 0, a = 0, rx = 0, ry = 0, curl = 0, flap = 0, phase = 0, corner = .36, hinge = 0 } = o
    let { alpha = 1, shade = 0, tint = 1, progress = 1, slant = 0 } = opt
    if (alpha <= .001 || !w || !h) return
    gl.useProgram(paper.link)
    gl.uniform2f(paper.uniforms.view, W, H)
    gl.uniform4fv(paper.uniforms.camera, cam)
    gl.uniform3f(paper.uniforms.pos, x, y, z)
    gl.uniform2f(paper.uniforms.size, w + shade, h + shade)
    gl.uniform3f(paper.uniforms.rot, rx, ry, a)
    gl.uniform1f(paper.uniforms.hinge, hinge)
    gl.uniform4f(paper.uniforms.bend, curl, flap, phase, corner)
    gl.uniform4f(paper.uniforms.tint, tint, tint, tint, alpha)
    gl.uniform4f(paper.uniforms.params, progress, slant, heat, night)
    gl.uniform1f(paper.uniforms.shade, shade)
    bind(id)
    if (!curl && !flap && !corner) flat()
    else surface()
  }
  function lay(id: string, o: PaperPose, opt: Ink = {}) {
    let { alpha = 1, shadow = 1, blur = 1 } = opt
    if (shadow > 0) {
      const lift = Math.max(o.z || 0, 0)
      const penumbra = blur * Math.min(214, 22 + lift * .76 + Math.abs(o.curl || 0) * 46)
      sheet(id, o, { alpha: alpha * shadow * .54 / (1 + lift * .0035), shade: penumbra })
      if (lift < 45) sheet(id, { ...o, y: o.y + 2 }, { alpha: alpha * shadow * .36 * (1 - lift / 45), shade: 9 })
    }
    sheet(id, o, opt)
  }
  function dustAt(t: number, x = 0, y = 0, radius = 0, n = 160) {
    if (t < 0) return
    gl.useProgram(dust.link)
    gl.bindVertexArray(null)
    gl.uniform4f(dust.uniforms.event, t, x, y, radius)
    gl.uniform2f(dust.uniforms.view, W, H)
    gl.uniform1f(dust.uniforms.pixels, gl.drawingBufferWidth / W)
    gl.drawArrays(gl.POINTS, 0, n)
  }
  function pressAt(x: number, y: number, z: number, scale: number, tilt: number, angle: number, rotation: number) {
    gl.enable(gl.DEPTH_TEST)
    gl.useProgram(press.link)
    gl.uniform2f(press.uniforms.view, W, H)
    gl.uniform4fv(press.uniforms.camera, cam)
    gl.uniform4f(press.uniforms.pose, x, y, z, scale)
    gl.uniform4f(press.uniforms.tip, tilt, angle, rotation, 0)
    stamp()
    gl.disable(gl.DEPTH_TEST)
  }

  function check() {
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL frame unavailable')
  }
  return { begin, room, sheet, lay, texture, dustAt, pressAt, check }
}
