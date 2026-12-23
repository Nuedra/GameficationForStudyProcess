import { mount, flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import GraphComponent from '../src/components/GraphComponent.vue';
import { achievementGraphXml } from './fixtures/achievementGraphXml';

const xml = achievementGraphXml
    .replace('label="Старт"', 'label="Старт" icon="lab-code" rarity="rare" description="Первый шаг" condition="Уже выполнено"')
    .replace('state="earned"', 'state="earned" awardId="a1" pendingAwardId="a1"')
    .replace('label="Экзамен"', 'label="Экзамен" icon="test-good" description="Скрытый текст" rarity="epic"')
    .replace('</graph>', `
        <node id="available" type="circle" label="Практикум" condition="Сдать работу">
          <geometry x="120" y="130" radius="10"/><status state="available"/>
        </node>
        <node id="extra" type="circle" label="Лишняя вершина">
          <geometry x="400" y="400" radius="10"/><status state="locked" flag="hidden"/>
        </node></graph>`);

async function openGraph(props: Record<string, unknown> = {}) {
    const wrapper = mount(GraphComponent, { attachTo: document.body, props: {
        xmlData: xml, showViewportControls: true, showAnalysisControls: true,
        preferencesKey: 'student', cameraKey: 'student:course:2026',
        displayTarget: '#views', controlsTarget: '#tools', ...props
    } });
    await flushPromises();
    return wrapper;
}

async function press(title: string) {
    const button = Array.from(document.querySelectorAll('button'))
        .find(item => (item.getAttribute('aria-label') || item.textContent?.trim()) === title);
    expect(button, title).toBeDefined();
    button!.click();
    await flushPromises();
}

describe('Achievement views', () => {
    beforeEach(() => {
        document.body.innerHTML = '<div id="views"></div><div id="tools"></div>';
    });
    afterEach(() => {
        localStorage.clear();
        document.body.innerHTML = '';
    });

    it('uses the same visible achievements, icons and disclosure rules for both alternative views', async () => {
        const wrapper = await openGraph();
        for (const title of ['Карточки', 'Список']) {
            await press(title);
            expect(wrapper.findAll('li')).toHaveLength(3);
            if (title === 'Список') await wrapper.get('.earned .expand').trigger('click');
            expect(wrapper.get('.earned').text()).toContain('Первый шаг');
            expect(wrapper.get('.earned .graph-rarity').text()).toBe('Редкое');
            const expand = wrapper.get('.available .expand');
            await expand.trigger('click');
            expect(wrapper.get('.available .details').text()).toContain('Сдать работу');
            await expand.trigger('click');
            expect(wrapper.find('.available .details').exists()).toBe(false);
            expect(wrapper.find('.locked .expand').exists()).toBe(false);
            if (title === 'Карточки') expect(wrapper.find('.earned .expand').exists()).toBe(false);
            expect(wrapper.get('.locked').text()).toBe('ЭкзаменЗаблокировано');
            expect(wrapper.findAll('.locked .medal svg')).toHaveLength(2);
            expect(wrapper.text()).not.toContain('Уже выполнено');
            expect(document.querySelector('.zoom-controls')).toBeNull();
            expect((wrapper.vm as any).graph.suspended).toBe(true);
        }
        await press('Показать на дереве — Экзамен');
        const vm = wrapper.vm as any;
        expect(vm.getObjectAt(210, 130)?._id).toBe('locked-node');
        expect(vm.graph.suspended).toBe(false);
        expect(wrapper.emitted('award-viewed')).toBeUndefined();
        wrapper.unmount();
    });

    it('follows the app theme without resetting the camera and forwards fullscreen toggles', async () => {
        localStorage.setItem('student', JSON.stringify({ view: 'tree', dark: true }));
        const wrapper = await openGraph({ appTheme: 'light' });
        const graph = (wrapper.vm as any).graph;
        expect(graph.darkTheme).toBe(false);
        expect(document.querySelector('#views .theme-switch')).toBeNull();
        await press('Увеличить');
        const camera = graph.getCamera();
        await wrapper.setProps({ appTheme: 'dark' });
        expect(wrapper.classes()).toContain('graph-dark');
        expect(graph.darkTheme).toBe(true);
        expect(graph.getCamera()).toEqual(camera);
        await press('На весь экран');
        await press('Тёмная тема');
        expect(wrapper.emitted('toggle-theme')).toHaveLength(1);
        await wrapper.setProps({ appTheme: 'light' });
        expect(graph.darkTheme).toBe(false);
        wrapper.unmount();
    });

    it('only shows the grabbing state while the left mouse button is down', async () => {
        const wrapper = await openGraph();
        const canvas = wrapper.get('canvas');
        const pointer = async (type: string, button = 0) => {
            canvas.element.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse', pointerId: 1, button }));
            await flushPromises();
            return canvas.classes().includes('is-panning');
        };
        expect(await pointer('pointermove')).toBe(false);
        expect(await pointer('pointerdown', 2)).toBe(false);
        expect(await pointer('pointerdown')).toBe(true);
        expect(await pointer('pointerup')).toBe(false);
        expect(await pointer('pointerdown')).toBe(true);
        expect(await pointer('pointercancel')).toBe(false);
        wrapper.unmount();
    });

    it('persists standalone view and theme separately per student and prioritizes notification links', async () => {
        let wrapper = await openGraph();
        await press('Тёмная тема');
        await press('Список');
        wrapper.unmount();
        wrapper = await openGraph({ targetAwardId: 'a1' });
        expect(wrapper.get('canvas').isVisible()).toBe(true);
        expect((wrapper.vm as any).getObjectAt(210, 130)._id).toBe('earned-node');
        expect((wrapper.vm as any).graph.darkTheme).toBe(true);
        wrapper.unmount();
        wrapper = await openGraph();
        expect(wrapper.find('.list').exists()).toBe(true);
        expect(wrapper.classes()).toContain('graph-dark');
        wrapper.unmount();
        wrapper = await openGraph({ preferencesKey: 'another-student' });
        expect(wrapper.get('canvas').isVisible()).toBe(true);
        expect(wrapper.classes()).not.toContain('graph-dark');
        wrapper.unmount();
    });

    it('keeps camera through remount, switching views, refreshing and notification navigation', async () => {
        let wrapper = await openGraph();
        await press('Увеличить');
        wrapper.get('canvas').element.dispatchEvent(new WheelEvent('wheel', { deltaY: 23 }));
        const camera = (wrapper.vm as any).graph.getCamera();
        await press('Карточки');
        await press('Дерево');
        expect((wrapper.vm as any).graph.getCamera()).toEqual(camera);
        await wrapper.setProps({ xmlData: xml.replace('Старт', 'Начало') });
        expect((wrapper.vm as any).graph.getCamera()).toEqual(camera);
        wrapper.unmount();
        wrapper = await openGraph({ cameraKey: 'student:course:2025' });
        expect((wrapper.vm as any).graph.getCamera().zoom).toBe(1);
        wrapper.unmount();
        wrapper = await openGraph({ targetAwardId: 'a1' });
        expect((wrapper.vm as any).graph.getCamera()).not.toEqual(camera);
        wrapper.unmount();
        wrapper = await openGraph();
        expect((wrapper.vm as any).graph.getCamera()).toEqual(camera);
        await press('Вписать граф');
        wrapper.unmount();
        wrapper = await openGraph();
        expect((wrapper.vm as any).graph.getCamera().zoom).toBe(1);
        wrapper.unmount();
    });

    it('ignores malformed preferences and invalid camera coordinates', async () => {
        localStorage.setItem('student', '{bad');
        localStorage.setItem('student:course:2026', '{"x":null,"y":1,"zoom":12}');
        const wrapper = await openGraph();
        expect((wrapper.vm as any).graph.getCamera().zoom).toBe(1);
        expect(wrapper.get('canvas').isVisible()).toBe(true);
        wrapper.unmount();
    });
});
