import { useEffect, useRef } from 'react';

type Props = { color?: string; horizonColor?: string; particles?: number; riseSpeed?: number; horizonOpacity?: number };

export default function RisingLines({ color = '#60A5FA', horizonColor = '#60A5FA', particles = 200, riseSpeed = 15, horizonOpacity = 50 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let w = 0, h = 0, frame = 0, last = performance.now();
    const make = (y: number) => ({ x: (Math.random() + Math.random() + Math.random()) / 3, y, speed: 20 + Math.random() * 80, len: 20 + Math.random() * 60 });
    const lines = Array.from({ length: particles }, () => make(Math.random()));
    const resize = () => {
      w = canvas.width = canvas.clientWidth;
      h = canvas.height = canvas.clientHeight;
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      const glow = ctx.createLinearGradient(0, h - 120, 0, h);
      glow.addColorStop(0, '#000');
      glow.addColorStop(1, horizonColor);
      ctx.globalAlpha = horizonOpacity / 100;
      ctx.fillStyle = glow;
      ctx.fillRect(0, h - 120, w, 120);
      ctx.fillStyle = color;
      for (const l of lines) {
        l.y -= (l.speed * (1 + riseSpeed / 10) * dt) / h;
        if (l.y * h < -l.len) Object.assign(l, make(1));
        ctx.globalAlpha = Math.max(0, Math.min(1, l.y * 1.5));
        ctx.fillRect(l.x * w, l.y * h, 2, l.len);
      }
      frame = requestAnimationFrame(draw);
    };
    resize();
    window.addEventListener('resize', resize);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [color, horizonColor, particles, riseSpeed, horizonOpacity]);

  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
