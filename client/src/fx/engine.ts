/**
 * Moteur d'effets festifs — particules, confettis, ondes de choc, secousses.
 *
 * Un SEUL canvas plein écran, en `pointer-events: none`, piloté par une boucle
 * `requestAnimationFrame` unique. Aucune dépendance, aucun asset.
 *
 * Pourquoi un canvas plutôt que des éléments DOM animés : une victoire lâche
 * ~200 confettis. En DOM, cela ferait 200 nœuds à composer, 200 transitions et
 * un layout thrash garanti sur téléphone. Sur un canvas, c'est une seule
 * surface et un seul repaint par frame.
 *
 * La boucle s'arrête d'elle-même quand il n'y a plus rien à dessiner : à table
 * calme, le coût est strictement nul.
 */

export type BurstKind =
  /** Éclat doré sur le pli remporté. */
  | 'trick'
  /** Pluie de confettis (victoire, niveau gagné). */
  | 'confetti'
  /** Étincelles dorées qui montent (Triple 7, dépôt réussi). */
  | 'sparkle'
  /** Éclats rouges qui retombent (dépôt raté). */
  | 'ash';

export interface BurstOptions {
  /** Position en pixels dans le repère de la fenêtre. */
  x: number;
  y: number;
  /** Multiplicateur de quantité — typiquement `fxMult` des préférences. */
  intensity?: number;
  /** Surcharge du nombre de particules avant application de `intensity`. */
  count?: number;
  /** Teintes HSL possibles ; une est tirée par particule. */
  hues?: number[];
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Durée de vie restante, en secondes. */
  life: number;
  maxLife: number;
  size: number;
  hue: number;
  sat: number;
  light: number;
  spin: number;
  angle: number;
  gravity: number;
  drag: number;
  /** Rectangle (confetti) ou disque (étincelle). */
  shape: 'rect' | 'dot';
}

interface Shockwave {
  x: number;
  y: number;
  /** Rayon courant, en px. */
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  hue: number;
}

const GOLD = [42, 46, 52];
const NEON = [186, 275, 160];
const EMBER = [4, 12, 28];

