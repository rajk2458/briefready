import { useEffect, useRef } from 'react';

// Cosmic BG (Originkit), shortened: your default colours and settings are built in.
const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';
const FRAG = `precision highp float;
uniform float t0; uniform vec2 res;
mat2 rot(float a){ float s=sin(a), c=cos(a); return mat2(c,-s,s,c); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*noise(p); p*=rot(0.5); p*=2.1; a*=0.5; } return v; }
void main(){
  vec3 core=vec3(.408,.137,.765), mid=vec3(0.,.482,1.), accent=vec3(.6,0.,1.), outer=vec3(.976);
  vec2 p=(gl_FragCoord.xy-0.5*res)/min(res.x,res.y);
  float time=t0*3.0, t=time*0.1;
  p*=rot(time*0.0375);
  float d=length(p);
  float dd=d+fbm(p*3.0+t*0.5)*0.3*smoothstep(0.5,0.0,d);
  vec2 n=p*5.0;
  vec2 q=vec2(fbm(n+vec2(cos(t),sin(t))), fbm(n+1.2));
  vec2 r=vec2(fbm(n+4.0*q+t), fbm(n+4.0*q+2.8));
  float f=fbm(n+4.0*r);
  float m=smoothstep(0.8,0.0,dd)*(0.5+0.5*smoothstep(0.1,0.9,f));
  float ring=smoothstep(0.05,0.35,d)*smoothstep(0.9,0.3,d);
  vec3 gas=mix(mix(mid,accent,smoothstep(0.2,0.6,f)), outer, smoothstep(0.4,0.9,f));
  float dust=mix(1.0, smoothstep(0.3,0.9,fbm(n*1.5+r)), smoothstep(0.0,0.3,d));
  vec3 col=(core*(m*2.0+exp(-3.0*dd)*1.5) + gas*ring*pow(f,1.2)*2.0)*dust*0.96 + mid*m*ring*0.8;
  gl_FragColor=vec4(col,1.0);
}`;

export default function CosmicBG() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl');
    if (!canvas || !gl) return;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return console.warn(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 1, 1, 1, -1, -1, 1, -1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const time = gl.getUniformLocation(program, 't0');
    const res = gl.getUniformLocation(program, 'res');

    let frame = 0;
    const draw = (now: number) => {
      // Capped pixel ratio keeps phones from overheating.
      const scale = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform1f(time, now / 1000);
      gl.uniform2f(res, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
