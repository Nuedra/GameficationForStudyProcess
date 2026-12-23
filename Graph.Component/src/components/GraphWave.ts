import type { Edge, Node } from './Graph';
import { drawEdgePulse, hasNodeStatusAnimation, isNodeHiddenStatus, type EffectCenter, type Point } from './GraphEffects';

interface Links {
    previous: Node[];
    next: Node[];
}

// Общие развилки и точки слияния не входят в отдельные ветки.
export function completedBranch(source: Node, edges: Edge[]): Node[] {
    const links = new Map<Node, Links>();
    function at(node: Node): Links {
        if (!links.has(node)) links.set(node, { previous: [], next: [] });
        return links.get(node)!;
    }
    for (const edge of edges) {
        if (!edge._source || !edge._target || isNodeHiddenStatus(edge._source) || isNodeHiddenStatus(edge._target)) continue;
        const reverse = edge.direction === 'backward';
        const from = reverse ? edge._target : edge._source;
        const to = reverse ? edge._source : edge._target;
        at(from).next.push(to);
        at(to).previous.push(from);
    }

    const isJunction = (node: Node) => at(node).previous.length > 1 || at(node).next.length > 1;
    if (isJunction(source)) return [];
    const seen = new Set<Node>([source]);
    const before: Node[] = [], after: Node[] = [];
    for (const direction of ['previous', 'next'] as const) {
        let node = at(source)[direction][0];
        while (node && !isJunction(node)) {
            if (seen.has(node)) return [];
            seen.add(node);
            (direction === 'previous' ? before : after).push(node);
            node = at(node)[direction][0];
        }
    }
    const branch = [...before.reverse(), source, ...after];
    return branch.length > 1 && branch.every(node => node._achievementState === 'earned'
        && !isNodeHiddenStatus(node) && !hasNodeStatusAnimation(node)) ? branch : [];
}

// Один такт на уровень графа. Время всей волны ограничено даже для длинных цепочек.
export class GraphWave {
    private readonly step: number;
    private readonly finish: number;
    private elapsed = -Infinity;

    constructor(private readonly depths: Map<string, number>, private readonly start: number,
                readonly kind: 'reach' | 'branch') {
        let last = 0;
        depths.forEach(depth => { last = Math.max(last, depth); });
        this.step = Math.min(kind === 'reach' ? 350 : 420, 2400 / Math.max(1, last));
        this.finish = last * this.step;
    }

    advance(now: number): boolean {
        this.elapsed = now - this.start;
        return this.elapsed < this.finish + (this.kind === 'branch' ? 1050 : 500);
    }

    pending(id: string): boolean {
        const depth = this.depths.get(id);
        return depth !== undefined && depth > 0 && this.elapsed < depth * this.step;
    }

    drawEdge(ctx: CanvasRenderingContext2D, edge: Edge, start: Point, end: Point, scale: number): void {
        if (!edge._source || !edge._target || this.elapsed < 0) return;
        const a = this.depths.get(edge._source._id);
        const b = this.depths.get(edge._target._id);
        if (a === undefined || b === undefined || Math.abs(a - b) !== 1) return;
        const reverse = a > b;
        if (edge.direction === (reverse ? 'forward' : 'backward')) return;
        const travel = this.elapsed / this.step - Math.min(a, b);
        if (travel > 0 && travel < 1) {
            drawEdgePulse(ctx, edge, start, end, travel, scale, reverse, this.kind);
        } else if (travel >= 1 && this.kind === 'branch') {
            ctx.save();
            ctx.globalAlpha = this.opacity;
            ctx.strokeStyle = '#f6ac16';
            ctx.lineWidth = 3.5 / scale;
            ctx.stroke();
            ctx.restore();
        }
    }

    private get opacity(): number {
        return Math.min(1, (this.finish + 1050 - this.elapsed) / 550);
    }

    drawNode(ctx: CanvasRenderingContext2D, node: Node, center: EffectCenter, scale: number): void {
        const depth = this.depths.get(node._id);
        if (depth === undefined) return;
        const age = this.elapsed - depth * this.step;
        const gold = this.kind === 'branch';
        if (age < 0 || (!gold && age >= 500)) return;
        const radius = center.radius * scale + 4;
        ctx.save();
        ctx.translate(center.x, center.y);
        ctx.scale(1 / scale, 1 / scale);
        const ring = (r: number, width: number, color: string, alpha: number) => {
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.stroke();
        };
        if (age < 500) {
            const t = age / 500;
            const color = gold ? '#efa214' : depth === 0 ? '#8055cc' : '#00a881';
            ring(radius + 19 * t * (2 - t), 4 - 2 * t, color, 0.9 * (1 - t));
        }
        if (gold) {
            ring(radius, 5, '#d78a07', this.opacity);
            ring(radius, 2.5, '#ffe889', this.opacity);
            // Когда волна доходит до конца, вся цепочка вспыхивает одновременно.
            const t = (this.elapsed - this.finish) / 950;
            if (t >= 0 && t < 1) {
                ctx.globalAlpha = Math.sin(Math.PI * t);
                ctx.fillStyle = '#ffcc35';
                ctx.strokeStyle = '#c87a00';
                ctx.lineWidth = 1;
                for (let i = 0; i < 6; i++) {
                    const angle = (i + 0.5) * Math.PI / 3 + t * 0.38;
                    const distance = radius + 3 + 22 * t;
                    const x = Math.cos(angle) * distance, y = Math.sin(angle) * distance;
                    const size = (i % 2 ? 6 : 4) * Math.sin(Math.PI * t);
                    ctx.beginPath();
                    ctx.moveTo(x, y - size);
                    ctx.quadraticCurveTo(x + 1, y - 1, x + size, y);
                    ctx.quadraticCurveTo(x + 1, y + 1, x, y + size);
                    ctx.quadraticCurveTo(x - 1, y + 1, x - size, y);
                    ctx.quadraticCurveTo(x - 1, y - 1, x, y - size);
                    ctx.fill();
                    ctx.stroke();
                }
            }
        }
        ctx.restore();
    }
}