const PRESETS: Record<BurstKind, { count: number; hues: number[]; build: (o: BurstOptions) => Particle }> = {
  trick: {
    count: 26,
    hues: GOLD,
    build: (o) => radial(o, { speed: [90, 300], life: [0.5, 1.0], size: [3, 7], gravity: 320, shape: 'dot' }),
  },
  confetti: {
    count: 90,
    hues: [...GOLD, ...NEON, 340],
    build: (o) => rain(o, { life: [1.6, 3.0], size: [5, 11] }),
  },
  sparkle: {
    count: 34,
    hues: GOLD,
    build: (o) => radial(o, { speed: [60, 240], life: [0.7, 1.4], size: [2, 6], gravity: -60, shape: 'dot' }),
  },
  ash: {
    count: 30,
    hues: EMBER,
    build: (o) => radial(o, { speed: [50, 210], life: [0.6, 1.3], size: [3, 8], gravity: 520, shape: 'rect' }),
  },
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function radial(
  o: BurstOptions,
  cfg: {
    speed: [number, number];
    life: [number, number];
    size: [number, number];
    gravity: number;
    shape: Particle['shape'];
  },
): Particle {
  const a = rand(0, Math.PI * 2);
  const sp = rand(cfg.speed[0], cfg.speed[1]);
  const life = rand(cfg.life[0], cfg.life[1]);
  return {
    x: o.x,
    y: o.y,
    vx: Math.cos(a) * sp,
    vy: Math.sin(a) * sp,
    life,
    maxLife: life,
    size: rand(cfg.size[0], cfg.size[1]),
    hue: pick(o.hues ?? GOLD),
    sat: rand(70, 100),
    light: rand(55, 78),
    spin: rand(-8, 8),
    angle: rand(0, Math.PI * 2),
    gravity: cfg.gravity,
    drag: 0.86,
    shape: cfg.shape,
  };
}

function rain(o: BurstOptions, cfg: { life: [number, number]; size: [number, number] }): Particle {
  const life = rand(cfg.life[0], cfg.life[1]);
  return {
    // Les confettis tombent de tout le haut de l'écran, pas d'un point.
    x: rand(0, window.innerWidth),
    y: rand(-window.innerHeight * 0.35, -20),
    vx: rand(-70, 70),
    vy: rand(120, 300),
    life,
    maxLife: life,
    size: rand(cfg.size[0], cfg.size[1]),
    hue: pick(o.hues ?? GOLD),
    sat: rand(75, 100),
    light: rand(55, 72),
    spin: rand(-12, 12),
    angle: rand(0, Math.PI * 2),
    gravity: 190,
    drag: 0.995,
    shape: 'rect',
  };
}

class FxEngine {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private particles: Particle[] = [];
  private waves: Shockwave[] = [];
  private raf: number | null = null;
  private lastTs = 0;
  private dpr = 1;

  /** Plafond dur : au-delà, on recycle les plus anciennes plutôt que d'empiler. */
  private static readonly MAX_PARTICLES = 420;

  attach(canvas: HTMLCanvasElement): () => void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', this.resize);
    return () => {
      window.removeEventListener('resize', this.resize);
      this.stop();
      this.particles = [];
      this.waves = [];
      this.canvas = null;
      this.ctx = null;
    };
  }

  private resize = (): void => {
    const c = this.canvas;
    if (!c) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.floor(window.innerWidth * this.dpr);
    c.height = Math.floor(window.innerHeight * this.dpr);
    c.style.width = `${window.innerWidth}px`;
    c.style.height = `${window.innerHeight}px`;
  };

  /** Émet une gerbe de particules. `intensity <= 0` ⇒ no-op total. */
  burst(kind: BurstKind, opts: BurstOptions): void {
    const intensity = opts.intensity ?? 1;
    if (intensity <= 0 || !this.ctx) return;

    const preset = PRESETS[kind];
    const n = Math.round((opts.count ?? preset.count) * intensity);
    const hues = opts.hues ?? preset.hues;

    for (let i = 0; i < n; i += 1) {
      if (this.particles.length >= FxEngine.MAX_PARTICLES) this.particles.shift();
      this.particles.push(preset.build({ ...opts, hues }));
    }
    this.start();
  }

  /** Onde de choc circulaire — la carte du meneur qui claque sur le feutre. */
  shockwave(x: number, y: number, intensity = 1, hue = 186): void {
    if (intensity <= 0 || !this.ctx) return;
    this.waves.push({
      x,
      y,
      r: 6,
      maxR: 130 * Math.min(2, intensity),
      life: 0.5,
      maxLife: 0.5,
      hue,
    });
    this.start();
  }

  /** Effet signature joué lorsqu'un joueur remporte un pli. */
  trickWin(fxId: string | null | undefined, x: number, y: number, intensity = 1): void {
    if (intensity <= 0 || !this.ctx) return;
    switch (fxId) {
      case 'foudre':
        this.shockwave(x, y, intensity * 1.15, 192);
        this.burst('sparkle', { x, y, intensity, count: 28, hues: [188, 196, 212] });
        break;
      case 'flammes':
        this.shockwave(x, y, intensity, 18);
        this.burst('sparkle', { x, y, intensity, count: 32, hues: [6, 16, 30, 44] });
        break;
      case 'pluie-or':
        this.shockwave(x, y, intensity * 0.9, 46);
        this.burst('trick', { x, y, intensity: intensity * 1.35, count: 40, hues: [42, 46, 52] });
        break;
      case 'nova-prismatique':
        this.shockwave(x, y, intensity * 1.25, 290);
        this.shockwave(x, y, intensity * 0.85, 186);
        this.burst('sparkle', {
          x,
          y,
          intensity: intensity * 1.25,
          count: 38,
          hues: [186, 275, 330, 46, 155],
        });
        break;
      case 'classique':
      default:
        this.burst('trick', { x, y, intensity });
        break;
    }
  }

  private start(): void {
    if (this.raf != null) return;
    this.lastTs = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private stop(): void {
    if (this.raf != null) cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  private tick = (ts: number): void => {
    const ctx = this.ctx;
    const c = this.canvas;
    if (!ctx || !c) {
      this.stop();
      return;
    }

    // Onglet réveillé après une pause : un dt énorme téléporterait tout.
    const dt = Math.max(0, Math.min(0.05, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;

      const alpha = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.45)));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `hsl(${p.hue} ${p.sat}% ${p.light}%)`;

      if (p.shape === 'rect') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        // Le facteur cos simule la rotation dans la profondeur : le confetti
        // se met de profil et disparaît presque, comme un vrai bout de papier.
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * Math.abs(Math.cos(p.angle * 1.7)) * 1.6);
        ctx.restore();
      } else {
        const radius = Math.max(0.1, p.size * (0.4 + 0.6 * alpha));
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (let i = this.waves.length - 1; i >= 0; i -= 1) {
      const w = this.waves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.waves.splice(i, 1);
        continue;
      }
      const t = Math.max(0, Math.min(1, 1 - w.life / w.maxLife));
      w.r = Math.max(0.5, 6 + (w.maxR - 6) * (1 - Math.pow(1 - t, 3)));
      ctx.globalAlpha = (1 - t) * 0.5;
      ctx.strokeStyle = `hsl(${w.hue} 90% 68%)`;
      ctx.lineWidth = Math.max(1, 4 * (1 - t));
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    if (this.particles.length === 0 && this.waves.length === 0) {
      this.stop();
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}

/** Instance unique : un seul canvas, une seule boucle pour toute l'application. */
export const fx = new FxEngine();

/** Centre d'un élément dans le repère fenêtre — pratique pour viser une gerbe. */
export function centerOf(el: Element | null | undefined): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
