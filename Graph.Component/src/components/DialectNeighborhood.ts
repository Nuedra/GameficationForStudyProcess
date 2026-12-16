import type { AchievementFlag } from './Graph';
import { normalizeAchievementFlag } from './Graph';

export enum NeighborhoodDisplayMode {
    FocusOnly = 'focus-only',
    FocusAndNeighbors = 'focus-neighbors',
    FocusNeighborsSecondHop = 'focus-second-hop'
}

export interface INeighborhoodRule {
    triggerState: AchievementFlag;
    displayMode: NeighborhoodDisplayMode;
    focusAnimation?: string;
    neighborColor?: string;
    neighborAnimation?: string;
    secondHopColor?: string;
    secondHopAnimation?: string;
    otherColor?: string;
}

export type ITransitionTable =
    Partial<Record<AchievementFlag, Partial<Record<string, AchievementFlag>>>>;

export interface IVertexTypeDef {
    id: string;
    baseType?: string;
    allowedStates: AchievementFlag[];
    defaultState: AchievementFlag;
    transitions: ITransitionTable;
    neighborhoodRules: INeighborhoodRule[];
    unreachableDisplay?: 'gray' | 'red-gray' | 'hidden';
    unreachableColor?: string;
}

export interface NeighborhoodDialectConfig {
    vertexTypes: Map<string, IVertexTypeDef>;
    warnings: string[];
}

const ALL_STATES: AchievementFlag[] = ['new', 'achived', 'available', 'hidden'];

export function parseNeighborhoodDialect(xml: string): NeighborhoodDialectConfig {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xml, 'application/xml');
    const config: NeighborhoodDialectConfig = {
        vertexTypes: new Map(),
        warnings: []
    };

    const allowedNodes = Array.from(xmlDoc.getElementsByTagName('allowedNode'));
    for (const nodeElement of allowedNodes) {
        const typeId = nodeElement.getAttribute('type') || nodeElement.getAttribute('id');
        if (typeId) {
            config.vertexTypes.set(typeId, parseVertexType(nodeElement, typeId, config.warnings));
        }
    }

    const vertexTypes = Array.from(xmlDoc.getElementsByTagName('vertexType'));
    for (const vertexTypeElement of vertexTypes) {
        const typeId = vertexTypeElement.getAttribute('id') || vertexTypeElement.getAttribute('type');
        if (typeId) {
            config.vertexTypes.set(typeId, parseVertexType(vertexTypeElement, typeId, config.warnings));
        }
    }

    const globalRules = Array.from(xmlDoc.getElementsByTagName('neighborhoodRule'))
        .filter(rule => {
            const parentName = rule.parentElement?.tagName.toLowerCase();
            return parentName !== 'allowednode' && parentName !== 'vertextype';
        });

    for (const ruleElement of globalRules) {
        const typeId = readFirstAttribute(ruleElement, ['vertexType', 'nodeType', 'type', 'for']);
        if (!typeId) {
            warn(config.warnings, 'Глобальное правило подсветки пропущено: не указан vertexType');
            continue;
        }

        const vertexType = config.vertexTypes.get(typeId) || createDefaultVertexType(typeId);
        vertexType.neighborhoodRules.push(parseNeighborhoodRule(ruleElement, typeId, config.warnings));
        config.vertexTypes.set(typeId, vertexType);
    }

    return config;
}

export function getNeighborhoodRules(
    config: NeighborhoodDialectConfig | null | undefined,
    node: { _type: string; _dialectType?: string }
): INeighborhoodRule[] {
    if (!config) return [];

    const dialectType = node?._dialectType || node?._type;
    const baseType = node?._type;

    return config.vertexTypes.get(dialectType)?.neighborhoodRules
        || config.vertexTypes.get(baseType)?.neighborhoodRules
        || [];
}

export function getVertexTypeDef(
    config: NeighborhoodDialectConfig | null | undefined,
    node: { _type: string; _dialectType?: string }
): IVertexTypeDef | undefined {
    if (!config) return undefined;

    const dialectType = node?._dialectType || node?._type;
    const baseType = node?._type;

    return config.vertexTypes.get(dialectType) || config.vertexTypes.get(baseType);
}

function parseVertexType(element: Element, id: string, warnings: string[]): IVertexTypeDef {
    const statusSettings = element.getElementsByTagName('statusSettings')[0];
    const reachabilitySettings = element.getElementsByTagName('reachabilitySettings')[0];
    const basedOnType = element.getElementsByTagName('basedOnType')[0];
    const allowedStates = parseStates(
        element.getAttribute('allowedStates') || statusSettings?.getAttribute('allowedStates')
    );
    const defaultState = normalizeAchievementFlag(
        element.getAttribute('defaultState')
        || statusSettings?.getAttribute('defaultState')
        || (element.hasAttribute('allowedStates') || statusSettings?.hasAttribute('allowedStates') ? allowedStates[0] : 'achived')
    );
    const transitions = parseTransitions(element, id, warnings);
    const neighborhoodRules = Array.from(element.getElementsByTagName('neighborhoodRule'))
        .map(ruleElement => parseNeighborhoodRule(ruleElement, id, warnings));

    return {
        id,
        baseType: normalizeBaseNodeType(
            element.getAttribute('baseType')
            || element.getAttribute('basedOn')
            || basedOnType?.getAttribute('type')
        ),
        allowedStates,
        defaultState,
        transitions,
        neighborhoodRules,
        unreachableDisplay: normalizeUnreachableDisplay(
            element.getAttribute('unreachableDisplay')
            || reachabilitySettings?.getAttribute('display')
            || reachabilitySettings?.getAttribute('unreachableDisplay')
        ),
        unreachableColor: element.getAttribute('unreachableColor')
            || reachabilitySettings?.getAttribute('color')
            || reachabilitySettings?.getAttribute('unreachableColor')
            || undefined
    };
}

