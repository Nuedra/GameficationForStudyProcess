import { describe, expect, it } from 'vitest';
import {
    getNeighborhoodRules,
    getVertexTypeDef,
    NeighborhoodDisplayMode,
    parseNeighborhoodDialect
} from '../src/components/DialectNeighborhood';

describe('parseNeighborhoodDialect', () => {
    const dialectXml = `<dialect name="demo">
  <Nodes>
    <allowedNode type="milestone">
      <basedOnType type="circle"/>
      <statusSettings allowedStates="new,achieved,available,hidden" defaultState="available"/>
      <neighborhoodRule triggerState="new"
                        displayMode="focus-second-hop"
                        focusAnimation="pulse"
                        neighborColor="#43a047"
                        neighborAnimation="pulse"
                        secondHopColor="#29b6f6"
                        secondHopAnimation="pulse"
                        otherColor="#b0bec5"/>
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
</dialect>`;

    it('reads base type, allowed states and neighborhood rules', () => {
        const config = parseNeighborhoodDialect(dialectXml);
        const milestone = config.vertexTypes.get('milestone');

        expect(milestone).toBeDefined();
        expect(milestone?.baseType).toBe('circle');
        expect(milestone?.allowedStates).toEqual(['new', 'achived', 'available', 'hidden']);
        expect(milestone?.defaultState).toBe('available');
        expect(milestone?.neighborhoodRules[0]).toMatchObject({
            triggerState: 'new',
            displayMode: NeighborhoodDisplayMode.FocusNeighborsSecondHop,
            focusAnimation: 'pulse',
            neighborColor: '#43a047',
            secondHopColor: '#29b6f6',
            otherColor: '#b0bec5'
        });
    });

    it('resolves vertex definitions by dialect type and reachability settings', () => {
        const config = parseNeighborhoodDialect(dialectXml);
        const milestoneNode = { _dialectType: 'milestone', _type: 'circle' };
        const blockedNode = { _dialectType: 'blocked', _type: 'circle' };
        const secretNode = { _dialectType: 'secret', _type: 'circle' };

        expect(getVertexTypeDef(config, milestoneNode)?.id).toBe('milestone');
        expect(getNeighborhoodRules(config, milestoneNode)).toHaveLength(1);
        expect(getVertexTypeDef(config, blockedNode)?.unreachableDisplay).toBe('red-gray');
        expect(getVertexTypeDef(config, blockedNode)?.unreachableColor).toBe('#b85c5c');
        expect(getVertexTypeDef(config, secretNode)?.unreachableDisplay).toBe('hidden');
    });
});
