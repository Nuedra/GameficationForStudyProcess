<template>
    <ul class="collection" :class="view" aria-label="Достижения курса">
        <li v-for="item in items" :key="item.id" :class="item.status">
            <div class="medal" aria-hidden="true">
                <svg v-if="item.icon" viewBox="0 0 32 32" :stroke="iconInk" stroke-width="1.8"
                     stroke-linecap="round" stroke-linejoin="round">
                    <path v-for="([fill, path], index) in item.icon.layers" :key="index" :fill="iconFills[fill]" :d="path"/>
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="#fffdf5" :stroke="iconInk" stroke-width="1.6">
                    <path d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>
                </svg>
                <svg v-if="item.status === 'locked'" class="lock" viewBox="0 0 20 20" fill="white">
                    <path d="M6.5 9V6a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="white" stroke-width="2"/>
                    <rect x="4" y="8" width="12" height="9" rx="2"/>
                </svg>
            </div>
            <strong class="name">{{ item.title }}</strong>
            <span class="state">{{ item.stateLabel }}</span>
            <small v-if="item.rarity" class="graph-rarity" :data-rarity="item.rarity">{{ rarityLabels.get(item.rarity) }}</small>
            <p v-if="view === 'cards' && item.description">{{ item.description }}</p>
            <template v-if="item.condition || (view === 'list' && item.description)">
                <button type="button" class="expand" :aria-expanded="expanded.has(item.id)" @click="toggle(item.id)">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
                    {{ view === 'cards' ? 'Как получить' : 'Подробнее' }}
                </button>
                <div v-if="expanded.has(item.id)" class="details">
                    <p v-if="view === 'list' && item.description">{{ item.description }}</p>
                    <p v-if="item.condition"><b v-if="view === 'list'">Как получить</b>{{ item.condition }}</p>
                </div>
            </template>
            <button type="button" class="locate" :aria-label="'Показать на дереве — ' + item.title"
                    title="Показать на дереве" @click="$emit('locate', item.id)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>
                    <path d="M12 1v5m0 12v5M1 12h5m12 0h5"/>
                </svg>
            </button>
        </li>
    </ul>
    <p v-if="!items.length">В этом курсе пока нет достижений.</p>
</template>

<script lang="ts">
import { computed, defineComponent, reactive, type PropType } from 'vue';
import { isNodeHiddenStatus, type Node } from './Graph';
import { getAchievementIcon, iconFills, iconInk } from './achievementIcons';

export default defineComponent({
    props: {
        nodes: { type: Array as PropType<Node[]>, required: true },
        view: { type: String, required: true },
        rarityLabels: { type: Map as PropType<Map<string, string>>, required: true }
    },
    emits: ['locate'],
    setup(props) {
        const expanded = reactive(new Set<string>());
        function toggle(id: string) {
            if (expanded.has(id)) expanded.delete(id);
            else expanded.add(id);
        }
        const items = computed(() => props.nodes
            .filter(node => node._achievementState && !isNodeHiddenStatus(node))
            .map(node => {
                const status = node._achievementState;
                const details = status === 'locked' ? undefined : node._details;
                return {
                    id: node._id, title: node._label_info?.text || 'Достижение',
                    icon: getAchievementIcon(node._label_info?.icon),
                    status, stateLabel: status === 'earned' ? 'Получено' : status === 'available' ? 'Доступно' : 'Заблокировано',
                    rarity: details?.rarity, description: details?.description,
                    condition: status === 'available' ? details?.condition : undefined
                };
            }));
        return { items, iconFills, iconInk, expanded, toggle };
    }
});
</script>

<style scoped>
.collection {
    width: 100%; margin: 0; padding: 0; list-style: none;
    color: var(--text, #213247); font-size: 14px; line-height: 1.5;
    container-type: inline-size;
}
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 275px), 1fr)); gap: 14px; }
li {
    display: grid; align-items: center; gap: 6px 12px; min-width: 0;
    background: var(--panel, #fff); border: 1px solid var(--border, #dce4ee);
    padding: 14px 16px; overflow-wrap: anywhere;
}
.cards li {
    align-content: start; border-radius: 12px; padding: 17px;
    grid-template-columns: auto 1fr auto;
    grid-template-areas: "medal name locate" "medal state state" "rarity rarity rarity";
}
.list li {
    grid-template-columns: auto minmax(0, 1fr) 8rem 9rem 6.5rem auto;
    grid-template-areas: "medal name rarity state expand locate";
}
.list li + li { border-top: 0; }
.list li:first-child { border-radius: 10px 10px 0 0; }
.list li:last-child { border-radius: 0 0 10px 10px; }
.list li:hover { background: var(--hover, #f8fafc); }
.name { grid-area: name; font-size: 15px; line-height: 1.3; }
.cards .name { font-size: 16px; }
.medal {
    grid-area: medal; width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center;
    background: var(--status); position: relative; box-shadow: inset 0 0 0 1px #13223420;
}
.cards .medal { width: 52px; height: 52px; }
.medal svg { width: 75%; }
.medal .lock { position: absolute; width: 42%; bottom: -1px; right: -2px; background: #394b60; border: 1px solid white; border-radius: 50%; }
.earned { --status: #4caf50; }
.available { --status: #ffd54f; }
.locked { --status: #cfd8dc; }
.state { grid-area: state; display: flex; gap: 6px; align-items: center; font-size: 13px; color: var(--muted, #526173); }
.state::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--status); }
.graph-rarity { grid-area: rarity; justify-self: start; }
.cards .graph-rarity { margin-top: 7px; }
p { color: var(--muted, #526173); margin: 5px 0 0; }
.cards li > p, .cards .expand, .cards .details { grid-column: 1 / -1; }
.list .expand { grid-area: expand; }
.list .details { grid-column: 2 / -2; }
.expand {
    display: flex; align-items: center; gap: 4px; justify-self: start;
    color: var(--accent, #0956aa); cursor: pointer; font-weight: 500;
    border: 0; background: transparent; padding: 3px 0;
}
.expand svg { width: 14px; height: 14px; }
.expand[aria-expanded="true"] svg { transform: rotate(90deg); }
.details b { display: block; }
.locate {
    grid-area: locate; color: var(--muted, #526173); background: transparent;
    border: 0; padding: 6px; border-radius: 6px; align-self: center;
}
.locate:hover { background: var(--active, #e1edff); color: var(--accent, #0956aa); }
.locate svg { width: 19px; height: 19px; display: block; }
@container (max-width: 750px) {
    .list li {
        grid-template-columns: auto 1fr auto;
        grid-template-areas: "medal name locate" "medal state locate" ". rarity ." ". expand expand";
        padding: 12px; gap: 4px 10px;
    }
    .list .details { grid-column: 1 / -1; }
}
</style>
