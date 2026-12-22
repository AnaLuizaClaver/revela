import { CORES, K_TEMP, K_MATIZ } from './ajustes.js';

const VS = `#version 300 es
out vec2 uv; uniform float uFlip;
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0,1); gl_Position.y*=uFlip; }`;
const CAB = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;
const vec3 Y=vec3(.2126,.7152,.0722);`;
// Filtro guiado: separa luz geral de detalhe respeitando contornos (sem halo).
const FS_MOM = `${CAB} uniform sampler2D t; void main(){ float l=dot(texture(t,uv).rgb,Y); o=vec4(l,l*l,0,1); }`;
const FS_BORRA = `${CAB} uniform sampler2D t; uniform vec2 d; void main(){ vec4 s=vec4(0); float k=0.; for(int i=-10;i<=10;i++){ float w=exp(-float(i*i)/50.); s+=w*texture(t,uv+d*float(i)); k+=w; } o=s/k; }`;
const FS_AB = `${CAB} uniform sampler2D t; void main(){ vec2 m=texture(t,uv).rg; float v=max(0.,m.y-m.x*m.x); float a=v/(v+.006); o=vec4(a,m.x*(1.-a),0,1); }`;
const FS = `${CAB}
uniform sampler2D t, ab;
uniform vec2 px, dim; uniform float passo;
uniform vec4 corte, vista; uniform float ang; uniform int giro, espelho;
uniform float ev, contraste, realces, sombras, brancos, pretos, claridade, nitidez, ruido, vibracao, saturacao, vinheta, desbotar, grao, pb;
uniform vec3 wb; uniform vec3 hsl[8]; uniform float centro[8]; uniform bool temHsl;
vec3 L(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
vec3 G(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
float rnd(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ruidoV(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+vec2(1,1)),f.x),f.y); }
vec3 rgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1),clamp(p-1.,0.,1.),c.y); }
vec2 origem(vec2 p){
  vec2 f=corte.xy+p*corte.zw;
  vec2 c=(f-.5)*dim; float s=sin(ang), k=cos(ang);
  float cobre=max(k+abs(s)*dim.y/dim.x, k+abs(s)*dim.x/dim.y);
  c=vec2(k*c.x+s*c.y, -s*c.x+k*c.y)/cobre;
  vec2 q=c/dim+.5;
  if(espelho==1) q.x=1.-q.x;
  if(giro==1) q=vec2(q.y,1.-q.x); else if(giro==2) q=1.-q; else if(giro==3) q=vec2(1.-q.y,q.x);
  return q;
}
void main(){
  vec2 p=vista.xy+uv*vista.zw, q=origem(p);
  vec3 c=texture(t,q).rgb;
  vec2 e=px*passo;
  if(ruido>0.){
    vec3 s=c; float w=1.; float sl=.018+ruido*.05, y0=dot(c,Y);
    for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ if(i==0&&j==0) continue;
      vec3 v=texture(t,q+vec2(i,j)*e).rgb; vec3 d=v-c; float dl=dot(d,Y);
      float k=exp(-float(i*i+j*j)/5.-dl*dl/(2.*sl*sl)-dot(d,d)/(12.*sl*sl)); s+=v*k; w+=k; }
    c=mix(c,s/w,min(1.,ruido*1.6));
  }
  if(nitidez>0.){
    vec3 m=(texture(t,q+vec2(e.x,0)).rgb+texture(t,q-vec2(e.x,0)).rgb+texture(t,q+vec2(0,e.y)).rgb+texture(t,q-vec2(0,e.y)).rgb)*.25;
    float d=dot(texture(t,q).rgb-m,Y); d=sign(d)*max(0.,abs(d)-.004); c+=clamp(d*nitidez*2.2,-.12,.12);
  }
  c=clamp(c,0.,1.);
  float y=dot(c,Y); vec2 g=texture(ab,q).rg; float base=clamp(g.x*y+g.y,0.,1.), det=y-base;
  float ganho=exp2(ev);
  if(ev!=0.||wb!=vec3(1)){
    c=G(L(c)*wb*ganho);
    float forte=clamp(max(ev,0.)*2.+(max(max(wb.r,wb.g),wb.b)-1.)*4.,0.,1.);
    vec3 x=max(c-.8,0.); c=mix(c, min(c,.8)+.2*(1.-exp(-x/.2)), forte*step(.8,c));
  }
  float B=clamp(G(vec3(L(vec3(base)).x*ganho)).x,0.,1.);
  float dl=sombras*1.5*B*pow(1.-B,3.) + (realces<0.? realces*.34*smoothstep(.45,1.,B) : realces*.9*B*B*B*(1.-B)*1.6);
  c*=max(0.,(B+dl)/max(B,.004));
  c+=claridade*det*1.1*(1.-pow(abs(2.*B-1.),3.));
  if(pretos<0.){ float bp=-pretos*.14; c=(c-bp)/(1.-bp); } else c+=pretos*.12*pow(max(vec3(0),1.-c),vec3(3));
  c=max(c,0.); c+=brancos*.2*c*c*c;
  c=clamp(c,0.,1.);
  c+=contraste*1.7*(c-.5)*c*(1.-c);
  if(temHsl){
    vec3 h=rgb2hsv(c); float a=h.x*360.; vec3 m=vec3(0);
    for(int i=0;i<8;i++){ float x=centro[i], n=i==7?centro[0]+360.:centro[i+1]; float d=mod(a-x+360.,360.), v=mod(n-x+360.,360.);
      if(d<v){ m=mix(hsl[i],hsl[(i+1)%8],d/v); break; } }
    float k=smoothstep(.04,.2,h.y);
    float y1=dot(c,Y); h.x=fract(h.x+m.x*k/12.); h.y=clamp(h.y*(1.+m.y*k),0.,1.); vec3 r=hsv2rgb(h);
    float y2=dot(r,Y); r+=y1-y2; c=clamp(r*(1.+m.z*k*.6),0.,1.);
  }
  float yy=dot(c,Y), mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), st=(mx-mn)/(mx+1e-4);
  float pele=smoothstep(.0,.06,c.r-c.g)*smoothstep(.0,.04,c.g-c.b);
  float sat=1.+saturacao+vibracao*(vibracao>0.?pow(1.-st,1.5)*(1.-.55*pele)*1.4:.8);
  c=mix(vec3(yy),c,max(0.,sat));
  if(pb>.5) c=vec3(dot(clamp(c,0.,1.),vec3(.34,.52,.14)));
  if(desbotar>0.) c=mix(c, .11+c*.84, desbotar);
  vec2 v=(p-.5)*2.; float r2=dot(v,v)*.5; c*=vinheta<0.? 1.+vinheta*.75*smoothstep(.15,1.1,r2) : 1.; if(vinheta>0.) c=mix(c,vec3(1),vinheta*.6*smoothstep(.2,1.1,r2));
  if(grao>0.){ vec2 gp=p*corte.zw*dim/max(dim.x,dim.y)*1400.; c+=(ruidoV(gp)+ruidoV(gp*2.1)-1.)*grao*.16*(1.-abs(2.*dot(c,Y)-1.)*.6); }
  o=vec4(clamp(c,0.,1.),1);
}`;

export class Motor {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Este computador não oferece WebGL 2.');
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.p = Object.fromEntries(Object.entries({ mom: FS_MOM, borra: FS_BORRA, ab: FS_AB, fim: FS }).map(([k, f]) => [k, this.prog(f)]));
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    this.src = gl.createTexture();
    this.a = this.alvo(gl.RGBA16F, gl.HALF_FLOAT); this.b = this.alvo(gl.RGBA16F, gl.HALF_FLOAT);
    this.saida = this.alvo(gl.RGBA8, gl.UNSIGNED_BYTE);
  }
  prog(fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
    return { p, u };
  }
  alvo(fmt, tipo) { const gl = this.gl; return { t: gl.createTexture(), f: gl.createFramebuffer(), fmt, tipo, w: 0, h: 0 }; }
  medir(a, w, h) {
    const gl = this.gl; if (a.w === w && a.h === h) return;
    gl.bindTexture(gl.TEXTURE_2D, a.t); gl.texImage2D(gl.TEXTURE_2D, 0, a.fmt, w, h, 0, gl.RGBA, a.tipo, null); this.filtro(gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.t, 0); a.w = w; a.h = h;
  }
  filtro(min) { const gl = this.gl; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  // img: ImageBitmap/HTMLImageElement, ou {data,w,h} em RGBA.
  carregar(img) {
    const gl = this.gl; this.w = img.w || img.width; this.h = img.h || img.height;
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    if (img.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D); this.filtro(gl.LINEAR_MIPMAP_LINEAR);
    const e = 384 / Math.max(this.w, this.h), w = Math.max(1, Math.round(this.w * e)), h = Math.max(1, Math.round(this.h * e));
    this.medir(this.a, w, h); this.medir(this.b, w, h);
    const passa = (prog, de, para, d) => { gl.useProgram(prog.p); gl.bindFramebuffer(gl.FRAMEBUFFER, para.f); gl.viewport(0, 0, w, h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, de); gl.uniform1i(prog.u.t, 0); gl.uniform1f(prog.u.uFlip, 1); if (d) gl.uniform2f(prog.u.d, ...d); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const { mom, borra, ab } = this.p, X = [1 / w, 0], V = [0, 1 / h];
    passa(mom, this.src, this.a); passa(borra, this.a.t, this.b, X); passa(borra, this.b.t, this.a, V);
    passa(ab, this.a.t, this.b); passa(borra, this.b.t, this.a, X); passa(borra, this.a.t, this.b, V);
  }
  // Tamanho da foto já girada e cortada, em pixels do original.
  tamanho(e, semCorte) {
    const v = e.giro % 2, W = v ? this.h : this.w, H = v ? this.w : this.h, s = Math.abs(Math.sin(e.angulo * Math.PI / 180)), k = Math.cos(e.angulo * Math.PI / 180);
    const c = Math.max(k + s * H / W, k + s * W / H), q = semCorte ? [0, 0, 1, 1] : e.corte;
    return [Math.max(1, Math.round(W * q[2] / c)), Math.max(1, Math.round(H * q[3] / c))];
  }
  pintar(e, w, h, { vista = [0, 0, 1, 1], semCorte = false, paraMemoria = false } = {}) {
    const gl = this.gl, { p, u } = this.p.fim;
    if (paraMemoria) this.medir(this.saida, w, h);
    else if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, paraMemoria ? this.saida.f : null); gl.viewport(0, 0, w, h); gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.b.t); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.uniform1i(u.t, 0); gl.uniform1i(u.ab, 1); gl.uniform1f(u.uFlip, paraMemoria ? 1 : -1);
    gl.uniform2f(u.px, 1 / this.w, 1 / this.h); gl.uniform2f(u.dim, ...(e.giro % 2 ? [this.h, this.w] : [this.w, this.h]));
    gl.uniform1f(u.passo, Math.max(1, Math.max(this.w, this.h) / 2048));
    gl.uniform4f(u.corte, ...(semCorte ? [0, 0, 1, 1] : e.corte)); gl.uniform4f(u.vista, ...vista);
    gl.uniform1f(u.ang, e.angulo * Math.PI / 180); gl.uniform1i(u.giro, e.giro); gl.uniform1i(u.espelho, e.espelho);
    gl.uniform1f(u.ev, e.exposicao); gl.uniform1f(u.pb, e.pb);
    for (const k of ['contraste', 'realces', 'sombras', 'brancos', 'pretos', 'claridade', 'nitidez', 'ruido', 'vibracao', 'saturacao', 'vinheta', 'desbotar', 'grao']) gl.uniform1f(u[k], e[k] / 100 * (k === 'nitidez' || k === 'ruido' ? Math.min(1, Math.max(this.w, this.h) / 1800) : 1));
    const r = 2 ** (K_TEMP * e.temperatura), b = 1 / r, m = 2 ** (-K_MATIZ * e.matiz), n = (e.temperatura || e.matiz) ? 1 / (0.2126 * r + 0.7152 * m + 0.0722 * b) : 1;
    gl.uniform3f(u.wb, r * n, m * n, b * n);
    gl.uniform3fv(u.hsl, e.hsl.flat().map((v) => v / 100)); gl.uniform1fv(u.centro, CORES.map((c) => c[1])); gl.uniform1i(u.temHsl, e.hsl.flat().some(Boolean) ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  ler(w, h) { const gl = this.gl, d = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.saida.f); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; }
  histograma(e) {
    this.pintar(e, 192, 128, { paraMemoria: true }); const d = this.ler(192, 128), h = [new Uint32Array(64), new Uint32Array(64), new Uint32Array(64)];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) h[k][d[i + k] >> 2]++;
    return h;
  }
  soltarSaida() { this.medir(this.saida, 1, 1); }
}
