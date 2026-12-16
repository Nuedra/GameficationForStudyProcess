import type { Node } from './Graph';

interface EffectCenter {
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
    return node._status === 'new' || (node._celebrationUntil ?? 0) > getNow();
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