function createDefaultVertexType(id: string): IVertexTypeDef {
    return {
        id,
        allowedStates: ALL_STATES.slice(),
        defaultState: 'achived',
        transitions: {},
        neighborhoodRules: [],
        unreachableDisplay: 'gray'
    };
}

function normalizeBaseNodeType(value?: string | null): string | undefined {
    const normalized = (value || '').trim().toLowerCase();

    if (!normalized) return undefined;
    if (normalized === 'rhombus') return 'rhomb';
    if (normalized === 'star') return 'star';

    return normalized;
}

function parseTransitions(element: Element, typeId: string, warnings: string[]): ITransitionTable {
    const transitions: ITransitionTable = {};
    const transitionElements = Array.from(element.getElementsByTagName('transition'));

    for (const transitionElement of transitionElements) {
        const from = normalizeAchievementFlag(transitionElement.getAttribute('from'));
        const eventName = transitionElement.getAttribute('event') || transitionElement.getAttribute('on');
        const toValue = transitionElement.getAttribute('to');

        if (!eventName || !toValue) {
            warn(warnings, `Переход состояния для "${typeId}" пропущен: нужны event/on и to`);
            continue;
        }

        if (!isKnownState(transitionElement.getAttribute('from')) || !isKnownState(toValue)) {
            warn(warnings, `Переход состояния для "${typeId}" содержит неизвестное состояние`);
        }

        transitions[from] = {
            ...(transitions[from] || {}),
            [eventName]: normalizeAchievementFlag(toValue)
        };
    }

    return transitions;
}

function parseNeighborhoodRule(element: Element, typeId: string, warnings: string[]): INeighborhoodRule {
    const triggerStateValue = readFirstAttribute(element, ['triggerState', 'state', 'flag']);
    const displayModeValue = readFirstAttribute(element, ['displayMode', 'mode']);

    if (triggerStateValue && !isKnownState(triggerStateValue)) {
        warn(warnings, `Правило подсветки для "${typeId}" содержит неизвестное состояние "${triggerStateValue}"`);
    }

    if (displayModeValue && !isKnownDisplayMode(displayModeValue)) {
        warn(warnings, `Правило подсветки для "${typeId}" содержит неизвестный режим "${displayModeValue}"`);
    }

    return {
        triggerState: normalizeAchievementFlag(triggerStateValue),
        displayMode: normalizeDisplayMode(displayModeValue),
        focusAnimation: readFirstAttribute(element, ['focusAnimation', 'animation']) || undefined,
        neighborColor: element.getAttribute('neighborColor') || undefined,
        neighborAnimation: element.getAttribute('neighborAnimation') || undefined,
        secondHopColor: element.getAttribute('secondHopColor') || undefined,
        secondHopAnimation: element.getAttribute('secondHopAnimation') || undefined,
        otherColor: element.getAttribute('otherColor') || undefined
    };
}

function parseStates(value?: string | null): AchievementFlag[] {
    if (!value) return ALL_STATES.slice();

    const states = value
        .split(',')
        .map(state => state.trim())
        .filter(Boolean)
        .map(normalizeAchievementFlag);

    return states.length ? Array.from(new Set(states)) : ALL_STATES.slice();
}

function normalizeDisplayMode(value?: string | null): NeighborhoodDisplayMode {
    const normalized = (value || NeighborhoodDisplayMode.FocusAndNeighbors).trim().toLowerCase();

    if (normalized === NeighborhoodDisplayMode.FocusOnly) return NeighborhoodDisplayMode.FocusOnly;
    if (normalized === NeighborhoodDisplayMode.FocusNeighborsSecondHop) return NeighborhoodDisplayMode.FocusNeighborsSecondHop;
    return NeighborhoodDisplayMode.FocusAndNeighbors;
}

function isKnownState(value?: string | null): boolean {
    const normalized = (value || '').trim().toLowerCase();
    return ['new', 'achived', 'achieved', 'earned', 'available', 'locked', 'hidden'].includes(normalized);
}

function isKnownDisplayMode(value?: string | null): boolean {
    const normalized = (value || '').trim().toLowerCase();
    return [
        NeighborhoodDisplayMode.FocusOnly,
        NeighborhoodDisplayMode.FocusAndNeighbors,
        NeighborhoodDisplayMode.FocusNeighborsSecondHop
    ].includes(normalized as NeighborhoodDisplayMode);
}

function normalizeUnreachableDisplay(value?: string | null): 'gray' | 'red-gray' | 'hidden' | undefined {
    const normalized = (value || '').trim().toLowerCase();

    if (normalized === 'gray') return 'gray';
    if (normalized === 'red-gray' || normalized === 'redgray') return 'red-gray';
    if (normalized === 'hidden' || normalized === 'hide') return 'hidden';

    return undefined;
}

function readFirstAttribute(element: Element, names: string[]): string | null {
    for (const name of names) {
        const value = element.getAttribute(name);
        if (value !== null && value !== '') {
            return value;
        }
    }

    return null;
}

function warn(warnings: string[], message: string): void {
    warnings.push(message);
}
