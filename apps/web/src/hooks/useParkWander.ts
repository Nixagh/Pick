import { useCallback, useEffect, useRef } from 'react';

export type ParkMotionMode = 'wander' | 'panic' | 'frozen';

interface Agent {
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  pauseUntil: number;
  walking: boolean;
  facing: 1 | -1;
}

interface StageSize {
  width: number;
  height: number;
}

const BOUNDS = { minX: 7, maxX: 93, minY: 54, maxY: 78 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function halton(index: number, base: number): number {
  let result = 0;
  let fraction = 1;
  let i = index;
  while (i > 0) {
    fraction /= base;
    result += fraction * (i % base);
    i = Math.floor(i / base);
  }
  return result;
}

function pickWanderTarget(agent: Agent) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 6 + Math.random() * 19;
    const tx = clamp(agent.x + Math.cos(angle) * radius, BOUNDS.minX, BOUNDS.maxX);
    const ty = clamp(agent.y + Math.sin(angle) * radius * 0.55, BOUNDS.minY, BOUNDS.maxY);
    if (Math.hypot(tx - agent.x, ty - agent.y) > 4) {
      agent.tx = tx;
      agent.ty = ty;
      return;
    }
  }
  agent.tx = clamp(agent.x + 8, BOUNDS.minX, BOUNDS.maxX);
  agent.ty = clamp(agent.y + 4, BOUNDS.minY, BOUNDS.maxY);
}

function pickPanicTarget(agent: Agent) {
  // Panic must look chaotic: pick a random spot on the lawn, never a shared edge corner.
  for (let attempt = 0; attempt < 10; attempt++) {
    const tx = BOUNDS.minX + Math.random() * (BOUNDS.maxX - BOUNDS.minX);
    const ty = BOUNDS.minY + Math.random() * (BOUNDS.maxY - BOUNDS.minY);
    if (Math.hypot(tx - agent.x, ty - agent.y) > 11) {
      agent.tx = tx;
      agent.ty = ty;
      return;
    }
  }
  pickWanderTarget(agent);
}

function separateAgents(agents: Iterable<Agent>, width: number, height: number) {
  const list = [...agents];
  // Body + name tag footprint, so sprites never visibly stack.
  const minDx = 104;
  const minDy = 112;

  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const dx = ((b.x - a.x) / 100) * width;
        const dy = ((b.y - a.y) / 100) * height;
        const overlapX = minDx - Math.abs(dx);
        const overlapY = minDy - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;

        const signX = dx === 0 ? ((i + j) % 2 === 0 ? 1 : -1) : Math.sign(dx);
        const signY = dy === 0 ? 1 : Math.sign(dy);
        const pushX = ((overlapX / 2) / width) * 100;
        const pushY = ((overlapY / 2) / height) * 100;

        // Resolve on the shallower axis: the wide lawn spreads horizontally first.
        const horizontal = dy === 0 || overlapX / minDx <= overlapY / minDy;
        if (horizontal) {
          a.x = clamp(a.x - signX * pushX, BOUNDS.minX, BOUNDS.maxX);
          b.x = clamp(b.x + signX * pushX, BOUNDS.minX, BOUNDS.maxX);
        } else {
          a.y = clamp(a.y - signY * pushY, BOUNDS.minY, BOUNDS.maxY);
          b.y = clamp(b.y + signY * pushY, BOUNDS.minY, BOUNDS.maxY);
        }
      }
    }
  }
}

function moveToward(agent: Agent, dt: number, speed: number): number {
  const dx = agent.tx - agent.x;
  const dy = agent.ty - agent.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.05) {
    agent.walking = false;
    return 0;
  }
  const step = Math.min(distance, speed * dt);
  agent.x += (dx / distance) * step;
  agent.y += (dy / distance) * step;
  if (Math.abs(dx) > 0.1) {
    agent.facing = dx < 0 ? -1 : 1;
  }
  agent.walking = true;
  return distance - step;
}

