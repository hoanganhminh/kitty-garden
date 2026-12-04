export interface Boid {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  maxSpeed: number;
  phase: number;
  tag?: string;
}

export interface BoidBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  wrapX?: boolean;
}

export interface BoidConfig {
  neighborRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  boundsMargin: number;
  boundsTurnForce: number;
  verticalDamping: number;
  attractPoint?: { x: number; y: number; radius: number; weight: number } | null;
  repelPoint?: { x: number; y: number; radius: number; weight: number } | null;
}

/**
 * Pure Craig Reynolds Boids simulation step for flocking silhouette birds & fish schools.
 */
export function stepBoids(
  boids: Boid[],
  bounds: BoidBounds,
  cfg: BoidConfig,
  dt: number,
): void {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const nRadSq = cfg.neighborRadius * cfg.neighborRadius;
  const sRadSq = cfg.separationRadius * cfg.separationRadius;

  for (let i = 0; i < boids.length; i++) {
    const b = boids[i];
    let sepX = 0;
    let sepY = 0;
    let aliX = 0;
    let aliY = 0;
    let cohX = 0;
    let cohY = 0;
    let neighbors = 0;

    for (let j = 0; j < boids.length; j++) {
      if (i === j) continue;
      const o = boids[j];
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > nRadSq || dSq < 0.0001) continue;

      neighbors++;
      aliX += o.vx;
      aliY += o.vy;
      cohX += o.x;
      cohY += o.y;

      if (dSq < sRadSq) {
        const inv = 1 / Math.sqrt(dSq);
        sepX += dx * inv;
        sepY += dy * inv;
      }
    }

    let ax = 0;
    let ay = 0;

    if (neighbors > 0) {
      ax += (aliX / neighbors - b.vx) * cfg.alignmentWeight;
      ay += (aliY / neighbors - b.vy) * cfg.alignmentWeight;
      ax += (cohX / neighbors - b.x) * cfg.cohesionWeight;
      ay += (cohY / neighbors - b.y) * cfg.cohesionWeight;
      ax += sepX * cfg.separationWeight;
      ay += sepY * cfg.separationWeight;
    }

    if (cfg.attractPoint) {
      const dx = cfg.attractPoint.x - b.x;
      const dy = cfg.attractPoint.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3 && dist < cfg.attractPoint.radius) {
        const pull = (1 - dist / cfg.attractPoint.radius) * cfg.attractPoint.weight;
        ax += (dx / dist) * pull;
        ay += (dy / dist) * pull;
      }
    }

    if (cfg.repelPoint) {
      const dx = b.x - cfg.repelPoint.x;
      const dy = b.y - cfg.repelPoint.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5 && dist < cfg.repelPoint.radius) {
        const push = (1 - dist / cfg.repelPoint.radius) * cfg.repelPoint.weight;
        ax += (dx / dist) * push;
        ay += (dy / dist) * push;
      }
    }

    // Soft boundaries
    if (!bounds.wrapX) {
      if (b.x < bounds.minX + cfg.boundsMargin) ax += cfg.boundsTurnForce;
      if (b.x > bounds.maxX - cfg.boundsMargin) ax -= cfg.boundsTurnForce;
    }
    if (b.y < bounds.minY + cfg.boundsMargin) ay += cfg.boundsTurnForce;
    if (b.y > bounds.maxY - cfg.boundsMargin) ay -= cfg.boundsTurnForce;

    b.vx += ax * safeDt;
    b.vy = (b.vy + ay * safeDt) * Math.max(0, 1 - cfg.verticalDamping * safeDt);

    // Clamp velocity
    const speed = Math.hypot(b.vx, b.vy);
    const minSpeed = b.maxSpeed * 0.42;
    if (speed > b.maxSpeed) {
      const k = b.maxSpeed / speed;
      b.vx *= k;
      b.vy *= k;
    } else if (speed < minSpeed && speed > 0.001) {
      const k = minSpeed / speed;
      b.vx *= k;
      b.vy *= k;
    } else if (speed <= 0.001) {
      b.vx = minSpeed;
    }

    b.x += b.vx * safeDt;
    b.y += b.vy * safeDt;
    b.phase += safeDt * (4.5 + speed * 0.09);

    if (bounds.wrapX) {
      const span = bounds.maxX - bounds.minX;
      if (b.x > bounds.maxX + 12) b.x -= span + 24;
      if (b.x < bounds.minX - 12) b.x += span + 24;
    } else {
      b.x = Math.min(bounds.maxX, Math.max(bounds.minX, b.x));
    }
    b.y = Math.min(bounds.maxY, Math.max(bounds.minY, b.y));
  }
}
