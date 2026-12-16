import { describe, expect, it } from 'vitest';
import * as GraphModel from '../src/components/Graph';
import { parseNeighborhoodDialect } from '../src/components/DialectNeighborhood';
import { ReachabilityAnalyzer } from '../src/components/ReachabilityAnalyzer';

type TestNode = GraphModel.Node;

function createNode(id: string, dialectType = 'step'): TestNode {
    const node = new GraphModel.Circle({
        id,
        type: 'circle',
        x: 0,
        y: 0,
        radius: 10,
        color: '#1976d2'
    });

    node._dialectType = dialectType;
    GraphModel.configureNodeStatus(node, 'achived');

    return node;
}

function connect(
    graph: GraphModel.Graph,
    id: string,
    source: TestNode,
    target: TestNode,
    direction: 'forward' | 'backward' | 'none' = 'forward'
): GraphModel.Line {
    const line = new GraphModel.Line({
        id,
        type: 'line',
        startX: 0,
        startY: 0,
        endX: 10,
        endY: 10,
        color: '#455a64',
        direction
    }, 'triangle', 'none', target, source);

    graph.addEdge(line);
    return line;
}

function buildDirectedGraph(): {
    graph: GraphModel.Graph;
    nodes: Record<string, TestNode>;
} {
    const graph = new GraphModel.Graph();
    const nodes = {
        start: createNode('start', 'start'),
        a: createNode('a'),
        b: createNode('b'),
        c: createNode('c'),
        against: createNode('against'),
        blocked: createNode('blocked', 'blocked'),
        gray: createNode('gray'),
        secret: createNode('secret', 'secret')
    };

    Object.values(nodes).forEach(node => graph.addNode(node));

    connect(graph, 'e_start_a', nodes.start, nodes.a);
    connect(graph, 'e_a_b', nodes.a, nodes.b);
    connect(graph, 'e_b_c', nodes.b, nodes.c);
    connect(graph, 'e_against_c', nodes.against, nodes.c);
    connect(graph, 'e_blocked_gray', nodes.blocked, nodes.gray);
    connect(graph, 'e_gray_secret', nodes.gray, nodes.secret);

    return { graph, nodes };
}

const reachabilityDialect = parseNeighborhoodDialect(`<dialect name="reachability">
  <Nodes>
    <allowedNode type="start">
      <basedOnType type="circle"/>
      <reachabilitySettings display="gray"/>
    </allowedNode>
    <allowedNode type="step">
      <basedOnType type="circle"/>
      <reachabilitySettings display="gray"/>
    </allowedNode>
    <allowedNode type="blocked">
      <basedOnType type="circle"/>
      <reachabilitySettings display="red-gray" color="#b85c5c"/>
    </allowedNode>
    <allowedNode type="secret">
      <basedOnType type="circle"/>
      <reachabilitySettings display="hidden"/>
    </allowedNode>
  </Nodes>
</dialect>`);

describe('ReachabilityAnalyzer', () => {
    it('respects direction and highlights reachable and unreachable vertices', () => {
        const { graph, nodes } = buildDirectedGraph();
        const analyzer = new ReachabilityAnalyzer(graph);

        const result = analyzer.compute({
            fromNodeIds: ['start'],
            respectDirection: true,
            reachableColor: '#2e7d32',
            startColor: '#1b5e20',
            reachableAnimation: 'pulse',
            defaultDisplay: 'gray'
        }, reachabilityDialect);

        expect(result.reachableIds.sort()).toEqual(['a', 'b', 'c', 'start']);
        expect(result.unreachableIds.sort()).toEqual(['against', 'blocked', 'gray', 'secret']);
        expect(result.effects.get('start')).toMatchObject({
            color: '#1b5e20',
            animation: 'pulse'
        });
        expect(result.effects.get('a')).toMatchObject({
            color: '#2e7d32',
            animation: 'pulse'
        });
        expect(result.effects.get('against')).toMatchObject({
            color: '#9e9e9e',
            dim: true
        });
        expect(result.effects.get('blocked')).toMatchObject({
            color: '#b85c5c',
            dim: true
        });
        expect(result.effects.get('secret')).toMatchObject({ hidden: true });

        graph.setReachabilityEffects(result.effects);
        expect(graph.isItemHidden(nodes.secret)).toBe(true);
    });

    it('can ignore direction when requested', () => {
        const { graph } = buildDirectedGraph();
        const analyzer = new ReachabilityAnalyzer(graph);

        const result = analyzer.compute({
            fromNodeIds: ['start'],
            respectDirection: false,
            defaultDisplay: 'gray'
        }, reachabilityDialect);

        expect(result.reachableIds.sort()).toEqual(['a', 'against', 'b', 'c', 'start']);
        expect(result.unreachableIds.sort()).toEqual(['blocked', 'gray', 'secret']);
    });
});
