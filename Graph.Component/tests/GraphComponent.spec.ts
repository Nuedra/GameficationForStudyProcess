import { flushPromises, mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import GraphComponent from '../src/components/GraphComponent.vue';
import { achievementIcons, achievementIconGroups, getAchievementIcon } from '../src/components/achievementIcons';
import { coursePreview, iconPreview, wavePreview } from '../src/dev/previewExamples';
import {
    getLatestCanvasContext,
    runAnimationFrames
} from './setupCanvas';
import {
    achievementGraphXml,
    refreshedAchievementGraphXml
} from './fixtures/achievementGraphXml';

// Симметрично удлиняем дерево, сохраняя центр базового графа (163, 80).
const tallTree = achievementGraphXml.replace('</graph>', `
  <node id="top" type="circle"><geometry x="160" y="-100" radius="20"/></node>
  <node id="bottom" type="circle"><geometry x="160" y="260" radius="20"/></node>
  <node id="hidden" type="circle"><geometry x="160" y="5000" radius="20"/><status state="locked" flag="hidden"/></node>
</graph>`);

async function mountGraph(xml = achievementGraphXml, props: Record<string, unknown> = {}) {
    const wrapper = mount(GraphComponent, {
        attachTo: document.body,
        props: {
            xmlData: xml,
            ...props
        }
    });

    await nextTick();
    await flushPromises();
    runAnimationFrames();

    return wrapper;
}

function findById(items: any[], id: string): any {
    const item = items.find((candidate) => candidate?._id === id);

    if (!item) {
        throw new Error(`Graph item ${id} was not found`);
    }

    return item;
}

class MockPath2D {
    constructor(public data: string) {}
}

function mockIcons() {
    vi.stubGlobal('Path2D', MockPath2D);
}

describe('GraphComponent', () => {
    it('draws distinct catalogue icons for every group and exports their keys', async () => {
        mockIcons();
        expect(new Set(achievementIcons.map(i => i.id)).size).toBe(achievementIcons.length);
        for (const group of Object.keys(achievementIconGroups)) {
            const variants = achievementIcons.filter(i => i.group === group);
            expect(new Set(variants.map(i => JSON.stringify(i.layers))).size).toBeGreaterThan(1);
        }
        expect(getAchievementIcon('lab-good')?.layers).not.toEqual(getAchievementIcon('lab-perfect')?.layers);
        const wrapper = await mountGraph(iconPreview.xml);
        const vm = wrapper.vm as any;
        const exported = new DOMParser().parseFromString(vm.exportToXml(), 'application/xml');
        for (const { id, layers } of achievementIcons) {
            expect(exported.querySelector(`node[id="${id}"]`)?.getAttribute('icon')).toBe(id);
            expect(getLatestCanvasContext().calls).toContainEqual({
                name: 'stroke', args: [expect.objectContaining({ data: layers[0][1] })]
            });
        }
        wrapper.unmount();
    });

    it('draws the locked icon with its padlock and keeps the title in the tooltip only', async () => {
        mockIcons();
        const xml = achievementGraphXml.replace('label="Старт"', 'label="Старт" icon="unknown"')
            .replace('label="Экзамен"', 'label="Экзамен" icon="test-good"');
        const wrapper = await mountGraph(xml);
        const vm = wrapper.vm as any;
        expect(vm.graph.getNode('locked-node')._label_info).toMatchObject({ icon: 'test-good', locked: true });
        expect(vm.exportToXml()).toContain('test-good');
        const calls = getLatestCanvasContext().calls;
        expect(calls).toContainEqual({ name: 'stroke',
            args: [expect.objectContaining({ data: getAchievementIcon('test-good')!.layers[0][1] })] });
        expect(calls).toContainEqual({ name: 'strokeRect', args: [-12, 2, 24, 16] });
        expect(calls.some(c => c.name === 'fillText' && c.args[0] === 'Экзамен')).toBe(false);
        expect(getLatestCanvasContext().calls.some(c => c.name === 'fillText' && c.args[0] === 'Старт')).toBe(true);
        await wrapper.get('canvas').trigger('mousemove', { clientX: 272, clientY: 130 });
        expect(wrapper.get('[role="tooltip"] strong').text()).toBe('Экзамен');
        expect(wrapper.get('[role="tooltip"] span').text()).toBe('Заблокировано');
        wrapper.unmount();
    });

    it('excludes template nodes outside the course and shows the name of the real locked award', async () => {
        mockIcons();
        const xml = achievementGraphXml.replace('label="Экзамен"', 'label="Экзамен" icon="test-good"')
            .replace('</graph>', `
                <node id="unused" type="circle"><geometry x="3000" y="2000" radius="50"/>
                    <status state="locked" flag="hidden"/></node>
                <edge id="unused-edge" type="line" source="locked-node" target="unused"><geometry/></edge>
            </graph>`);
        const wrapper = await mountGraph(xml, { showViewportControls: true, vertexClickMode: 'none' });
        const vm = wrapper.vm as any;
        expect(vm.graph.isItemHidden(vm.graph.getNode('unused'))).toBe(true);
        expect(vm.graph.isItemHidden(vm.graph.getEdge('unused-edge'))).toBe(true);
        expect(vm.graph.viewportScale).toBe(1);
        const point = vm.graph.awardBurstArea(vm.graph.getNode('locked-node'));
        await wrapper.get('canvas').trigger('mousemove', { clientX: point.x, clientY: point.y });
        const tooltip = wrapper.get('[role="tooltip"]');
        expect(tooltip.get('strong').text()).toBe('Экзамен');
        expect(tooltip.get('span').text()).toBe('Заблокировано');
        wrapper.unmount();
    });

    it('falls back to a lone padlock for an unnamed node with an unknown icon', async () => {
        mockIcons();
        const wrapper = await mountGraph(achievementGraphXml.replace('label="Экзамен"', 'icon="unknown"'));
        const calls = getLatestCanvasContext().calls;
        expect(calls).toContainEqual({ name: 'strokeRect', args: [-12, 2, 24, 16] });
        expect(calls.some(c => c.name === 'stroke' && c.args[0] instanceof Path2D)).toBe(false);
        await wrapper.get('canvas').trigger('mousemove', { clientX: 272, clientY: 130 });
        expect(wrapper.get('[role="tooltip"]').text()).toBe('Заблокировано');
        wrapper.unmount();
    });

    it('retains the tooltip when zoomed out and draws the title when zoomed in', async () => {
        mockIcons();
        const wrapper = await mountGraph(achievementGraphXml.replace('label="Старт"', 'label="Старт" icon="lab-start"'));
        const calls = getLatestCanvasContext().calls;
        const hasTitle = () => calls.some(c => c.name === 'fillText' && c.args[0] === 'Старт');
        expect(hasTitle()).toBe(false);
        await wrapper.get('canvas').trigger('mousemove', { clientX: 127, clientY: 130 });
        expect(wrapper.get('[role="tooltip"]').text()).toContain('Старт');
        vi.spyOn(getLatestCanvasContext(), 'getTransform').mockReturnValue({ a: 2, b: 0 } as DOMMatrix);
        (wrapper.vm as any).graph.requestRedraw();
        runAnimationFrames();
        expect(hasTitle()).toBe(true);
        wrapper.unmount();
    });

    it('renders at Retina resolution without changing the camera, labels or pointer targets', async () => {
        vi.stubGlobal('devicePixelRatio', 2);
        mockIcons();
        const wrapper = await mountGraph(achievementGraphXml.replace('label="Старт"', 'label="Старт" icon="lab-start"'),
            { showViewportControls: true });
        const vm = wrapper.vm as any;
        const canvas = wrapper.get('canvas');
        const ctx = getLatestCanvasContext();
        expect(canvas.element.width).toBe(840);
        expect(canvas.element.height).toBe(520);
        expect(canvas.element.getBoundingClientRect()).toMatchObject({ width: 420, height: 260 });
        expect(ctx.calls).toContainEqual({ name: 'clearRect', args: [0, 0, 840, 520] });
        expect(ctx.calls).toContainEqual({ name: 'setTransform', args: [2, 0, 0, 2, 94, 100] });
        expect(vm.graph.getCamera()).toEqual({ x: 163, y: 80, zoom: 1 });
        await canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        expect(wrapper.get('[role="tooltip"]').text()).toContain('Старт');

        const transform = vi.spyOn(ctx, 'getTransform').mockReturnValue({ a: 2, b: 0 } as DOMMatrix);
        ctx.calls.length = 0;
        runAnimationFrames();
        const hasTitle = () => ctx.calls.some(c => c.name === 'fillText' && c.args[0] === 'Старт');
        expect(hasTitle()).toBe(false);
        transform.mockReturnValue({ a: 2.5, b: 0 } as DOMMatrix);
        await wrapper.get('[aria-label="Увеличить"]').trigger('click');
        runAnimationFrames();
        expect(hasTitle()).toBe(true);
        expect(vm.graph.getCamera()).toEqual({ x: 163, y: 80, zoom: 1.25 });
        await wrapper.setProps({ width: 600, height: 340 });
        expect(canvas.element.width).toBe(1200);
        expect(vm.graph.getCamera()).toEqual({ x: 163, y: 80, zoom: 1.25 });
        wrapper.unmount();
    });

    it('redraws on a density change alone and handles rounding at fractional display scales', async () => {
        const queries: EventTarget[] = [];
        vi.stubGlobal('devicePixelRatio', 1);
        vi.stubGlobal('matchMedia', (media: string) => {
            const query = new EventTarget();
            if (media.includes('resolution')) queries.push(query);
            return query;
        });
        const wrapper = await mountGraph(achievementGraphXml, { width: 421, height: 261, showViewportControls: true });
        const vm = wrapper.vm as any;
        vm.zoomFromCenter(1.25);
        vm.graph.panBy(25, 0);
        const camera = vm.graph.getCamera();
        const canvas = wrapper.get('canvas').element;
        vi.stubGlobal('devicePixelRatio', 1.5);
        queries[0].dispatchEvent(new Event('change'));
        runAnimationFrames();
        expect(canvas.width).toBe(632);
        expect(canvas.height).toBe(392);
        expect(vm.graph.getCamera()).toEqual(camera);
        const transforms = getLatestCanvasContext().calls.filter(call => call.name === 'setTransform');
        const [sx, , , sy] = transforms[transforms.length - 1].args;
        expect(sx).toBeCloseTo(1.25 * 632 / 421, 6);
        expect(sy).toBeCloseTo(1.25 * 392 / 261, 6);
        vi.stubGlobal('devicePixelRatio', 2);
        queries[1].dispatchEvent(new Event('change'));
        expect(canvas.width).toBe(842);
        expect(vm.graph.getCamera()).toEqual(camera);
        wrapper.unmount();
        queries[2].dispatchEvent(new Event('change'));
        expect(queries).toHaveLength(3);
    });

    it('creates graph objects from XML and applies achievement status styles', async () => {
        const wrapper = await mountGraph();
        const vm = wrapper.vm as any;
        const canvas = wrapper.find('canvas').element as HTMLCanvasElement;

        const earnedNode = findById(vm.getNodes(), 'earned-node');
        const lockedNode = findById(vm.getNodes(), 'locked-node');
        const availableEdge = findById(vm.getEdges(), 'available-edge');
        const lockedEdge = findById(vm.getEdges(), 'locked-edge');

        expect(canvas.width).toBe(420);
        expect(canvas.height).toBe(260);
        expect(canvas.style.backgroundColor).toBe('rgb(240, 244, 255)');
        expect(vm.getNodes()).toHaveLength(2);
        expect(vm.getEdges()).toHaveLength(2);

        expect(earnedNode._color).toBe('#4caf50');
        expect(earnedNode._info).toBe('Достижение получено');
        expect(lockedNode._color).toBe('#cfd8dc');
        expect(lockedNode._info).toBe('Заблокировано');
        expect(lockedNode._label_info).toMatchObject({
            text: 'Экзамен',
            icon: 'lock'
        });

        expect(availableEdge._color).toBe('#f9a825');
        expect(availableEdge._info).toBe('Достижение доступно для получения');
        expect(availableEdge._source?._id).toBe('earned-node');
        expect(availableEdge._target?._id).toBe('locked-node');
        expect(lockedEdge._color).toBe('#90a4ae');
        expect(lockedEdge._isEdgeDash).toBe(true);
        expect(lockedEdge._source?._id).toBe('locked-node');
        expect(lockedEdge._target?._id).toBe('earned-node');
    });

    it.each(['earned', 'available'])('shows %s details but only the name and status for a locked node', async state => {
        const xml = achievementGraphXml
            .replace('<status state="earned" />', '<status state="' + state + '"/>' +
                '<description>Код &lt;теста&gt;</description><condition>Сдача в срок</condition>')
            .replace('label="Экзамен"', 'label="Экзамен" rarity="legendary" info="Тайна"')
            .replace('<status state="locked" />', '<status state="locked"/>' +
                '<description>Скрыто</description><condition>Секрет</condition>');
        const wrapper = await mountGraph(xml);
        const canvas = wrapper.get('canvas');
        const tooltip = '[role="tooltip"]';
        await canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        const card = wrapper.get(tooltip);
        expect(card.classes()).not.toContain('tooltip');
        expect(card.text()).toContain('Старт');
        expect(card.get('span').text()).toBe(state === 'earned'
            ? 'Достижение получено'
            : 'Достижение доступно для получения');
        expect(card.get('.graph-description').text()).toBe('Код <теста>');
        expect(card.find('.graph-condition').exists()).toBe(state === 'available');
        expect(card.text().includes('Как получить')).toBe(state === 'available');
        expect(card.text().includes('Сдача в срок')).toBe(state === 'available');
        await canvas.trigger('mousemove', { clientX: 272, clientY: 130 });
        expect(wrapper.get(tooltip).text()).toBe('ЭкзаменЗаблокировано');
        expect(wrapper.find('.graph-rarity').exists()).toBe(false);
        await canvas.trigger('mouseleave');
        expect(wrapper.find(tooltip).exists()).toBe(false);
        wrapper.unmount();
    });

    it.each([
        ['earned', 'common', 'Обычное'],
        ['available', 'rare', 'Редкое'],
        ['earned', 'epic', 'Эпическое'],
        ['available', 'legendary', 'Легендарное']
    ])('shows the %s node rarity %s in its own color', async (state, rarity, label) => {
        const xml = achievementGraphXml
            .replace('label="Старт"', `label="Старт" rarity="${rarity}"`)
            .replace('state="earned"', `state="${state}"`);
        const wrapper = await mountGraph(xml);
        await wrapper.get('canvas').trigger('mousemove', { clientX: 127, clientY: 130 });
        const badge = wrapper.get('[role="tooltip"] .graph-rarity');
        expect(badge.text()).toBe(label);
        expect(badge.attributes('data-rarity')).toBe(rarity);
        wrapper.unmount();
    });

    it('clears tooltips on reload and keeps plain XML info outside NIR', async () => {
        const wrapper = await mountGraph('<graph><node type="circle" id="a" info="Пример">' +
            '<geometry x="80" y="80" radius="24"/></node></graph>');
        await wrapper.get('canvas').trigger('mousemove', { clientX: 400, clientY: 300 });
        expect(wrapper.get('[role="tooltip"]').text()).toBe('Пример');
        await wrapper.setProps({ xmlData: achievementGraphXml });
        expect(wrapper.find('[role="tooltip"]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('centers the notified award without dismissing its animation and restores the overview', async () => {
        const xml = achievementGraphXml.replace('state="earned"', 'state="earned" awardId="a1" pendingAwardId="a1"');
        const wrapper = await mountGraph(xml, { targetAwardId: 'a1', showAnalysisControls: true });
        const vm = wrapper.vm as any;
        const node = vm.graph.getNode('earned-node');
        expect(vm.getObjectAt(210, 130)).toBe(node);
        expect(vm.graph.getRenderEffect(node)?.color).toBe('#155bc4');
        expect(node._celebrating).toBe(true);
        expect(wrapper.emitted('award-viewed')).toBeUndefined();
        const reset = wrapper.findAll('button').find(button => button.text() === 'Показать всё дерево');
        await reset!.trigger('click');
        expect(vm.graph.getRenderEffect(node)).toBeUndefined();
        expect(vm.getObjectAt(127, 130)).toBe(node);
        expect(node._celebrating).toBe(true);
        wrapper.unmount();
    });

    it('removes the notification ring after hover and keeps the viewed award centered on reload', async () => {
        const viewed = achievementGraphXml.replace('state="earned"', 'state="earned" awardId="a1"');
        const pending = viewed.replace('awardId="a1"', 'awardId="a1" pendingAwardId="a1"');
        const wrapper = await mountGraph(pending, { targetAwardId: 'a1' });
        const vm = wrapper.vm as any;
        const node = vm.graph.getNode('earned-node');
        await wrapper.get('canvas').trigger('mousemove', { clientX: 210, clientY: 130 });
        await wrapper.get('canvas').trigger('mouseleave');
        vi.spyOn(performance, 'now').mockReturnValue(node._awardBurst.startedAt + 4000);
        runAnimationFrames();
        expect(node._awardBurst).toBeUndefined();
        expect(vm.graph.getRenderEffect(node)).toBeUndefined();
        expect(vm.getObjectAt(210, 130)).toBe(node);
        await wrapper.setProps({ xmlData: viewed });
        const reloaded = vm.graph.getNode('earned-node');
        expect(vm.graph.getRenderEffect(reloaded)).toBeUndefined();
        expect(vm.getObjectAt(210, 130)).toBe(reloaded);
        wrapper.unmount();
    });

    it('centers graph nodes in the viewport after loading XML', async () => {
        const wrapper = await mountGraph();
        const vm = wrapper.vm as any;

        expect(vm.graph._scale).toBe(1);
        expect(vm.graph._offsetX).toBeCloseTo(47);
        expect(vm.graph._offsetY).toBeCloseTo(50);
    });

    it('zooms around the center with buttons and fits the entire graph', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { showViewportControls: true });
        const graph = (wrapper.vm as any).graph;
        const center = graph.screenToGraph(210, 130);
        const zoomIn = wrapper.get('[aria-label="Увеличить"]');
        await zoomIn.trigger('click');
        expect(wrapper.get('.scale').text()).toBe('125%');
        expect(graph.screenToGraph(210, 130)).toEqual(center);
        await wrapper.get('[aria-label="Уменьшить"]').trigger('click');
        expect(wrapper.get('.scale').text()).toBe('100%');
        for (let i = 0; i < 8; i++) await zoomIn.trigger('click');
        expect(zoomIn.attributes('disabled')).toBeDefined();
        graph.panBy(60, 10);
        await wrapper.get('[aria-label="Вписать граф"]').trigger('click');
        expect(wrapper.get('.scale').text()).toBe('100%');
        expect(graph.screenToGraph(210, 130)).toEqual(center);
        wrapper.unmount();
    });

    it('fits a large tree below 20% and preserves its visible center across resizes', async () => {
        const xml = achievementGraphXml.replace('x="180"', 'x="3180"');
        const wrapper = await mountGraph(xml, { showViewportControls: true });
        const graph = (wrapper.vm as any).graph;
        const fit = graph.viewportScale;
        expect(fit).toBeLessThan(0.2);
        await wrapper.get('[aria-label="Увеличить"]').trigger('click');
        graph.panBy(60, -35);
        const center = graph.screenToGraph(210, 130);
        await wrapper.setProps({ width: 840, height: 520 });
        expect(graph.screenToGraph(420, 260).x).toBeCloseTo(center.x);
        expect(graph.screenToGraph(420, 260).y).toBeCloseTo(center.y);
        expect(graph.viewportScale).toBeCloseTo(fit * 2 * 1.25);
        wrapper.unmount();
    });

    it('moves the toolbar into fullscreen and returns it on Escape without losing analysis', async () => {
        const toolbar = document.createElement('div');
        toolbar.id = 'viewport-toolbar';
        document.body.append(toolbar);
        const wrapper = await mountGraph(achievementGraphXml, {
            showViewportControls: true, showAnalysisControls: true, enableNeighbors: false,
            controlsTarget: '#viewport-toolbar'
        });
        toolbar.querySelectorAll('button')[1].click();
        await wrapper.get('canvas').trigger('click', { clientX: 127, clientY: 130 });
        const graph = (wrapper.vm as any).graph;
        toolbar.querySelector<HTMLButtonElement>('[aria-label="На весь экран"]')!.click();
        await nextTick();
        expect(wrapper.classes()).toContain('graph-fullscreen');
        expect(toolbar.querySelector('.graph-tools')).toBeNull();
        await wrapper.get('[aria-label="Выйти из полноэкранного режима"]').trigger('keydown', { key: 'Escape' });
        expect(wrapper.classes()).not.toContain('graph-fullscreen');
        expect(toolbar.querySelector('[aria-pressed="true"]')?.textContent).toBe('Достижимость');
        expect(graph.getRenderEffect(graph.getNode('earned-node')).color).toBe('#8055cc');
        wrapper.unmount();
        toolbar.remove();
    });

    it.each(['earned', 'available', 'locked'])('hides the node tooltip when moving to a %s edge', async state => {
        const xml = achievementGraphXml.replace('state="available"', `state="${state}"`);
        const wrapper = await mountGraph(xml);
        const canvas = wrapper.get('canvas');
        await canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        expect(wrapper.get('[role="tooltip"]').text()).toContain('Старт');
        await canvas.trigger('mousemove', { clientX: 180, clientY: 130 });
        expect((wrapper.vm as any).graph.hovered._id).toBe('available-edge');
        expect(wrapper.find('[role="tooltip"]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('renders earned links as solid green arrows without a tooltip after refresh', async () => {
        const wrapper = await mountGraph();
        const xml = refreshedAchievementGraphXml.replace('id="available-edge"', 'id="available-edge" endArrow=">"')
            .replace('isEdgeDash="false"', 'isEdgeDash="true"');
        await wrapper.setProps({ xmlData: xml });
        const graph = (wrapper.vm as any).graph;
        const edge = graph.getEdge('available-edge');
        expect(edge._isEdgeDash).toBe(false);
        const context = getLatestCanvasContext();
        graph.zoomAt(180, 130, 0.5);
        context.calls.length = 0;
        edge.draw_canvas(context);
        expect(context.calls).toContainEqual({ name: 'set:strokeStyle', args: ['#2e7d32'] });
        expect(context.calls).toContainEqual({ name: 'set:fillStyle', args: ['#2e7d32'] });
        expect(context.calls).toContainEqual({ name: 'set:lineWidth', args: [6] });
        await wrapper.get('canvas').trigger('mousemove', { clientX: 180, clientY: 130 });
        expect(wrapper.find('[role="tooltip"]').exists()).toBe(false);
        wrapper.unmount();
    });

    it('keeps NIR arrows readable when zoomed out and clear of the highlighted node', async () => {
        const xml = achievementGraphXml.replace('id="available-edge"', 'id="available-edge" endArrow=">"');
        const wrapper = await mountGraph(xml, { showAnalysisControls: true });
        const graph = (wrapper.vm as any).graph;
        const edge = graph.getEdge('available-edge');
        graph.zoomAt(127, 130, 0.32);
        runAnimationFrames();
        const head = edge._endArrow.geometry();
        expect((head.tip.x - head.left.x) * graph.viewportScale).toBeCloseTo(8);
        expect((edge._endX - head.tip.x) * graph.viewportScale).toBeCloseTo(3);
        expect(head.join.x).toBeLessThan(head.tip.x);
        await wrapper.findAll('.graph-modes button')[1].trigger('click');
        await wrapper.get('canvas').trigger('click', { clientX: 127, clientY: 130 });
        expect(edge._endArrow.geometry().tip.x).toBeLessThan(head.tip.x);
        graph.zoomAt(127, 130, 15);
        const enlarged = edge._endArrow.geometry();
        expect((enlarged.tip.x - enlarged.left.x) * graph.viewportScale).toBeCloseTo(20);
        wrapper.unmount();
    });

    it('highlights a bent arrow along its real segments and keeps its tip on hover and click', async () => {
        const xml = '<graph><edge id="bent" type="line" endArrow="triangle"><status state="locked"/>' +
            '<lineGeometry startX="0" startY="100" endX="100" endY="0"/>' +
            '<internalPoint x="100" y="100"/></edge></graph>';
        const wrapper = await mountGraph(xml);
        const edge = (wrapper.vm as any).graph.getEdge('bent');
        expect(edge.is_inside(50, 100)).toBe(true);
        expect(edge.is_inside(100, 50)).toBe(true);
        expect(edge.is_inside(50, 50)).toBe(false);
        const head = edge._endArrow.geometry();
        expect(head.tip.x).toBe(100);
        expect(head.tip.y).toBeLessThan(head.left.y);
        const ctx = getLatestCanvasContext();
        for (const draw of ['draw_hovered', 'draw_clicked']) {
            const start = ctx.calls.length;
            edge[draw](ctx);
            const calls = ctx.calls.slice(start);
            expect(calls).toContainEqual({ name: 'moveTo', args: [head.tip.x, head.tip.y] });
            expect(calls).toContainEqual({ name: 'fill', args: [] });
        }
        wrapper.unmount();
    });

    it('draws edges before nodes on canvas', async () => {
        await mountGraph();

        const context = getLatestCanvasContext();
        const firstAvailableEdgeStroke = context.calls.findIndex((call) =>
            call.name === 'set:strokeStyle' && call.args[0] === '#f9a825');
        const firstLockedEdgeStroke = context.calls.findIndex((call) =>
            call.name === 'set:strokeStyle' && call.args[0] === '#90a4ae');
        const firstEarnedNodeFill = context.calls.findIndex((call) =>
            call.name === 'set:fillStyle' && call.args[0] === '#4caf50');
        const firstLockedNodeFill = context.calls.findIndex((call) =>
            call.name === 'set:fillStyle' && call.args[0] === '#cfd8dc');

        expect(firstAvailableEdgeStroke).toBeGreaterThanOrEqual(0);
        expect(firstLockedEdgeStroke).toBeGreaterThanOrEqual(0);
        expect(firstEarnedNodeFill).toBeGreaterThanOrEqual(0);
        expect(firstLockedNodeFill).toBeGreaterThanOrEqual(0);
        expect(firstAvailableEdgeStroke).toBeLessThan(firstEarnedNodeFill);
        expect(firstLockedEdgeStroke).toBeLessThan(firstLockedNodeFill);
    });

    it('updates rendered graph when XML changes', async () => {
        const wrapper = await mountGraph();
        const vm = wrapper.vm as any;

        expect(findById(vm.getNodes(), 'locked-node')._color).toBe('#cfd8dc');
        expect(findById(vm.getEdges(), 'available-edge')._color).toBe('#f9a825');

        await wrapper.setProps({
            xmlData: refreshedAchievementGraphXml
        });
        await nextTick();
        await flushPromises();
        runAnimationFrames();

        expect(vm.getNodes()).toHaveLength(2);
        expect(vm.getEdges()).toHaveLength(1);
        expect(findById(vm.getNodes(), 'locked-node')._color).toBe('#4caf50');
        expect(findById(vm.getEdges(), 'available-edge')._color).toBe('#2e7d32');
    });

    it('scrolls only the graph vertically in wheel units without changing scale or retaining hover', async () => {
        const wrapper = await mountGraph(tallTree, { showViewportControls: true });
        const vm = wrapper.vm as any;
        vm.zoomFromCenter(2);
        const canvas = wrapper.get('canvas');
        await canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        const wheel = new WheelEvent('wheel', { deltaX: 12, deltaY: 32, cancelable: true });
        canvas.element.dispatchEvent(wheel);
        await nextTick();
        expect(wheel.defaultPrevented).toBe(true);
        expect(wrapper.find('[role="tooltip"]').exists()).toBe(false);
        expect(vm.graph.hovered).toBeNull();
        expect(vm.graph._offsetX).toBe(47);
        expect(vm.graph._offsetY).toBe(18);
        expect(vm.getObjectAt(127, 98)?._id).toBe('earned-node');
        canvas.element.dispatchEvent(new WheelEvent('wheel', { deltaY: -2, deltaMode: WheelEvent.DOM_DELTA_LINE }));
        expect(vm.graph._offsetY).toBe(50);
        canvas.element.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, deltaMode: WheelEvent.DOM_DELTA_PAGE }));
        expect(vm.graph._offsetY + 280).toBe(260 - 24);
        canvas.element.dispatchEvent(new WheelEvent('wheel', { deltaY: -10000 }));
        expect(vm.graph._offsetY - 120).toBe(24);
        expect(wrapper.get('.scale').text()).toBe('100%');
        wrapper.unmount();
    });

    it.each([-1, 1])('lets the page scroll past the tree edge in direction %i', async direction => {
        const wrapper = await mountGraph(tallTree);
        (wrapper.vm as any).zoomFromCenter(2);
        const canvas = wrapper.get('canvas').element;
        const wheel = (deltaY: number) => {
            const event = new WheelEvent('wheel', { deltaY, cancelable: true });
            canvas.dispatchEvent(event);
            return event.defaultPrevented;
        };

        expect(wheel(direction * 1000)).toBe(true);
        expect(wheel(direction * 20)).toBe(false);
        expect(wheel(-direction * 20)).toBe(true);
        wrapper.unmount();
    });

    it('lets the page scroll over a fitted tree except in fullscreen', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { showViewportControls: true });
        const canvas = wrapper.get('canvas').element;
        const wheel = () => new WheelEvent('wheel', { deltaY: -30, cancelable: true });
        expect(canvas.dispatchEvent(wheel())).toBe(true);
        await wrapper.get('[aria-label="На весь экран"]').trigger('click');
        expect(canvas.dispatchEvent(wheel())).toBe(false);
        wrapper.unmount();
    });

    it('keeps a tree centered when it fits with just a few pixels to spare', async () => {
        const wrapper = await mountGraph(tallTree);
        const graph = (wrapper.vm as any).graph;
        graph.zoomAt(210, 130, 1.25);
        graph.panBy(0, 10000);
        expect(graph._offsetY - 120 * graph.viewportScale).toBe(5);
        wrapper.unmount();
    });

    it('centers a short tree vertically and keeps horizontal dragging independent', async () => {
        const wrapper = await mountGraph();
        const graph = (wrapper.vm as any).graph;
        graph.panBy(35, 10000);
        expect(graph._offsetX).toBe(82);
        expect(graph._offsetY).toBe(50);
        graph.panBy(0, -10000);
        expect(graph._offsetY).toBe(50);
        wrapper.unmount();
    });

    it('clamps a saved camera and keeps the edge gap at different scales and window sizes', async () => {
        const wrapper = await mountGraph(tallTree, { showViewportControls: true });
        const graph = (wrapper.vm as any).graph;
        graph.restoreCamera({ x: 163, y: 5000, zoom: 4 });
        expect(graph.viewportScale).toBe(2);
        expect(graph._offsetY + 280 * 2).toBe(260 - 24);
        graph.panBy(0, 10000);
        expect(graph._offsetY - 120 * 2).toBe(24);
        graph.zoomAt(210, 130, 0.5);
        expect(graph._offsetY - 120).toBe(24);
        await wrapper.setProps({ height: 520 });
        expect(graph._offsetY - 120 * graph.viewportScale).toBe(24);
        graph.zoomAt(210, 260, 0.5);
        expect(graph.screenToGraph(210, 260).y).toBeCloseTo(80);
        wrapper.unmount();
    });

    it('zooms and fits with keys on the canvas or toolbar only', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { showViewportControls: true });
        const graph = (wrapper.vm as any).graph;
        const canvas = wrapper.get('canvas');
        const center = graph.screenToGraph(210, 130);
        const zoom = new KeyboardEvent('keydown', { key: '=', metaKey: true, cancelable: true });
        canvas.element.dispatchEvent(zoom);
        await nextTick();
        expect(zoom.defaultPrevented).toBe(true);
        expect(wrapper.get('.scale').text()).toBe('125%');
        expect(graph.screenToGraph(210, 130)).toEqual(center);
        await wrapper.get('[aria-label="Уменьшить"]').trigger('keydown', { key: '-', ctrlKey: true });
        expect(wrapper.get('.scale').text()).toBe('100%');
        await canvas.trigger('keydown', { key: '+' });
        expect(graph.viewportScale).toBe(1.25);
        graph.panBy(20, -40);
        await canvas.trigger('keydown', { key: '0' });
        expect(graph.screenToGraph(210, 130)).toEqual(center);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
        expect(graph.viewportScale).toBe(1);
        wrapper.unmount();
    });

    it.each([10, 127, 180])('drags from x=%i without changing reachability, then accepts a click', async clientX => {
        const wrapper = await mountGraph(tallTree, { showAnalysisControls: true, enableNeighbors: false });
        const vm = wrapper.vm as any;
        vm.zoomFromCenter(2);
        const canvas = wrapper.get('canvas');
        await wrapper.findAll('.graph-modes button')[1].trigger('click');
        await canvas.trigger('click', { clientX: 127, clientY: 130 });
        const start = { clientX, clientY: 130, pointerId: 7, button: 0 };
        const end = { ...start, clientX: clientX + 35, clientY: 94 };
        canvas.element.dispatchEvent(new PointerEvent('pointerdown', start));
        canvas.element.dispatchEvent(new PointerEvent('pointermove', end));
        canvas.element.dispatchEvent(new PointerEvent('pointerup', end));
        await canvas.trigger('click', end);
        expect(vm.getObjectAt(162, 94)?._id).toBe('earned-node');
        expect(vm.graph._offsetX).toBe(82);
        expect(vm.graph._offsetY).toBe(14);
        expect(vm.focusId).toBe('earned-node');
        const point = { ...start, clientX: 162, clientY: 94 };
        canvas.element.dispatchEvent(new PointerEvent('pointerdown', point));
        canvas.element.dispatchEvent(new PointerEvent('pointermove', { ...point, clientX: 164 }));
        canvas.element.dispatchEvent(new PointerEvent('pointerup', point));
        await canvas.trigger('click', point);
        expect(vm.focusId).toBe('');
        expect(vm.graph._offsetX).toBe(82);
        wrapper.unmount();
    });

    it('stops moving after capture loss and ignores right button drags', async () => {
        const wrapper = await mountGraph();
        const canvas = wrapper.get('canvas');
        const point = { pointerId: 1, clientX: 10, clientY: 10 };
        canvas.element.dispatchEvent(new PointerEvent('pointerdown', { ...point, button: 0 }));
        canvas.element.dispatchEvent(new PointerEvent('lostpointercapture', point));
        canvas.element.dispatchEvent(new PointerEvent('pointermove', { ...point, clientX: 90 }));
        canvas.element.dispatchEvent(new PointerEvent('pointerdown', { ...point, button: 2 }));
        canvas.element.dispatchEvent(new PointerEvent('pointermove', { ...point, clientX: 100 }));
        expect((wrapper.vm as any).graph._offsetX).toBe(47);
        wrapper.unmount();
    });

    it('clears graph data through public API', async () => {
        const wrapper = await mountGraph();
        const vm = wrapper.vm as any;

        expect(vm.getNodes()).toHaveLength(2);
        expect(vm.getEdges()).toHaveLength(2);

        vm.clearGraph();
        runAnimationFrames();

        expect(vm.getNodes()).toHaveLength(0);
        expect(vm.getEdges()).toHaveLength(0);
    });

    it('keeps NIR styles and celebrates only newly earned nodes on refresh', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { celebrateUpdates: true });
        const vm = wrapper.vm as any;
        expect(vm.graph.getNode('earned-node')._celebrating).toBe(false);
        await wrapper.setProps({ xmlData: refreshedAchievementGraphXml });
        const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60000);
        runAnimationFrames();
        const node = vm.graph.getNode('locked-node');
        expect(node._color).toBe('#4caf50');
        expect(node._celebrating).toBe(true);
        expect(vm.graph.getNode('earned-node')._celebrating).toBe(false);
        expect(getLatestCanvasContext().calls).toContainEqual({ name: 'set:fillStyle', args: ['#ff7043'] });
        await wrapper.get('canvas').trigger('mousemove', { clientX: 272, clientY: 130 });
        expect(node._celebrating).toBe(false);
        const start = node._awardBurst.startedAt;
        await wrapper.get('canvas').trigger('mouseleave');
        getLatestCanvasContext().calls.length = 0;
        clock.mockReturnValue(start + 300);
        runAnimationFrames();
        const calls = getLatestCanvasContext().calls;
        expect(calls).toContainEqual({ name: 'scale', args: [1.2, 1.2] });
        expect(calls.some(call => call.name === 'createRadialGradient')).toBe(true);
        expect(calls).not.toContainEqual({ name: 'set:fillStyle', args: ['#ff7043'] });
        clock.mockReturnValue(start + 1800);
        runAnimationFrames();
        expect(node._awardBurst).toBeUndefined();
        expect(calls).toContainEqual({ name: 'set:strokeStyle', args: ['#ffe889'] });
        clock.mockReturnValue(start + 3500);
        runAnimationFrames();
        const count = getLatestCanvasContext().calls.length;
        runAnimationFrames();
        expect(getLatestCanvasContext().calls).toHaveLength(count);
        wrapper.unmount();
    });

    it.each([
        ['common', '#ffffff', 1, 10],
        ['rare', '#63caff', 2, 20],
        ['epic', '#d099ff', 3, 35],
        ['legendary', '#ffdc58', 4, 50]
    ] as const)('plays the %s burst only on first hover', async (rarity, color, waves, count) => {
        const xml = achievementGraphXml.replace('label="Старт"', `label="Старт" rarity="${rarity}"`)
            .replace('state="earned"', 'state="earned" pendingAwardId="a1"');
        const wrapper = await mountGraph(xml);
        const canvas = wrapper.get('canvas');
        const node = (wrapper.vm as any).graph.getNode('earned-node');
        const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
        const hover = () => canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        expect(node._awardBurst).toBeUndefined();
        await hover();
        await canvas.trigger('mouseleave');
        clock.mockReturnValue(1650);
        const calls = getLatestCanvasContext().calls;
        calls.length = 0;
        runAnimationFrames();
        expect(calls.filter(c => c.name === 'set:strokeStyle' && c.args[0] === color)).toHaveLength(waves);
        const burst = calls.slice(calls.findIndex(c => c.name === 'set:strokeStyle' && c.args[0] === color));
        expect(burst.filter(c => c.name === 'set:fillStyle' && c.args[0] === color)).toHaveLength(count);
        const halo = { common: '#9bafc7', rare: '#268cff', epic: '#ae58ed', legendary: '#ffb21a' };
        expect(burst).toContainEqual({ name: 'set:strokeStyle', args: [halo[rarity]] });
        await hover();
        expect(node._awardBurst.startedAt).toBe(1000);
        clock.mockReturnValue(2800);
        runAnimationFrames();
        await canvas.trigger('mouseleave');
        await hover();
        expect(node._awardBurst).toBeUndefined();
        expect(wrapper.emitted('award-viewed')).toEqual([['a1']]);
        wrapper.unmount();
    });

    it('reveals connected achievements in order only on the first visit per course and tab', async () => {
        mockIcons();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const props = { animateCourse: true, cameraKey: 'student:course-1:2026' };
        const wrapper = await mountGraph(coursePreview.xml, props);
        const vm = wrapper.vm as any;
        const canvas = wrapper.get('canvas');
        clock.mockReturnValue(250);
        runAnimationFrames();
        expect(vm.getObjectAt(130, 260)?._id).toBe('common');
        expect(vm.getObjectAt(790, 260)).toBeNull();
        await canvas.trigger('mousemove', { clientX: 790, clientY: 260 });
        expect(wrapper.emitted('award-viewed')).toBeUndefined();
        clock.mockReturnValue(1300);
        runAnimationFrames();
        expect(vm.getObjectAt(790, 260)?._id).toBe('legendary');
        expect(vm.graph.entrance).toBeUndefined();
        await wrapper.setProps({ xmlData: coursePreview.xml + ' ' });
        expect(vm.getObjectAt(790, 260)?._id).toBe('legendary');
        wrapper.unmount();
        const again = await mountGraph(coursePreview.xml, props);
        expect((again.vm as any).graph.entrance).toBeUndefined();
        again.unmount();
        const other = await mountGraph(coursePreview.xml, { ...props, cameraKey: 'student:course-2:2026' });
        expect((other.vm as any).graph.entrance).toBeDefined();
        other.unmount();
        sessionStorage.clear();
    });

    it('skips the intro for notifications and stops it when the student zooms', async () => {
        const xml = achievementGraphXml.replace('state="earned"', 'state="earned" awardId="a1"');
        const focused = await mountGraph(xml, { animateCourse: true, targetAwardId: 'a1' });
        expect((focused.vm as any).graph.entrance).toBeUndefined();
        focused.unmount();
        const wrapper = await mountGraph(xml, { animateCourse: true });
        const vm = wrapper.vm as any;
        expect(vm.graph.entrance).toBeDefined();
        vm.zoomFromCenter(1.25);
        expect(vm.graph.entrance).toBeUndefined();
        wrapper.unmount();
    });

    it('celebrates the whole course once after the last pending award, ignoring hidden nodes', async () => {
        let id = 0;
        const xml = refreshedAchievementGraphXml.replace(/<status state="earned" \/>/g,
            () => `<status state="earned" pendingAwardId="award-${++id}"/>`)
            .replace('</graph>', '<node id="hidden" type="circle"><geometry x="1" y="2" radius="1"/><status state="locked" flag="hidden"/></node></graph>');
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const wrapper = await mountGraph(xml, { animateCourse: true });
        clock.mockReturnValue(1500);
        runAnimationFrames();
        const hover = (clientX: number) => wrapper.get('canvas').trigger('mousemove', { clientX, clientY: 130 });
        await hover(272);
        expect(wrapper.find('.course-finale').exists()).toBe(false);
        await hover(127);
        const finale = wrapper.get('.course-finale');
        expect(finale.text()).toContain('Все достижения получены');
        expect(finale.attributes('style')).toContain('1800ms');
        expect(wrapper.emitted('award-viewed')).toEqual([['award-2'], ['award-1']]);
        await finale.trigger('animationend');
        await hover(272);
        expect(wrapper.find('.course-finale').exists()).toBe(false);
        await wrapper.setProps({ xmlData: xml + ' ' });
        await hover(127);
        expect(wrapper.find('.course-finale').exists()).toBe(false);
        wrapper.unmount();
    });

    it.each(['locked', 'available'])('does not finish a course with an outstanding %s award', async state => {
        const xml = achievementGraphXml.replace('state="earned"', 'state="earned" pendingAwardId="a1"')
            .replace('state="locked"', `state="${state}"`);
        const wrapper = await mountGraph(xml, { animateCourse: true });
        (wrapper.vm as any).graph.finishEntrance();
        await wrapper.get('canvas').trigger('mousemove', { clientX: 127, clientY: 130 });
        expect(wrapper.emitted('award-viewed')).toEqual([['a1']]);
        expect(wrapper.find('.course-finale').exists()).toBe(false);
        wrapper.unmount();
    });

    it('acknowledges the award without a burst when reduced motion is requested', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        const xml = refreshedAchievementGraphXml.replace('state="earned"', 'state="earned" pendingAwardId="a1"');
        const wrapper = await mountGraph(xml, { animateCourse: true });
        expect((wrapper.vm as any).graph.entrance).toBeUndefined();
        await wrapper.get('canvas').trigger('mousemove', { clientX: 127, clientY: 130 });
        const node = (wrapper.vm as any).graph.getNode('earned-node');
        expect(node._celebrating).toBe(false);
        expect(node._awardBurst).toBeUndefined();
        expect(wrapper.emitted('award-viewed')).toEqual([['a1']]);
        expect(wrapper.find('.course-finale').exists()).toBe(false);
        wrapper.unmount();
    });

    it('sends a pulse after the burst, opens the lock and updates a stationary tooltip', async () => {
        mockIcons();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const xml = achievementGraphXml.replace('state="earned"', 'state="earned" pendingAwardId="a1"')
            .replace('label="Экзамен"', 'label="Экзамен" icon="test-perfect"')
            .replace('state="locked"', 'state="available"');
        const wrapper = await mountGraph(xml);
        const graph = (wrapper.vm as any).graph;
        const target = graph.getNode('locked-node');
        const canvas = wrapper.get('canvas');
        const hover = (clientX: number) => canvas.trigger('mousemove', { clientX, clientY: 130 });
        const calls = getLatestCanvasContext().calls;
        const frame = (time: number) => {
            calls.length = 0;
            clock.mockReturnValue(time);
            runAnimationFrames();
        };

        expect(target._achievementState).toBe('available');
        await hover(272);
        expect(wrapper.get('[role="tooltip"] strong').text()).toBe('Экзамен');
        expect(wrapper.get('[role="tooltip"] span').text()).toBe('Заблокировано');
        await hover(127);
        frame(1700);
        const iconDrawn = () => calls.some(c => c.name === 'stroke' && c.args[0] instanceof Path2D);
        expect(iconDrawn()).toBe(true);
        expect(calls).toContainEqual({ name: 'strokeRect', args: [-12, 2, 24, 16] });
        expect(target._unlock.travel).toBe(0);
        expect(calls.some(c => c.name === 'fillText' && c.args[0] === 'Экзамен')).toBe(false);
        await hover(272);
        frame(2100);
        expect(target._unlock.travel).toBeGreaterThan(0);
        expect(target._unlock.opening).toBe(0);
        expect(calls).toContainEqual({ name: 'set:strokeStyle', args: ['#fffde7'] });
        frame(2600);
        expect(target._unlock.opening).toBeGreaterThan(0);
        expect(calls.some(c => c.name === 'rotate' && Number(c.args[0]) < 0)).toBe(true);
        frame(3100);
        await nextTick();
        expect(target._unlock).toBeUndefined();
        expect(target._color).toBe('#ffd54f');
        expect(iconDrawn()).toBe(true);
        expect(calls).not.toContainEqual({ name: 'strokeRect', args: [-12, 2, 24, 16] });
        expect(wrapper.get('[role="tooltip"] span').text()).toBe('Достижение доступно для получения');
        await hover(127);
        expect(target._unlock).toBeUndefined();
        expect(wrapper.emitted('award-viewed')).toEqual([['a1']]);
        await wrapper.setProps({ xmlData: xml + '\n' });
        expect((wrapper.vm as any).graph.getNode('locked-node')._unlock).toBeUndefined();
        wrapper.unmount();
    });

    it('only stages newly available branches and skips already accessible or still locked targets', async () => {
        const xml = achievementGraphXml.replace('state="earned"', 'state="earned" pendingAwardId="a1"')
            .replace('</graph>', `
                <node id="old" type="circle"><geometry x="80" y="80" radius="10"/><status state="earned"/></node>
                ${['first', 'second', 'shared'].map(id => `
                    <node id="${id}" type="circle"><geometry x="180" y="80" radius="10"/><status state="available"/></node>
                    <edge id="to-${id}" type="line" source="earned-node" target="${id}">
                        <status state="available"/><geometry startX="104" startY="80" endX="170" endY="80"/>
                    </edge>`).join('')}
                <edge id="old-path" type="line" source="old" target="shared">
                    <status state="available"/><geometry startX="90" startY="80" endX="170" endY="80"/>
                </edge>
            </graph>`);
        const wrapper = await mountGraph(xml);
        const graph = (wrapper.vm as any).graph;
        expect(graph.getNode('shared')._unlock).toBeUndefined();
        expect(graph.getNode('locked-node')._unlock).toBeUndefined();
        const source = graph.getNode('earned-node');
        const canvas = wrapper.get('canvas');
        await canvas.trigger('mousemove', { clientX: source._x * graph.viewportScale + graph._offsetX + 16,
            clientY: source._y * graph.viewportScale + graph._offsetY });
        for (const id of ['first', 'second']) expect(graph.getNode(id)._unlock.edge._id).toBe('to-' + id);
        expect(graph.getNode('locked-node')._label_info.icon).toBe('lock');
        wrapper.unmount();
    });

    it('keeps new awards animated until each one is hovered and ignores stale refreshes', async () => {
        let id = 0;
        const xml = refreshedAchievementGraphXml.replace(/<status state="earned" \/>/g,
            () => `<status state="earned" pendingAwardId="award-${++id}" />`);
        const wrapper = await mountGraph(xml);
        const vm = wrapper.vm as any;
        const canvas = wrapper.get('canvas');
        const active = () => vm.getNodes().map((node: any) => node._celebrating);
        expect(active()).toEqual([true, true]);
        await canvas.trigger('mousemove', { clientX: 10, clientY: 10 });
        expect(wrapper.emitted('award-viewed')).toBeUndefined();
        await canvas.trigger('mousemove', { clientX: 127, clientY: 130 });
        await canvas.trigger('mousemove', { clientX: 128, clientY: 130 });
        expect(active()).toEqual([false, true]);
        expect(wrapper.get('[role="tooltip"]').text()).toContain('Достижение получено');
        expect(wrapper.emitted('award-viewed')).toEqual([['award-1']]);
        await wrapper.setProps({ xmlData: xml + '\n' });
        expect(active()).toEqual([false, true]);
        await canvas.trigger('mousemove', { clientX: 272, clientY: 130 });
        expect(active()).toEqual([false, false]);
        expect(wrapper.emitted('award-viewed')).toEqual([['award-1'], ['award-2']]);
        await wrapper.setProps({ xmlData: xml.replace('award-1', 'reissued') });
        expect(active()).toEqual([true, false]);
        wrapper.unmount();
    });

    it('keeps the focus at depth zero, hides nodes and edges, and stops on unmount', async () => {
        const xml = '<graph dialect="steps">' +
            '<node id="a" type="step"><geometry x="80" y="80" radius="24"/><status flag="new"/></node>' +
            '<node id="b" type="step" flag="available"><geometry x="180" y="80" radius="24"/></node>' +
            '<node id="c" type="step" status="achieved"><geometry x="280" y="80" radius="24"/></node>' +
            '<node id="d" type="step" status="hidden"><geometry x="380" y="80" radius="24"/></node>' +
            '<edge id="ab" type="line" from="a" to="b"><geometry/></edge>' +
            '<edge id="bc" type="line" sourceId="b" targetId="c"><geometry/></edge>' +
            '<edge id="cd" type="line" source="c" target="d"><geometry/></edge></graph>';
        const dialectData = '<dialect name="steps"><allowedNode type="step" baseType="circle">' +
            '<neighborhoodRule triggerState="new" displayMode="focus-second-hop" focusAnimation="pulse" ' +
            'neighborColor="green" secondHopColor="blue"/></allowedNode><allowedEdge type="line"/></dialect>';
        const wrapper = await mountGraph(xml, { dialectData });
        const vm = wrapper.vm as any;
        const graph = vm.graph;
        expect(graph.getNeighborhoodEffect(graph.getNode('a'))).toMatchObject({ depth: 0, animation: 'pulse' });
        expect(graph.getNeighborhoodEffect(graph.getNode('b'))).toMatchObject({ depth: 1, color: 'green' });
        expect(graph.getNeighborhoodEffect(graph.getNode('c'))).toMatchObject({ depth: 2, color: 'blue' });
        expect(graph.isItemHidden(graph.getEdge('cd'))).toBe(true);
        expect(vm.getObjectAt(380 + graph._offsetX, 80 + graph._offsetY)).toBeNull();
        expect(vm.checkReachability('a').reachableIds).toEqual(['a', 'b', 'c']);
        wrapper.unmount();
        const count = getLatestCanvasContext().calls.length;
        runAnimationFrames();
        expect(getLatestCanvasContext().calls).toHaveLength(count);
    });

    it('renders the modes in the page toolbar and removes them on unmount', async () => {
        const toolbar = document.createElement('div');
        toolbar.id = 'external-controls';
        document.body.append(toolbar);
        const wrapper = await mountGraph(achievementGraphXml, {
            showAnalysisControls: true, enableNeighbors: false, controlsTarget: '#external-controls'
        });
        expect(wrapper.find('.graph-tools').exists()).toBe(false);
        const buttons = toolbar.querySelectorAll('button');
        expect(Array.from(buttons, b => b.textContent)).toEqual(['Общий вид', 'Достижимость']);
        buttons[1].click();
        await nextTick();
        expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
        expect(toolbar.querySelector('.graph-hint')).not.toBeNull();
        wrapper.unmount();
        expect(toolbar.querySelector('.graph-tools')).toBeNull();
        toolbar.remove();
    });

    it('clears the active neighborhood and prevents reactivation when disabled', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { showAnalysisControls: true });
        const vm = wrapper.vm as any;
        vm.setAnalysisMode('neighbors');
        await wrapper.get('canvas').trigger('click', { clientX: 127, clientY: 130 });
        const target = vm.graph.getNode('locked-node');
        expect(vm.graph.getNeighborhoodEffect(target)?.depth).toBe(1);

        await wrapper.setProps({ enableNeighbors: false });
        vm.setAnalysisMode('neighbors');
        await nextTick();
        expect(wrapper.get('[aria-pressed="true"]').text()).toBe('Общий вид');
        expect(vm.graph.getNeighborhoodEffect(target)).toBeUndefined();
        wrapper.unmount();
    });

    it('switches analysis modes without replacing server colors or lock icons', async () => {
        const wrapper = await mountGraph(achievementGraphXml, { showAnalysisControls: true });
        const vm = wrapper.vm as any;
        const controls = wrapper.findAll('.graph-modes button');
        const canvas = wrapper.find('canvas');
        const click = { clientX: 127, clientY: 130 };
        const target = vm.graph.getNode('locked-node');
        await controls[1].trigger('click');
        await canvas.trigger('click', click);
        runAnimationFrames();
        expect(vm.graph.getNeighborhoodEffect(target)?.depth).toBe(1);
        expect(target._color).toBe('#cfd8dc');
        expect(target._label_info.icon).toBe('lock');
        await controls[2].trigger('click');
        await canvas.trigger('click', click);
        expect(vm.graph.getReachabilityEffect(target)?.animation).toBe('pulse');
        await controls[0].trigger('click');
        expect(vm.graph.getRenderEffect(target)).toBeUndefined();
        await canvas.trigger('contextmenu', { clientX: 5, clientY: 5 });
        expect(wrapper.find('.graph-context-menu').exists()).toBe(false);
        wrapper.unmount();
    });

    it.each(['Соседи', 'Достижимость'])('moves and toggles the focus in %s without leaving the mode', async (mode) => {
        const wrapper = await mountGraph(achievementGraphXml, { showAnalysisControls: true });
        const graph = (wrapper.vm as any).graph;
        const button = wrapper.findAll('.graph-modes button').find(item => item.text() === mode)!;
        const canvas = wrapper.get('canvas');
        const first = { clientX: 127, clientY: 130 };
        const second = { clientX: 272, clientY: 130 };
        await button.trigger('click');
        const initialHint = wrapper.get('.graph-hint').text();

        await canvas.trigger('click', first);
        expect(graph.getRenderEffect(graph.getNode('earned-node')).color).toBe('#8055cc');
        await canvas.trigger('click', second);
        expect(graph.getRenderEffect(graph.getNode('locked-node')).color).toBe('#8055cc');
        await canvas.trigger('click', second);

        expect(graph.getRenderEffect(graph.getNode('earned-node'))).toBeUndefined();
        expect(graph.getRenderEffect(graph.getNode('locked-node'))).toBeUndefined();
        expect(button.attributes('aria-pressed')).toBe('true');
        expect(wrapper.get('.graph-hint').text()).toBe(initialHint);
        await canvas.trigger('click', first);
        expect(graph.getRenderEffect(graph.getNode('earned-node'))).toBeDefined();
        await canvas.trigger('click', { clientX: 5, clientY: 5 });
        expect(graph.getRenderEffect(graph.getNode('earned-node'))).toBeUndefined();
        wrapper.unmount();
    });

    it('propagates in parallel by distance, keeping the server states and cancelling on deselect', async () => {
        mockIcons();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const wrapper = await mountGraph(wavePreview.xml);
        const vm = wrapper.vm as any;
        const graph = vm.graph;
        const effect = (id: string) => graph.getRenderEffect(graph.getNode(id));
        const start = graph.awardBurstArea(graph.getNode('start'));
        const select = () => wrapper.get('canvas').trigger('click', { clientX: start.x, clientY: start.y });
        const calls = getLatestCanvasContext().calls;
        const frame = (time: number) => {
            calls.length = 0;
            clock.mockReturnValue(time);
            runAnimationFrames();
        };
        vm.setAnalysisMode('reachable');
        await select();
        frame(180);
        expect(effect('start').color).toBe('#8055cc');
        expect(effect('first')).toEqual({ dim: true });
        expect(calls.filter(c => c.name === 'set:strokeStyle' && c.args[0] === '#00bb8c')).toHaveLength(2);
        frame(480);
        expect(effect('first').color).toBe('#239458');
        expect(effect('code').color).toBe('#239458');
        expect(effect('regular')).toEqual({ dim: true });
        frame(1100);
        expect(effect('master').color).toBe('#239458');
        expect(graph.getNode('master')._label_info).toMatchObject({ icon: 'lab-master', locked: true });
        expect(effect('end')).toEqual({ dim: true });
        await select();
        frame(1200);
        expect(effect('first')).toBeUndefined();
        expect(calls).not.toContainEqual({ name: 'set:strokeStyle', args: ['#00bb8c'] });
        await select();
        frame(3300);
        expect(effect('end')).toMatchObject({ depth: 4, animation: 'pulse' });
        expect(graph.getNode('end')._achievementState).toBe('available');
        wrapper.unmount();
    });

    it('celebrates only the completed chain once after its last pending award, alongside unlocking', async () => {
        mockIcons();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const xml = wavePreview.xml.replace(/(<node id="first"[\s\S]*?<status )/, '$1pendingAwardId="first-award" ');
        const wrapper = await mountGraph(xml);
        const graph = (wrapper.vm as any).graph;
        const hover = (id: string) => {
            const point = graph.awardBurstArea(graph.getNode(id));
            return wrapper.get('canvas').trigger('mousemove', { clientX: point.x, clientY: point.y });
        };
        const calls = getLatestCanvasContext().calls;
        const frame = (time: number) => {
            calls.length = 0;
            clock.mockReturnValue(time);
            runAnimationFrames();
            return calls.filter(c => c.name === 'set:strokeStyle' && c.args[0] === '#ffe889').length;
        };
        await hover('first');
        expect(frame(2200)).toBe(0);
        await hover('perfect');
        expect(frame(3700)).toBe(0);
        expect(frame(4200)).toBe(1);
        expect(graph.getNode('end')._unlock.travel).toBeGreaterThan(0);
        expect(frame(4500)).toBe(2);
        expect(frame(5200)).toBe(3);
        expect(calls).toContainEqual({ name: 'set:fillStyle', args: ['#ffcc35'] });
        expect(frame(6050)).toBe(0);
        expect(graph.getNode('end')._unlock).toBeUndefined();
        await hover('first');
        await hover('perfect');
        expect(frame(8200)).toBe(0);
        expect(wrapper.emitted('award-viewed')).toEqual([['first-award'], ['preview-perfect']]);
        wrapper.unmount();
    });

    it('skips both waves with reduced motion but still highlights reachable nodes', async () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        const wrapper = await mountGraph(refreshedAchievementGraphXml.replace('state="earned"', 'state="earned" pendingAwardId="a1"'));
        const vm = wrapper.vm as any;
        const canvas = wrapper.get('canvas');
        const point = { clientX: 127, clientY: 130 };
        await canvas.trigger('mousemove', point);
        await canvas.trigger('mouseleave');
        expect(wrapper.emitted('award-viewed')).toEqual([['a1']]);
        vm.setAnalysisMode('reachable');
        await canvas.trigger('click', point);
        const target = vm.graph.getRenderEffect(vm.graph.getNode('locked-node'));
        expect(target.color).toBe('#239458');
        expect(target.animation).toBeUndefined();
        runAnimationFrames();
        const calls = getLatestCanvasContext().calls;
        calls.length = 0;
        runAnimationFrames();
        expect(calls).toHaveLength(0);
        wrapper.unmount();
    });

    it('renders a static reachability color around NIR nodes without a redraw loop', async () => {
        const wrapper = await mountGraph(achievementGraphXml);
        const vm = wrapper.vm as any;
        vm.checkReachability('earned-node', true, { reachableColor: '#2255aa' });
        runAnimationFrames();
        const calls = getLatestCanvasContext().calls;
        expect(calls).toContainEqual({ name: 'set:strokeStyle', args: ['#2255aa'] });
        expect(vm.graph.getNode('earned-node')._color).toBe('#4caf50');
        const count = calls.length;
        runAnimationFrames();
        expect(calls).toHaveLength(count);
        wrapper.unmount();
    });

    it('ignores node clicks in overview while keeping tooltips and reachability in NIR', async () => {
        const wrapper = await mountGraph(achievementGraphXml, {
            showAnalysisControls: true, enableNeighbors: false, vertexClickMode: 'none'
        });
        const vm = wrapper.vm as any;
        const graph = vm.graph;
        const node = graph.getNode('earned-node');
        const font = node._label_info.font;
        const canvas = wrapper.get('canvas');
        const point = { clientX: 127, clientY: 130 };
        const clickNode = async () => {
            canvas.element.dispatchEvent(new PointerEvent('pointerdown', { ...point, button: 0, pointerId: 1 }));
            canvas.element.dispatchEvent(new PointerEvent('pointerup', { ...point, pointerId: 1 }));
            await canvas.trigger('click', point);
        };

        await canvas.trigger('mousemove', point);
        await clickNode();
        expect(wrapper.get('[role="tooltip"]').text()).toContain('Старт');
        expect(node._label_info.font).toBe(font);
        expect(graph.clicked).toBeNull();
        expect(vm.getSelectionCount()).toBe(0);

        await wrapper.findAll('.graph-modes button')[1].trigger('click');
        await clickNode();
        expect(graph.getRenderEffect(node).color).toBe('#8055cc');
        await clickNode();
        expect(graph.getRenderEffect(node)).toBeUndefined();
        expect(node._label_info.font).toBe(font);
        wrapper.unmount();
    });

    it('handles directed XML, temporary hiding, repeated clicks and editable viewport coordinates', async () => {
        const xml = '<graph><reachability from="b" display="hidden"/>' +
            '<node id="a" type="circle" label="A"><geometry x="50" y="80" radius="20"/></node>' +
            '<node id="b" type="circle" label="B"><geometry x="180" y="80" radius="20"/></node>' +
            '<edge id="ab" type="line" from="a" to="b" direction="forward"><geometry/></edge></graph>';
        const wrapper = await mountGraph(xml, { editable: true });
        const vm = wrapper.vm as any;
        const graph = vm.graph;
        expect(graph.isItemHidden(graph.getNode('a'))).toBe(true);
        expect(graph.isItemHidden(graph.getEdge('ab'))).toBe(true);
        vm.clearReachabilityEffect();
        expect(graph.isItemHidden(graph.getNode('a'))).toBe(false);
        const canvas = wrapper.find('canvas');
        const position = { clientX: 400, clientY: 300 };
        await canvas.trigger('click', position);
        expect(graph.getNode('b')._label_info.font).toContain('bold');
        await canvas.trigger('click', position);
        expect(graph.getNode('b')._label_info.font).not.toContain('bold');
        await wrapper.setProps({ vertexClickMode: 'sticky' });
        await canvas.trigger('click', position);
        await canvas.trigger('click', position);
        expect(graph.getNode('b')._label_info.font).toContain('bold');
        graph.zoomAt(400, 300, 1.5);
        await canvas.trigger('contextmenu', { clientX: 550, clientY: 300 });
        await wrapper.get('.graph-context-menu button').trigger('click');
        expect(vm.getObjectAt(550, 300)).toMatchObject({ _type: 'circle', _x: 280, _y: 80 });
        wrapper.unmount();
    });
});
