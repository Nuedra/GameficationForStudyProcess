import type { Edge, Node } from './Graph';

// Порядок задают зависимости, независимо от расположения вершин и порядка в XML.
export class TreeEntrance {
    private readonly delays = new Map<Node | Edge, number>();
    private readonly duration: number;
    private start?: number;
    private elapsed = 0;

    constructor(nodes: Node[], edges: Edge[]) {
        const links = new Map(nodes.map(node => [node, { next: [] as Node[], incoming: 0, depth: 0 }]));
        for (const edge of edges) {
            const from = edge.direction === 'backward' ? edge._target : edge._source;
            const to = edge.direction === 'backward' ? edge._source : edge._target;
            if (!from || !to || !links.has(from) || !links.has(to)) continue;
            links.get(from)!.next.push(to);
            links.get(to)!.incoming++;
        }

        const queue = nodes.filter(node => links.get(node)!.incoming === 0);
        let last = 0;
        for (let i = 0; i < queue.length; i++) {
            const link = links.get(queue[i])!;
            last = Math.max(last, link.depth);
            for (const child of link.next) {
                const target = links.get(child)!;
                target.depth = Math.max(target.depth, link.depth + 1);
                if (--target.incoming === 0) queue.push(child);
            }
        }
        // Циклы и зависящие от них вершины раскрываем вместе на последнем шаге.
        if (queue.length < nodes.length) last++;
        const step = Math.min(175, 950 / Math.max(1, last));
        links.forEach(({ depth, incoming }, node) => this.delays.set(node, (incoming ? last : depth) * step));
        for (const edge of edges) {
            if (!edge._source || !edge._target) continue;
            const source = this.delays.get(edge._source);
            const target = this.delays.get(edge._target);
            if (source !== undefined && target !== undefined) {
                this.delays.set(edge, Math.max(source, target) - step * 0.4);
            }
        }
        this.duration = last * step + 340;
    }

    advance(now: number): boolean {
        this.start ??= now;
        this.elapsed = now - this.start;
        return this.elapsed < this.duration;
    }

    opacity(item: Node | Edge): number {
        const delay = this.delays.get(item);
        if (delay === undefined) return 1;
        const t = Math.max(0, Math.min(1, (this.elapsed - delay) / 340));
        return t * t * (3 - 2 * t);
    }
}
