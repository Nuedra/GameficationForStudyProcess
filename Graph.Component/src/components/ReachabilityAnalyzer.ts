import type { Edge, Graph, NeighborhoodRenderEffect, Node } from './Graph';
import { isNodeHiddenStatus } from './Graph';
import {
    getVertexTypeDef,
    type NeighborhoodDialectConfig
} from './DialectNeighborhood';

export type EdgeDirection = 'none' | 'forward' | 'backward';
export type UnreachableDisplayMode = 'gray' | 'red-gray' | 'hidden';

export interface ReachabilityOptions {
    fromNodeIds: string[];
    respectDirection: boolean;
    defaultDisplay?: UnreachableDisplayMode;
    defaultColor?: string;
    reachableColor?: string;
    startColor?: string;
    reachableAnimation?: string;
}

export interface ReachabilityResult {
    reachableIds: string[];
    unreachableIds: string[];
    effects: Map<string, NeighborhoodRenderEffect>;
}

const DEFAULT_GRAY = '#9e9e9e';
const DEFAULT_RED_GRAY = '#b66a6a';

export class ReachabilityAnalyzer {
    private graph: Graph;

    constructor(graph: Graph) {
        this.graph = graph;
    }

    compute(
        options: ReachabilityOptions,
        dialectConfig?: NeighborhoodDialectConfig | null
    ): ReachabilityResult {
        const fromNodeIds = Array.from(new Set(options.fromNodeIds.filter(Boolean)));
        const reachableIds = this.findReachable(fromNodeIds, options.respectDirection);
        const effects = new Map<string, NeighborhoodRenderEffect>();
        const unreachableIds: string[] = [];
        const reachableColor = options.reachableColor;
        const startColor = options.startColor || reachableColor;
        const shouldHighlightReachable = Boolean(reachableColor || startColor || options.reachableAnimation);

        for (const node of this.graph._nodes) {
            if (!node || isNodeHiddenStatus(node)) continue;

            if (!reachableIds.has(node._id)) {
                unreachableIds.push(node._id);
                effects.set(node._id, this.createUnreachableEffect(node, options, dialectConfig));
            } else if (shouldHighlightReachable) {
                const isStartNode = fromNodeIds.includes(node._id);
                effects.set(node._id, {
                    color: isStartNode ? startColor : reachableColor,
                    animation: options.reachableAnimation
                });
            }
        }

        return {
            reachableIds: Array.from(reachableIds),
            unreachableIds,
            effects
        };
    }

    private findReachable(fromNodeIds: string[], respectDirection: boolean): Set<string> {
        const adjacency = this.buildAdjacency(respectDirection);
        const reachable = new Set<string>();
        const queue: Node[] = [];

        for (const nodeId of fromNodeIds) {
            const node = this.graph.getNode(nodeId);
            if (node && !isNodeHiddenStatus(node)) {
                reachable.add(node._id);
                queue.push(node);
            }
        }

        for (let index = 0; index < queue.length; index++) {
            const current = queue[index];

            for (const neighbor of Array.from(adjacency.get(current._id) || [])) {
                if (!reachable.has(neighbor._id)) {
                    reachable.add(neighbor._id);
                    queue.push(neighbor);
                }
            }
        }

        return reachable;
    }

    private buildAdjacency(respectDirection: boolean): Map<string, Set<Node>> {
        const adjacency = new Map<string, Set<Node>>();

        for (const node of this.graph._nodes) {
            if (node && !isNodeHiddenStatus(node)) {
                adjacency.set(node._id, new Set());
            }
        }

        for (const edge of this.graph._edges) {
            const source = edge?._source;
            const target = edge?._target;

            if (!source || !target || isNodeHiddenStatus(source) || isNodeHiddenStatus(target)) {
                continue;
            }

            const direction = respectDirection ? this.getEdgeDirection(edge) : 'none';

            if (direction === 'forward') {
                adjacency.get(source._id)?.add(target);
            } else if (direction === 'backward') {
                adjacency.get(target._id)?.add(source);
            } else {
                adjacency.get(source._id)?.add(target);
                adjacency.get(target._id)?.add(source);
            }
        }

        return adjacency;
    }

    private getEdgeDirection(edge: Edge): EdgeDirection {
        const explicitDirection = this.normalizeDirection(edge?._direction);
        if (explicitDirection) return explicitDirection;

        const hasStartArrow = Boolean(edge?._startArrow);
        const hasEndArrow = Boolean(edge?._endArrow);

        if (hasEndArrow && !hasStartArrow) return 'forward';
        if (hasStartArrow && !hasEndArrow) return 'backward';

        return 'none';
    }

    private normalizeDirection(value?: string | null): EdgeDirection | null {
        const normalized = (value || '').trim().toLowerCase();

        if (normalized === 'forward') return 'forward';
        if (normalized === 'backward') return 'backward';
        if (normalized === 'none') return 'none';

        return null;
    }

    private createUnreachableEffect(
        node: Node,
        options: ReachabilityOptions,
        dialectConfig?: NeighborhoodDialectConfig | null
    ): NeighborhoodRenderEffect {
        const vertexType = getVertexTypeDef(dialectConfig, node);
        const display = vertexType?.unreachableDisplay || options.defaultDisplay || 'gray';

        if (display === 'hidden') {
            return { hidden: true };
        }

        if (display === 'red-gray') {
            return {
                color: vertexType?.unreachableColor || options.defaultColor || DEFAULT_RED_GRAY,
                dim: true
            };
        }

        return {
            color: vertexType?.unreachableColor || options.defaultColor || DEFAULT_GRAY,
            dim: true
        };
    }
}