export function useParkWander(playerIds: string[], mode: ParkMotionMode) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const agents = useRef(new Map<string, Agent>());
  const refCallbacks = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const modeRef = useRef<ParkMotionMode>(mode);
  const stageSize = useRef<StageSize>({ width: 0, height: 0 });

  const idsKey = playerIds.join('|');

  useEffect(() => {
    const now = performance.now();
    const liveIds = new Set(playerIds);

    playerIds.forEach((id, index) => {
      if (agents.current.has(id)) return;
      const random = mulberry32(hashString(id));
      const x = BOUNDS.minX + 3 + halton(index + 1, 2) * (BOUNDS.maxX - BOUNDS.minX - 6) + (random() - 0.5) * 3;
      const y = BOUNDS.minY + 1 + halton(index + 1, 3) * (BOUNDS.maxY - BOUNDS.minY - 2) + (random() - 0.5) * 2;
      const agent: Agent = {
        x: clamp(x, BOUNDS.minX, BOUNDS.maxX),
        y: clamp(y, BOUNDS.minY, BOUNDS.maxY),
        tx: 0,
        ty: 0,
        speed: 5.2 + random() * 4.6,
        pauseUntil: now + random() * 900,
        walking: false,
        facing: random() > 0.5 ? 1 : -1,
      };
      pickWanderTarget(agent);
      agents.current.set(id, agent);
    });

    agents.current.forEach((_, id) => {
      if (!liveIds.has(id)) agents.current.delete(id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  useEffect(() => {
    modeRef.current = mode;
    if (mode === 'panic') {
      agents.current.forEach((agent) => {
        agent.pauseUntil = 0;
        pickPanicTarget(agent);
      });
    }
    if (mode === 'frozen') {
      agents.current.forEach((agent) => {
        agent.walking = false;
      });
    }
    if (mode === 'wander') {
      agents.current.forEach((agent) => {
        pickWanderTarget(agent);
        agent.pauseUntil = performance.now() + 250 + Math.random() * 900;
      });
    }
  }, [mode]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      stageSize.current = { width: stage.clientWidth, height: stage.clientHeight };
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const registerAgent = useCallback((id: string) => {
    const existing = refCallbacks.current.get(id);
    if (existing) return existing;
    const callback = (el: HTMLDivElement | null) => {
      if (el) {
        elements.current.set(id, el);
        if (!el.dataset.parkReady) {
          el.style.opacity = '0';
        }
      } else {
        elements.current.delete(id);
      }
    };
    refCallbacks.current.set(id, callback);
    return callback;
  }, []);

  const getPosition = useCallback((id: string) => {
    const agent = agents.current.get(id);
    return agent ? { x: agent.x, y: agent.y } : null;
  }, []);

  useEffect(() => {
    let frame = 0;
    let lastTick = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000));
      lastTick = now;
      const currentMode = modeRef.current;

      agents.current.forEach((agent) => {
        if (currentMode === 'frozen') {
          agent.walking = false;
        } else if (currentMode === 'panic') {
          if (Math.hypot(agent.tx - agent.x, agent.ty - agent.y) < 1) {
            pickPanicTarget(agent);
          }
          moveToward(agent, dt, agent.speed * 3.4);
        } else {
          if (now >= agent.pauseUntil) {
            const remaining = moveToward(agent, dt, agent.speed);
            if (remaining < 0.35) {
              agent.walking = false;
              agent.pauseUntil = now + 800 + Math.random() * 1900;
              pickWanderTarget(agent);
            }
          } else {
            agent.walking = false;
          }
        }
      });

      if (stageSize.current.width > 0 && stageSize.current.height > 0) {
        separateAgents(agents.current.values(), stageSize.current.width, stageSize.current.height);
      }

      agents.current.forEach((agent, id) => {
        const element = elements.current.get(id);
        if (!element) return;

        if (stageSize.current.width > 0) {
          const left = (agent.x / 100) * stageSize.current.width;
          const top = (agent.y / 100) * stageSize.current.height;
          element.style.transform = `translate3d(${left.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
        }
        element.style.zIndex = String(20 + Math.round(agent.y));
        element.dataset.walking = agent.walking ? 'true' : 'false';
        element.dataset.facing = agent.facing > 0 ? '1' : '-1';
        if (element.style.opacity !== '1') {
          element.style.opacity = '1';
          element.dataset.parkReady = 'true';
        }
      });

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return { stageRef, registerAgent, getPosition };
}
