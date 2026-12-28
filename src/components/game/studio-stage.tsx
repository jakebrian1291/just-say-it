import { useEffect, useRef } from "react";

export type StudioTheme = "blue" | "yellow" | "green" | "purple";
export type StudioVariant = "tv" | "home" | "phone";

const CAMERA_CLASS: Record<string, string> = {
  lobby: "studio-cam-lobby",
  intro: "studio-cam-intro",
  writing: "studio-cam-writing",
  vote: "studio-cam-vote",
  reveal: "studio-cam-reveal",
  score: "studio-cam-score",
  round3: "studio-cam-finale",
  final: "studio-cam-finale",
};

const ARCH_BULBS = Array.from({ length: 15 }, (_, i) => i);

/**
 * 3D Game-Show Studio environment layered behind the 2D comic UI.
 * Combines CSS 3D perspective geometry (overhead lighting truss, volumetric
 * spotlights, angled backwall light columns, marquee bulb arch, tilted 3D
 * glossy stage floor, left/right 3D contestant podiums, floating 3D props)
 * with a lightweight WebGL (with 2D canvas fallback) atmospheric mote &
 * confetti layer. Respects prefers-reduced-motion.
 */
export function StudioStage({
  theme = "blue",
  variant = "tv",
  phase = "lobby",
  celebrate = false,
}: {
  theme?: StudioTheme;
  variant?: StudioVariant;
  phase?: string;
  celebrate?: boolean;
}) {
  if (variant === "phone") {
    return (
      <div className={`studio-root studio-root-phone studio-theme-${theme}`} aria-hidden="true">
        <div className="studio-phone-glow" />
        <div className="studio-phone-beams">
          <div className="studio-phone-beam studio-phone-beam-l" />
          <div className="studio-phone-beam studio-phone-beam-r" />
        </div>
        <div className="studio-phone-floor-wrap">
          <div className="studio-phone-floor" />
        </div>
      </div>
    );
  }

  const camClass = CAMERA_CLASS[phase] ?? "studio-cam-lobby";
  const isDuel = phase === "vote" || phase === "reveal";
  const isFestive = celebrate || phase === "final" || phase === "round3";

  return (
    <div
      className={`studio-root studio-theme-${theme} ${isDuel ? "studio-mode-duel" : ""} ${
        isFestive ? "studio-mode-festive" : ""
      }`}
      aria-hidden="true"
    >
      <div className={`studio-camera ${camClass}`}>
        {/* Deep studio cyclorama + comic sunburst/halftone backwall */}
        <div className="studio-cyclorama" />
        <div className="studio-sunburst" />
        <div className="studio-halftone" />

        {/* 3D Perspective Studio Ceiling Grid */}
        <div className="studio-ceiling-wrap">
          <div className="studio-ceiling" />
        </div>

        {/* Left & right angled 3D studio architectural walls with recessed light columns & neon rails */}
        <div className="studio-wing studio-wing-left">
          <div className="studio-rail studio-rail-top" />
          <div className="studio-column" />
          <div className="studio-column" />
          <div className="studio-column" />
          <div className="studio-rail studio-rail-bot" />
          <div className="studio-neon-strip" />
        </div>
        <div className="studio-wing studio-wing-right">
          <div className="studio-rail studio-rail-top" />
          <div className="studio-column" />
          <div className="studio-column" />
          <div className="studio-column" />
          <div className="studio-rail studio-rail-bot" />
          <div className="studio-neon-strip" />
        </div>

        {/* Curved 3D Marquee Arch with chasing studio bulbs */}
        <div className="studio-arch-wrap">
          <div className="studio-arch">
            <div className="studio-arch-bulbs">
              {ARCH_BULBS.map((i) => (
                <span
                  key={i}
                  className="studio-bulb"
                  style={{ animationDelay: `${(i % 5) * 0.24}s` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Overhead 3D Lighting Truss & Volumetric Spotlights */}
        <div className="studio-truss-wrap">
          <div className="studio-truss-bar" />
          <div className="studio-rig studio-rig-1">
            <div className="studio-can" />
            <div className="studio-beam studio-beam-1" />
          </div>
          <div className="studio-rig studio-rig-2">
            <div className="studio-can" />
            <div className="studio-beam studio-beam-2" />
          </div>
          <div className="studio-rig studio-rig-3">
            <div className="studio-can" />
            <div className="studio-beam studio-beam-3" />
          </div>
          <div className="studio-rig studio-rig-4">
            <div className="studio-can" />
            <div className="studio-beam studio-beam-4" />
          </div>
        </div>

        {/* Floating 3D studio accent props in the outer wings */}
        <div className="studio-prop studio-prop-star-l">
          <svg viewBox="0 0 64 64" className="size-full drop-shadow-[0_10px_14px_rgba(14,23,42,0.45)]">
            <polygon
              points="32,4 40,22 60,24 45,38 49,58 32,48 15,58 19,38 4,24 24,22"
              fill="#ffffff"
              stroke="#0b0b0c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="studio-prop studio-prop-star-r">
          <svg viewBox="0 0 64 64" className="size-full drop-shadow-[0_10px_14px_rgba(14,23,42,0.45)]">
            <polygon
              points="32,4 40,22 60,24 45,38 49,58 32,48 15,58 19,38 4,24 24,22"
              fill="#d7263d"
              stroke="#0b0b0c"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="studio-prop studio-prop-cube-l" />
        <div className="studio-prop studio-prop-cube-r" />

        {/* True 3D Perspective Glossy Stage Floor + Raised 3D Circular Main Stage Platform */}
        <div className="studio-floor-wrap">
          <div className="studio-floor">
            <div className="studio-floor-grid" />
            <div className="studio-floor-platform">
              <div className="studio-floor-platform-inner" />
            </div>
            <div className="studio-floor-pool studio-floor-pool-l" />
            <div className="studio-floor-pool studio-floor-pool-r" />
          </div>
          {/* Vertical 3D stage riser lip giving unmistakable elevated platform depth */}
          <div className="studio-riser-wall" />
          <div className="studio-stage-lip" />
        </div>

        {/* Left & Right 3D Contestant Podiums */}
        <div className="studio-podium studio-podium-left">
          <div className="studio-podium-top" />
          <div className="studio-podium-front">
            <div className="studio-podium-screen" />
          </div>
          <div className="studio-podium-side" />
        </div>
        <div className="studio-podium studio-podium-right">
          <div className="studio-podium-top" />
          <div className="studio-podium-front">
            <div className="studio-podium-screen" />
          </div>
          <div className="studio-podium-side" />
        </div>

        {/* Subtle foreground live studio audience silhouette */}
        <div className="studio-audience" />
      </div>

      {/* Lightweight WebGL (with 2D canvas fallback) 3D motes & celebration confetti */}
      <StudioAtmosphereCanvas theme={theme} festive={isFestive} />
    </div>
  );
}

/**
 * Renders subtle 3D depth-projected studio dust motes (and colorful celebratory
 * confetti during Finale / Unanimous reveals) using WebGL when available,
 * gracefully falling back to 2D canvas if WebGL is unavailable, and pausing
 * completely under prefers-reduced-motion.
 */
function StudioAtmosphereCanvas({ theme, festive }: { theme: StudioTheme; festive: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (motionQuery?.matches) return;

    const count = festive ? 64 : 32;
    type Particle = {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      size: number;
      phase: number;
      colorIdx: number;
    };

    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: (Math.random() - 0.5) * 2.1,
      y: (Math.random() - 0.5) * 2.1,
      z: 0.25 + Math.random() * 0.75,
      vx: (Math.random() - 0.5) * (festive ? 0.16 : 0.04),
      vy: festive ? -(0.22 + Math.random() * 0.32) : 0.03 + Math.random() * 0.05,
      size: festive ? 7 + Math.random() * 7 : 3 + Math.random() * 5,
      phase: (i * 1.37) % (Math.PI * 2),
      colorIdx: i % 4,
    }));

    const paletteRgb: Record<StudioTheme, [number, number, number][]> = {
      blue: [
        [0.84, 0.15, 0.24],
        [0.06, 0.62, 0.58],
        [1.0, 1.0, 1.0],
        [0.84, 0.15, 0.24],
      ],
      yellow: [
        [1.0, 1.0, 1.0],
        [1.0, 0.85, 0.87],
        [1.0, 1.0, 1.0],
        [0.06, 0.62, 0.58],
      ],
      green: [
        [1.0, 1.0, 1.0],
        [0.83, 0.96, 0.95],
        [1.0, 1.0, 1.0],
        [0.84, 0.15, 0.24],
      ],
      purple: [
        [0.84, 0.15, 0.24],
        [0.06, 0.62, 0.58],
        [1.0, 1.0, 1.0],
        [0.84, 0.15, 0.24],
      ],
    };

    const colors = paletteRgb[theme];
    let raf = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    window.addEventListener("resize", resize);

    // Try WebGL first for hardware-accelerated 3D point sprites
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = (canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true }) ||
        canvas.getContext("experimental-webgl", { alpha: true, antialias: false })) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }

    if (gl) {
      const vsSrc = `
        attribute vec3 aPos;
        attribute vec4 aColor;
        attribute float aSize;
        varying vec4 vColor;
        void main() {
          float persp = 1.0 / (0.65 + aPos.z);
          gl_Position = vec4(aPos.x * persp, aPos.y * persp, 0.0, 1.0);
          gl_PointSize = aSize * persp;
          vColor = aColor;
        }
      `;
      const fsSrc = `
        precision mediump float;
        varying vec4 vColor;
        uniform float uFestive;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          if (uFestive > 0.5) {
            // Crisp rounded confetti chips
            float edge = max(abs(uv.x), abs(uv.y) * 1.45);
            if (edge > 0.45) discard;
            gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a);
          } else {
            // Soft glowing studio bokeh dust motes
            float d = length(uv);
            if (d > 0.5) discard;
            float alpha = smoothstep(0.5, 0.08, d) * vColor.a;
            gl_FragColor = vec4(vColor.rgb * alpha, alpha);
          }
        }
      `;

      const compile = (type: number, src: string) => {
        const sh = gl!.createShader(type);
        if (!sh) return null;
        gl!.shaderSource(sh, src);
        gl!.compileShader(sh);
        if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
          gl!.deleteShader(sh);
          return null;
        }
        return sh;
      };

      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      const prog = vs && fs ? gl.createProgram() : null;
      if (prog && vs && fs) {
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
      }

      if (prog && gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.useProgram(prog);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        const posBuf = gl.createBuffer();
        const colBuf = gl.createBuffer();
        const sizeBuf = gl.createBuffer();
        const aPos = gl.getAttribLocation(prog, "aPos");
        const aColor = gl.getAttribLocation(prog, "aColor");
        const aSize = gl.getAttribLocation(prog, "aSize");
        const uFestive = gl.getUniformLocation(prog, "uFestive");

        const posArr = new Float32Array(count * 3);
        const colArr = new Float32Array(count * 4);
        const sizeArr = new Float32Array(count);

        const tickWebGL = (now: number) => {
          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;
          const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

          gl!.viewport(0, 0, canvas.width, canvas.height);
          gl!.clearColor(0, 0, 0, 0);
          gl!.clear(gl!.COLOR_BUFFER_BIT);
          gl!.uniform1f(uFestive, festive ? 1.0 : 0.0);

          for (let i = 0; i < count; i++) {
            const p = particles[i];
            p.x += p.vx * dt + Math.sin(now * 0.001 + p.phase) * (festive ? 0.0022 : 0.0005);
            p.y += p.vy * dt;
            if (p.y > 1.2) p.y = -1.2;
            if (p.y < -1.2) p.y = 1.2;
            if (p.x > 1.25) p.x = -1.25;
            if (p.x < -1.25) p.x = 1.25;

            const rgb = colors[p.colorIdx];
            const twinkle = festive ? 0.82 : 0.22 + 0.2 * Math.sin(now * 0.002 + p.phase);

            posArr[i * 3] = p.x;
            posArr[i * 3 + 1] = p.y;
            posArr[i * 3 + 2] = p.z;
            colArr[i * 4] = rgb[0];
            colArr[i * 4 + 1] = rgb[1];
            colArr[i * 4 + 2] = rgb[2];
            colArr[i * 4 + 3] = twinkle;
            sizeArr[i] = p.size * dpr;
          }

          gl!.bindBuffer(gl!.ARRAY_BUFFER, posBuf);
          gl!.bufferData(gl!.ARRAY_BUFFER, posArr, gl!.DYNAMIC_DRAW);
          gl!.enableVertexAttribArray(aPos);
          gl!.vertexAttribPointer(aPos, 3, gl!.FLOAT, false, 0, 0);

          gl!.bindBuffer(gl!.ARRAY_BUFFER, colBuf);
          gl!.bufferData(gl!.ARRAY_BUFFER, colArr, gl!.DYNAMIC_DRAW);
          gl!.enableVertexAttribArray(aColor);
          gl!.vertexAttribPointer(aColor, 4, gl!.FLOAT, false, 0, 0);

          gl!.bindBuffer(gl!.ARRAY_BUFFER, sizeBuf);
          gl!.bufferData(gl!.ARRAY_BUFFER, sizeArr, gl!.DYNAMIC_DRAW);
          gl!.enableVertexAttribArray(aSize);
          gl!.vertexAttribPointer(aSize, 1, gl!.FLOAT, false, 0, 0);

          gl!.drawArrays(gl!.POINTS, 0, count);
          raf = window.requestAnimationFrame(tickWebGL);
        };

        raf = window.requestAnimationFrame(tickWebGL);
        return () => {
          window.cancelAnimationFrame(raf);
          window.removeEventListener("resize", resize);
          gl?.deleteBuffer(posBuf);
          gl?.deleteBuffer(colBuf);
          gl?.deleteBuffer(sizeBuf);
          gl?.deleteProgram(prog);
        };
      }
    }

    // Graceful 2D Canvas fallback when WebGL is unavailable
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) {
      return () => window.removeEventListener("resize", resize);
    }

    const tick2d = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      for (let i = 0; i < count; i++) {
        const p = particles[i];
        p.x += p.vx * dt + Math.sin(now * 0.001 + p.phase) * (festive ? 0.0022 : 0.0005);
        p.y += p.vy * dt;
        if (p.y > 1.2) p.y = -1.2;
        if (p.y < -1.2) p.y = 1.2;
        if (p.x > 1.25) p.x = -1.25;
        if (p.x < -1.25) p.x = 1.25;

        const persp = 1 / (0.65 + p.z);
        const sx = (p.x * persp * 0.5 + 0.5) * w;
        const sy = (0.5 - p.y * persp * 0.5) * h;
        const r = Math.max(1.5, p.size * persp * 0.65);
        const rgb = colors[p.colorIdx];
        const alpha = festive ? 0.8 : 0.2 + 0.18 * Math.sin(now * 0.002 + p.phase);

        ctx2d.fillStyle = `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha.toFixed(2)})`;
        if (festive) {
          ctx2d.save();
          ctx2d.translate(sx, sy);
          ctx2d.rotate(now * 0.003 + p.phase);
          ctx2d.fillRect(-r, -r * 0.55, r * 2, r * 1.1);
          ctx2d.restore();
        } else {
          ctx2d.beginPath();
          ctx2d.arc(sx, sy, r, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }
      raf = window.requestAnimationFrame(tick2d);
    };

    raf = window.requestAnimationFrame(tick2d);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [theme, festive]);

  return <canvas ref={canvasRef} className="studio-canvas" />;
}
