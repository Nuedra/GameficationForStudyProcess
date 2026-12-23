import type { Graph, NeighborhoodRenderEffect, Node } from './Graph';
import { isNodeHiddenStatus, normalizeAchievementFlag } from './Graph';
import {
    getNeighborhoodRules,
    NeighborhoodDisplayMode,
    type INeighborhoodRule,
    type NeighborhoodDialectConfig
} from './DialectNeighborhood';

type Depth = 0 | 1 | 2 | 99;

interface CandidateEffect extends NeighborhoodRenderEffect {
    priority: number;
}

export class NeighborhoodAutomaton {
    private graph: Graph;

    constructor(graph: Graph) {
        this.graph = graph;
    }

    compute(config: NeighborhoodDialectConfig | null | undefined): Map<string, NeighborhoodRenderEffect> {
        const effects = new Map<string, CandidateEffect>();
        if (!config) return effects;

        const adjacency = this.buildAdjacency();

        for (const focusNode of this.graph._nodes) {
            if (!focusNode || isNodeHiddenStatus(focusNode)) continue;

            const rule = this.findRuleForNode(config, focusNode);
            if (!rule) continue;

            const depths = this.computeDepths(focusNode, adjacency);
            this.applyRule(effects, rule, depths);
        }

        return effects;
    }

    highlight(focus: Node): Map<string, NeighborhoodRenderEffect> {
        const depths = this.computeDepths(focus, this.buildAdjacency());
        const effects = new Map<string, NeighborhoodRenderEffect>();
        for (const [id, depth] of Array.from(depths)) {
            const color = ['#8055cc', '#239458', '#1685d1'][depth];
            effects.set(id, color ? { color, animation: 'pulse', depth } : { dim: true });
        }
        return effects;
    }

    private findRuleForNode(
        config: NeighborhoodDialectConfig,
        node: Node
    ): INeighborhoodRule | undefined {
        const state = normalizeAchievementFlag(node._status);

        return getNeighborhoodRules(config, node).find(rule => rule.triggerState === state);
    }

    private buildAdjacency(): Map<string, Set<Node>> {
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

            adjacency.get(source._id)?.add(target);
            adjacency.get(target._id)?.add(source);
        }

        return adjacency;
    }

    private computeDepths(focusNode: Node, adjacency: Map<string, Set<Node>>): Map<string, Depth> {
        const depths = new Map<string, Depth>();

        for (const node of this.graph._nodes) {
            if (node && !isNodeHiddenStatus(node)) {
                depths.set(node._id, 99);
            }
        }

        depths.set(focusNode._id, 0);

        const queue: Array<{ node: Node; depth: 0 | 1 | 2 }> = [{ node: focusNode, depth: 0 }];
        for (let index = 0; index < queue.length; index++) {
            const current = queue[index];
            if (current.depth >= 2) continue;

            for (const neighbor of Array.from(adjacency.get(current.node._id) || [])) {
                const nextDepth = (current.depth + 1) as 1 | 2;
                const knownDepth = depths.get(neighbor._id) ?? 99;

                if (nextDepth < knownDepth) {
                    depths.set(neighbor._id, nextDepth);
                    queue.push({ node: neighbor, depth: nextDepth });
                }
            }
        }

        return depths;
    }

    private applyRule(
        effects: Map<string, CandidateEffect>,
        rule: INeighborhoodRule,
        depths: Map<string, Depth>
    ): void {
        for (const node of this.graph._nodes) {
            if (!node || isNodeHiddenStatus(node)) continue;

            const depth = depths.get(node._id) ?? 99;
            const effect = this.getEffectForDepth(rule, depth);

            if (effect) {
                this.setCandidateEffect(effects, node, effect);
            }
        }
    }

    private getEffectForDepth(rule: INeighborhoodRule, depth: Depth): CandidateEffect | null {
        if (depth === 0) {
            return {
                animation: rule.focusAnimation,
                depth,
                priority: 40
            };
        }

        if (
            depth === 1
            && (
                rule.displayMode === NeighborhoodDisplayMode.FocusAndNeighbors
                || rule.displayMode === NeighborhoodDisplayMode.FocusNeighborsSecondHop
            )
        ) {
            return {
                color: rule.neighborColor,
                animation: rule.neighborAnimation,
                depth,
                priority: 30
            };
        }

        if (depth === 2 && rule.displayMode === NeighborhoodDisplayMode.FocusNeighborsSecondHop) {
            return {
                color: rule.secondHopColor,
                animation: rule.secondHopAnimation,
                depth,
                priority: 20
            };
        }

        if (rule.otherColor) {
            return {
                color: rule.otherColor,
                dim: true,
                depth,
                priority: 10
            };
        }

        return null;
    }

    private setCandidateEffect(
        effects: Map<string, CandidateEffect>,
        node: Node,
        effect: CandidateEffect
    ): void {
        const current = effects.get(node._id);
        if (!current || effect.priority > current.priority) {
            effects.set(node._id, effect);
        }
    }
}
