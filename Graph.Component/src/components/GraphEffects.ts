import type { Edge, Node } from './Graph';

export interface EffectCenter {
    x: number;
    y: number;
    radius: number;
}

export type AchievementFlag = 'new' | 'achived' | 'available' | 'hidden' | 'locked';

export interface NeighborhoodRenderEffect {
    color?: string;
    animation?: string;
    hidden?: boolean;
    dim?: boolean;
    depth?: number;
}

export function normalizeAchievementFlag(flag?: string | null): AchievementFlag {
    const normalizedFlag = (flag || 'achived').trim().toLowerCase();

    if (normalizedFlag === 'locked') return 'locked';
    if (normalizedFlag === 'new') return 'new';
    if (normalizedFlag === 'available') return 'available';
    if (normalizedFlag === 'hidden') return 'hidden';

    return 'achived';
}

export function configureNodeStatus(node: Node, status?: string | null, animation?: string | null, reaction?: string | null): void {
    node._status = normalizeAchievementFlag(status);
    node._statusAnimation = animation || undefined;
    node._statusReaction = reaction || undefined;
    node._statusAnimationStart = getNow();
}

export function isNodeHiddenStatus(node: Node | undefined | null): boolean {
    return getNodeStatus(node) === 'hidden';
}

export function isNodeAvailableStatus(node: Node | undefined | null): boolean {
    return getNodeStatus(node) === 'available';
}

export function hasNodeStatusAnimation(node: Node | undefined | null): boolean {
    if (!node) return false;
    return node._status === 'new' || node._celebrating;
}

export function applyNodeStatusCanvasStyle(node: Node, ctx: CanvasRenderingContext2D): void {
    if (node._achievementState || !isNodeAvailableStatus(node)) return;

    ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.58);
    ctx.filter = 'grayscale(1) saturate(0.15)';
}

export function applyNodeNeighborhoodCanvasStyle(
    ctx: CanvasRenderingContext2D,
    effect?: NeighborhoodRenderEffect
): void {
    if (!effect) return;

    if (effect.color) {
        ctx.filter = 'none';
    }

    if (effect.dim) {
        ctx.globalAlpha = Math.min(ctx.globalAlpha, 0.48);
        if (!effect.color) {
            ctx.filter = 'grayscale(1) saturate(0.2)';
        }
    }
}

