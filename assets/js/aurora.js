/*
 * Aurora — the blue "light curtain" background, drawn live on the GPU.
 *
 * The picture is built from layered (fractal) noise:
 *   1. pleats  – three scales of soft-edged vertical blades, like folds in a curtain
 *   2. swell   – slow fractal noise that makes each fold rise and fall over time
 *   3. ramp    – black → sapphire → azure → ice, brightest at the base
 *
 * Usage:  <canvas data-aurora data-intensity="1" data-height="0.62"></canvas>
 * Falls back to a CSS gradient when WebGL is unavailable, renders a single
 * still frame for people who prefer reduced motion, and pauses off-screen.
 */
(function () {
  'use strict';

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

  var FRAG = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform float uPointer;',   // pointer x in 0..1, or -1 when away
    'uniform float uIntensity;',
    'uniform float uHeight;',    // how far up the light reaches (0..1)
    'uniform float uSeed;',

    'float hash(float n){return fract(sin(n*127.1+uSeed)*43758.5453);}',
    'float hash2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',

    // smooth 1D value noise
    'float vnoise(float x){',
    '  float i=floor(x),f=fract(x);',
    '  f=f*f*(3.-2.*f);',
    '  return mix(hash(i),hash(i+1.),f);',
    '}',

    // fractal noise: 4 octaves
    'float fbm(float x){',
    '  float a=.5,s=0.;',
    '  for(int i=0;i<4;i++){s+=a*vnoise(x);x=x*2.03+17.;a*=.5;}',
    '  return s;',
    '}',

    // One layer of curtain folds. Each fold is a soft ramp that is bright on
    // one edge and falls away to the other, with its own slowly drifting level.
    'float pleats(float x,float n,float t){',
    '  float xs=x*n;',
    '  float id=floor(xs);',
    '  float f=fract(xs);',
    '  float level=vnoise(id*.37+t)*.65+hash(id)*.35;',
    '  float nextLevel=vnoise((id+1.)*.37+t)*.65+hash(id+1.)*.35;',
    '  float edge=smoothstep(0.,.07,f);',           // crisp leading edge
    '  float body=mix(1.,.38,pow(f,.8));',          // shading across the fold
    '  float cur=level*body;',
    '  float prev=nextLevel;',
    '  return mix(prev*.38,cur,edge);',
    '}',

    'vec3 ramp(float v){',
    '  vec3 c0=vec3(.004,.008,.022);',   // night
    '  vec3 c1=vec3(.020,.090,.420);',   // deep sapphire
    '  vec3 c2=vec3(.090,.330,.980);',   // electric blue
    '  vec3 c3=vec3(.360,.640,1.000);',  // azure
    '  vec3 c4=vec3(.900,.955,1.000);',  // ice
    '  vec3 c=mix(c0,c1,smoothstep(.02,.30,v));',
    '  c=mix(c,c2,smoothstep(.24,.56,v));',
    '  c=mix(c,c3,smoothstep(.52,.82,v));',
    '  c=mix(c,c4,smoothstep(.80,1.12,v));',
    '  return c;',
    '}',

    'void main(){',
    '  vec2 uv=gl_FragCoord.xy/uRes;',
    '  float aspect=uRes.x/uRes.y;',
    '  float x=uv.x*max(aspect,.9);',
    '  float t=uTime;',

    // folds lean very slightly as they rise, so the curtain feels like cloth
    '  float sway=(fbm(uv.y*1.3+t*.05)-.5)*.035*uv.y;',
    '  float xw=x+sway;',

    // fractal folds: broad, medium, fine
    '  float p=pleats(xw,7.,t*.060)*.50',
    '         +pleats(xw+3.7,17.,t*.085+9.)*.32',
    '         +pleats(xw+8.1,41.,t*.120+31.)*.18;',

    // broad swell that lifts whole regions of the curtain
    '  float swell=fbm(x*.9+t*.035);',

    // the pointer gently lifts the light beneath it
    '  float lift=0.;',
    '  if(uPointer>=0.){float d=(uv.x-uPointer)*max(aspect,.9);lift=exp(-d*d*9.)*.10;}',

    // each fold reaches a different height
    '  float reach=uHeight*(.60+.58*p+.34*(swell-.5))+lift;',
    '  float v=clamp(1.-uv.y/reach,0.,1.);',
    '  v=v*v*(3.-2.*v);',

    // folds stay visible inside the glow, and a soft bloom sits at the base
    '  float shade=.66+.50*p;',
    '  float bloom=pow(clamp(1.-uv.y/(uHeight*.5),0.,1.),2.)*.36;',
    '  float lum=(v*shade+bloom)*uIntensity;',

    '  vec3 col=ramp(lum);',

    // faint haze above the folds so the top edge dissolves instead of ending
    '  float haze=(1.-smoothstep(reach*.8,reach*2.1,uv.y))*.05*uIntensity;',
    '  col+=vec3(.05,.16,.55)*haze*(.6+.8*p);',

    // dither to stop banding in the dark gradients
    '  col+=(hash2(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.*1.6;',
    '  gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'shader compile failed');
    }
    return s;
  }

  function Aurora(canvas) {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    var gl;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    } catch (e) { gl = null; }
    if (!gl) { canvas.classList.add('is-fallback'); return; }

    var prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link failed');
    } catch (e) {
      canvas.classList.add('is-fallback');
      return;
    }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var u = {
      res: gl.getUniformLocation(prog, 'uRes'),
      time: gl.getUniformLocation(prog, 'uTime'),
      pointer: gl.getUniformLocation(prog, 'uPointer'),
      intensity: gl.getUniformLocation(prog, 'uIntensity'),
      height: gl.getUniformLocation(prog, 'uHeight'),
      seed: gl.getUniformLocation(prog, 'uSeed')
    };

    var intensity = parseFloat(canvas.dataset.intensity || '1');
    var height = parseFloat(canvas.dataset.height || '0.62');
    var seed = parseFloat(canvas.dataset.seed || '0');
    var speed = parseFloat(canvas.dataset.speed || '1');

    var visible = false;
    var raf = 0;
    var start = performance.now();
    var pointerTarget = -1;
    var pointer = -1;
    var intro = 0; // light rises on first paint
    var last = 0;

    function resize() {
      // The image is soft by nature, so a modest resolution is indistinguishable
      // from full retina and far cheaper on phones.
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var w = Math.max(2, Math.round(canvas.clientWidth * dpr));
      var h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    function draw(now) {
      raf = 0;
      resize();
      var t = (now - start) / 1000;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      intro += (1 - intro) * (1 - Math.exp(-dt * 2.2));
      if (reduce.matches) intro = 1;

      if (pointerTarget < 0) pointer = -1;
      else pointer = pointer < 0 ? pointerTarget : pointer + (pointerTarget - pointer) * 0.06;

      gl.uniform2f(u.res, canvas.width, canvas.height);
      gl.uniform1f(u.time, reduce.matches ? 40 : 40 + t * speed);
      gl.uniform1f(u.pointer, pointer);
      gl.uniform1f(u.intensity, intensity * (0.25 + 0.75 * intro));
      gl.uniform1f(u.height, height * (0.55 + 0.45 * intro));
      gl.uniform1f(u.seed, seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      canvas.classList.add('is-ready');
      if (visible && !reduce.matches && !document.hidden) raf = requestAnimationFrame(draw);
      else last = 0;
    }

    function kick() {
      if (!raf) raf = requestAnimationFrame(draw);
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) kick();
      }, { rootMargin: '80px' }).observe(canvas);
    } else {
      visible = true;
      kick();
    }

    document.addEventListener('visibilitychange', function () { if (!document.hidden && visible) kick(); });
    window.addEventListener('resize', kick, { passive: true });
    if (reduce.addEventListener) reduce.addEventListener('change', kick);

    var host = canvas.parentElement || canvas;
    host.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = canvas.getBoundingClientRect();
      pointerTarget = (e.clientX - r.left) / r.width;
    }, { passive: true });
    host.addEventListener('pointerleave', function () { pointerTarget = -1; }, { passive: true });

    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      canvas.classList.add('is-fallback');
    });
  }

  function init() {
    var nodes = document.querySelectorAll('canvas[data-aurora]');
    for (var i = 0; i < nodes.length; i++) Aurora(nodes[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
