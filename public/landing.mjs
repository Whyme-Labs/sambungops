const root = document.documentElement;
root.classList.add('js');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Hero signal (raw WebGL) ---------- */
const FRAG = `precision mediump float;
uniform vec2 R;uniform float T,S,D;uniform vec2 P,N;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float lineY(float x,float i){
  float y0=mix(.06,.98,i/6.);
  float c=clamp(x/N.x,0.,1.);c=c*c*(3.-2.*c);
  float talk=.55+.45*sin(T*.9+i*2.3)*sin(T*.37+i);
  float env=.5+.5*sin(x*5.-T*.8+i*1.9);
  float a=(.05+.03*P.x)*(1.-c)*talk*env;
  float w=a*sin(x*(11.+i*2.7)-T*(1.3+i*.17)+i*1.7);
  return mix(y0,N.y,c)+w;
}
float tail(float x){
  float k=max(x-N.x,0.);
  return N.y+.022*sin(x*46.-T*5.)*exp(-k*2.5)*(.6+.4*sin(T*1.7));
}
float band(float d,float slope){d*=R.y/sqrt(1.+slope*slope);return exp(-d*d/(1.8*D*D))+.16*exp(-abs(d)/(22.*D));}
void main(){
  vec2 uv=gl_FragCoord.xy/R;float e=1./R.x;float asp=R.x/R.y;
  vec3 col=mix(vec3(.047,.2,.16),vec3(.07,.28,.22),uv.y*.6+.2*(1.-uv.x));
  vec3 glow=vec3(0.);
  for(int k=0;k<7;k++){
    float i=float(k);
      float y=lineY(uv.x,i);float s=(lineY(uv.x+e,i)-y)/e/asp;
      float b=band(uv.y-y,s)*(.2+.8*smoothstep(.15,N.x,uv.x))*smoothstep(N.x+.03,N.x-.01,uv.x);
      glow+=b*mix(vec3(.55,.72,.62),vec3(.84,.95,.47),smoothstep(N.x*.55,N.x,uv.x));
  }
  float ty=tail(uv.x);float ts=(tail(uv.x+e)-ty)/e/asp;
    glow+=band(uv.y-ty,ts)*1.4*vec3(.84,.95,.47)*smoothstep(N.x-.02,N.x+.01,uv.x);
  vec2 q=(uv-N)*vec2(asp,1.);float r=length(q);
  float pulse=.6+.4*sin(T*2.);
  glow+=vec3(.84,.95,.47)*(exp(-r*r*900.)*1.2+.10*pulse*exp(-r*7.));
  float ring=fract(T*.35);glow+=vec3(.84,.95,.47)*.35*(1.-ring)*exp(-pow((r-ring*.25)*120.,2.));
  col+=glow*(1.-S*.7);
  col*=1.-.35*pow(length((uv-.5)*vec2(1.,1.2)),2.);
  col+=(hash(gl_FragCoord.xy+T)-.5)*.025;
  gl_FragColor=vec4(col,1.);
}`;

function startSignal(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.bindAttribLocation(prog, 0, "p");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const n of ['R', 'T', 'S', 'D', 'P', 'N']) u[n] = gl.getUniformLocation(prog, n);

  let dpr = 1, w = 0, h = 0;
  const ptr = { x: .5, y: .5, tx: .5, ty: .5 };
  let scroll = 0, raf = 0, visible = true, t0 = performance.now();

  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = Math.round(canvas.clientWidth * dpr); h = Math.round(canvas.clientHeight * dpr);
    canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h);
    if (still) draw(14);
  };
  const draw = (t) => {
    ptr.x += (ptr.tx - ptr.x) * .05; ptr.y += (ptr.ty - ptr.y) * .05;
    const wide = w > h;
    const nx = wide ? .74 : .8, ny = (wide ? .56 : .9) + (ptr.y - .5) * .06 + scroll * .08;
    gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, t); gl.uniform1f(u.S, scroll); gl.uniform1f(u.D, dpr);
    gl.uniform2f(u.P, ptr.x, ptr.y); gl.uniform2f(u.N, nx, ny);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now) => { draw((now - t0) / 1000); raf = requestAnimationFrame(loop); };
  const run = () => {
    cancelAnimationFrame(raf); raf = 0;
    if (!still && visible && !document.hidden) raf = requestAnimationFrame(loop);
  };

  new ResizeObserver(resize).observe(canvas);
  resize();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  if (!still) {
    addEventListener('pointermove', (e) => { ptr.tx = e.clientX / innerWidth; ptr.ty = 1 - e.clientY / innerHeight; }, { passive: true });
    addEventListener('scroll', () => { scroll = Math.min(scrollY / innerHeight, 1); }, { passive: true });
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); canvas.classList.remove('on'); });
  requestAnimationFrame(() => canvas.classList.add('on'));
  run();
}
startSignal(document.querySelector('.signal'));