export function drawNodeStatusAnimation(node: Node, ctx: CanvasRenderingContext2D, center: EffectCenter): void {
    const startedAt = node._statusAnimationStart;
    const elapsed = (getNow() - startedAt) / 1000;

    const colors = ['#ffca28', '#ff7043', '#42a5f5', '#66bb6a', '#ec407a'];
    const pulse = elapsed % 1;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < 3; i++) {
        const wave = (pulse + i * 0.32) % 1;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(255, 202, 40, ${0.55 * (1 - wave)})`;
        ctx.lineWidth = 2;
        ctx.arc(center.x, center.y, center.radius + 8 + wave * 26, 0, Math.PI * 2);
        ctx.stroke();
    }

    const sparkCount = 18;
    for (let i = 0; i < sparkCount; i++) {
        const direction = i % 2 === 0 ? 1 : -1;
        const angle = (i / sparkCount) * Math.PI * 2 + elapsed * 0.9 * direction;
        const localPulse = (elapsed * 1.7 + i * 0.13) % 1;
        const distance = center.radius + 12 + localPulse * 30;
        const x = center.x + Math.cos(angle) * distance;
        const y = center.y + Math.sin(angle) * distance;
        const size = 2 + (1 - localPulse) * 2;

        ctx.beginPath();
        ctx.fillStyle = colors[i % colors.length];
        ctx.globalAlpha = 0.25 + (1 - localPulse) * 0.65;
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.strokeStyle = colors[(i + 2) % colors.length];
        ctx.lineWidth = 1.5;
        ctx.moveTo(x, y);
        ctx.lineTo(
            x + Math.cos(angle) * (5 + size),
            y + Math.sin(angle) * (5 + size)
        );
        ctx.stroke();
    }

    ctx.restore();
}

const burstStyles = {
    common:    { color: '#ffffff', outline: '#7792b0', waves: 1, count: 10 },
    rare:      { color: '#63caff', outline: '#1768d1', waves: 2, count: 20 },
    epic:      { color: '#d099ff', outline: '#8437d6', waves: 3, count: 35 },
    legendary: { color: '#ffdc58', outline: '#df8307', waves: 4, count: 50 }
};

export class AwardBurst {
    static readonly duration = 1800;
    readonly startedAt = getNow();
    private readonly style;
    private readonly particles;

    constructor(rarity?: string) {
        this.style = rarity === 'rare' || rarity === 'epic' || rarity === 'legendary'
            ? burstStyles[rarity] : burstStyles.common;
        // Выбираем траектории один раз, чтобы движение не зависело от частоты кадров.
        const count = this.style.count;
        this.particles = Array.from({ length: count }, (_, i) => {
            const angle = (i + Math.random()) * 2 * Math.PI / count;
            return {
                dx: Math.cos(angle), dy: Math.sin(angle),
                reach: 0.55 + Math.random() * 0.55,
                size: 2 + Math.random() * 2,
                lifetime: i === 0 ? 1400 : 850 + Math.random() * 550
            };
        });
    }

    static reach(radius: number): number {
        return Math.min(115, Math.max(44, radius * 1.6));
    }

    finished(now: number): boolean {
        return now - this.startedAt >= AwardBurst.duration;
    }

    nodeScale(now: number): number {
        const elapsed = now - this.startedAt;
        const t = elapsed < 300 ? elapsed / 300 : Math.max(0, (750 - elapsed) / 450);
        return 1 + 0.2 * t * t * (3 - 2 * t);
    }

    draw(ctx: CanvasRenderingContext2D, center: EffectCenter, scale: number, now: number): void {
        const elapsed = now - this.startedAt;
        const { color, outline, waves } = this.style;
        // Рисуем в экранных пикселях, сохраняя центр эффекта при перемещении и масштабировании.
        const radius = center.radius * scale;
        const reach = AwardBurst.reach(radius);
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.scale(1 / scale, 1 / scale);

        if (elapsed < 550) {
            const flash = Math.sin(Math.PI * elapsed / 550);
            const size = radius * 1.2 + reach * 0.55;
            const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
            glow.addColorStop(0, '#ffffff');
            glow.addColorStop(0.35, color);
            glow.addColorStop(0.66, outline + '99');
            glow.addColorStop(1, outline + '00');
            ctx.globalAlpha = flash * 0.92;
            ctx.fillStyle = glow;
            ctx.fillRect(-size, -size, size * 2, size * 2);
        }

        for (let i = 0; i < waves; i++) {
            const t = (elapsed - 300 - i * 95) / 600;
            if (t < 0 || t >= 1) continue;
            const distance = radius * 1.15 + reach * (1 - (1 - t) ** 2);
            ctx.beginPath();
            ctx.arc(0, 0, distance, 0, Math.PI * 2);
            ctx.globalAlpha = 0.55 * (1 - t);
            ctx.strokeStyle = outline;
            ctx.lineWidth = 5 - 3 * t;
            ctx.stroke();
            ctx.globalAlpha = 1 - t;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2 - t;
            ctx.stroke();
        }

        if (elapsed >= 400) {
            for (const particle of this.particles) {
                const t = (elapsed - 400) / particle.lifetime;
                if (t >= 1) continue;
                const distance = (radius + reach * particle.reach) * (1 - (1 - t) ** 3);
                const x = particle.dx * distance;
                const y = particle.dy * distance + 18 * t * t;
                const size = particle.size * (1 - t * 0.85);
                ctx.globalAlpha = Math.min(1, t * 12, 2 * (1 - t));
                ctx.beginPath();
                ctx.arc(x, y, size, 0, Math.PI * 2);
                ctx.fillStyle = color;
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = outline;
                ctx.stroke();
            }
        }
        ctx.restore();
    }
}

// Временное представление доступной вершины. Серверный статус не меняется.
export class UnlockTransition {
    edge?: Edge;
    private start = Infinity;
    private duration = 0;
    travel = 0;
    opening = 0;

    begin(edge: Edge, burst: AwardBurst): void {
        if (this.edge) return;
        this.edge = edge;
        this.start = burst.startedAt + AwardBurst.duration;
        const length = pathLength(edge, { x: edge._startX, y: edge._startY }, { x: edge._endX, y: edge._endY });
        this.duration = Math.min(1400, 550 + length * 0.6);
    }

    advance(now: number): void {
        const elapsed = now - this.start;
        if (elapsed < 0) return;
        this.travel = Math.min(1, elapsed / this.duration);
        this.opening = Math.min(1, Math.max(0, (elapsed - this.duration) / 650));
    }

    get reveal(): number {
        const t = Math.max(0, (this.opening - 0.3) / 0.7);
        return t * t * (3 - 2 * t);
    }
}

export interface Point { x: number; y: number }

function pathLength(edge: Edge, start: Point, end: Point): number {
    let length = 0;
    let last = start;
    for (const point of edge._points || []) {
        length += Math.hypot(point.x - last.x, point.y - last.y);
        last = point;
    }
    return length + Math.hypot(end.x - last.x, end.y - last.y);
}

// Повторяем уже построенный путь Canvas, включая повороты и скругления.
export function drawEdgePulse(ctx: CanvasRenderingContext2D, edge: Edge, start: Point, end: Point,
    progress: number, scale: number, reverse = false, kind: 'reach' | 'branch' | 'unlock' = 'unlock'): void {
    const green = kind === 'reach';
    const length = pathLength(edge, start, end);
    const distance = length * progress;
    if (distance <= 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    const segment = (size: number, width: number, color: string) => {
        const visible = Math.min(distance, size);
        ctx.setLineDash([visible, length + 1]);
        ctx.lineDashOffset = reverse ? distance - length : visible - distance;
        ctx.strokeStyle = color;
        ctx.lineWidth = width / scale;
        ctx.stroke();
    };
    const tail = Math.min(length * 0.45, 50 / scale);
    segment(tail, 10, green ? 'rgba(0, 184, 142, 0.32)' : 'rgba(255, 171, 0, 0.28)');
    segment(tail * 0.8, 4, green ? '#00bb8c' : '#ffab00');
    segment(1 / scale, 9, green ? '#007e66' : '#f59e0b');
    segment(1 / scale, 5, '#fffde7');
    ctx.restore();
}

export function drawNodeNeighborhoodAnimation(
    center: EffectCenter,
    ctx: CanvasRenderingContext2D,
    effect: NeighborhoodRenderEffect
): void {
    const pulse = effect.animation ? (Math.sin(getNow() / 200) + 1) / 2 : 0;
    const color = effect.color || '#42a5f5';

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = effect.animation ? 0.5 + pulse * 0.4 : 0.6;
    ctx.lineWidth = effect.depth === 0 ? 4 : 3;
    ctx.beginPath();
    ctx.arc(center.x, center.y, center.radius + 8 + pulse * 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
}

function getNodeStatus(node: Node | undefined | null): AchievementFlag {
    return node?._status ?? 'achived';
}

function getNow(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