/* ---------- Scroll reveals ---------- */
const reveal = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
}, { rootMargin: '0px 0px -12% 0px' });
document.querySelectorAll('.reveal').forEach((el) => still ? el.classList.add('in') : reveal.observe(el));

/* ---------- Sample call: transcript drives the case record ---------- */
const turns = [...document.querySelectorAll('.turn')];
const rows = Object.fromEntries([...document.querySelectorAll('[data-row]')].map((r) => [r.dataset.row, r]));
const revOut = document.querySelector('.rev-n');
const START = {
  fault: ['empty', 'Nothing recorded', ''],
  serial: ['empty', 'Nothing recorded', ''],
  cover: ['empty', 'Not checked', ''],
  tech: ['empty', 'No one has accepted', ''],
};
// Record changes applied after transcript step N (index into .turn list).
const CHANGES = {
  2: { rev: 1, fault: ['done', 'Walk-in chiller warm during lunch service', 'Reported by caller, revision 1'] },
  4: { serial: ['pending', '<span class="code">COLD-8801</span>', 'Read back. Waiting for yes, not recorded'] },
  6: { serial: ['pending', '<s class="code">8801</s><span class="code">COLD-8807</span>', 'Corrected. Waiting for yes, not recorded'] },
  7: { rev: 3, serial: ['done', '<span class="code">COLD-8807</span>', 'Caller said yes; matched vendor register, revision 2'],
       cover: ['done', 'Inspection covered; parts billed separately', 'Warranty S-07 §4, revision 3'] },
  8: { tech: ['pending', 'No one has accepted', 'Desk will ring a technician'] },
};
const setRow = (key, [state, html, who], flash) => {
  const r = rows[key];
  r.className = 'row ' + state;
  r.querySelector('.val').innerHTML = html;
  r.querySelector('.who').textContent = who;
  if (flash) { r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 700); }
};
const setRev = (n, flash) => {
  revOut.textContent = n;
  if (flash) { revOut.classList.remove('bump'); void revOut.offsetWidth; revOut.classList.add('bump'); }
};
let timer = 0;
const reset = () => {
  clearTimeout(timer);
  turns.forEach((t) => t.classList.remove('show'));
  for (const k in START) setRow(k, START[k]);
  setRev(0);
};
const apply = (i, flash) => {
  turns[i].classList.add('show');
  const c = CHANGES[i];
  if (!c) return;
  for (const k in c) k === 'rev' ? setRev(c.rev, flash) : setRow(k, c[k], flash);
};
const play = () => {
  reset();
  let i = 0;
  const step = () => {
    apply(i, true);
    if (++i < turns.length) timer = setTimeout(step, turns[i - 1].classList.contains('agent') ? 2300 : 1500);
  };
  step();
};
const showAll = () => { reset(); turns.forEach((_, i) => apply(i, false)); };

if (turns.length) {
  reset();
  if (still) showAll();
  else {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); play(); } }, { threshold: .3 });
    io.observe(document.querySelector('.split'));
  }
  document.querySelector('.replay').addEventListener('click', () => (still ? showAll() : play()));
}
