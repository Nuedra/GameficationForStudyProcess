<template>
    <div class="display-controls">
        <div class="view-switch" role="group" aria-label="Вид достижений">
            <button v-for="item in views" :key="item.id" type="button" :aria-pressed="view === item.id"
                    @click="$emit('select', item.id)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="item.path"/></svg>
                {{ item.title }}
            </button>
        </div>
        <button v-if="showTheme" class="theme-switch" type="button" :aria-pressed="dark" aria-label="Тёмная тема"
                :title="dark ? 'Включить светлую тему' : 'Включить тёмную тему'" @click="$emit('theme')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <template v-if="dark">
                    <circle cx="12" cy="12" r="4"/>
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>
                </template>
                <path v-else d="M21 13A9 9 0 1 1 11 3a7.5 7.5 0 0 0 10 10Z"/>
            </svg>
        </button>
    </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
    props: { view: String, dark: Boolean, showTheme: Boolean },
    emits: ['select', 'theme'],
    setup: () => ({
        views: [
            { id: 'tree', title: 'Дерево', path: 'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4M6 16v-4h12v4' },
            { id: 'cards', title: 'Карточки', path: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z' },
            { id: 'list', title: 'Список', path: 'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11' }
        ]
    })
});
</script>

<style scoped>
.display-controls, .view-switch, button { display: flex; align-items: center; }
.display-controls { gap: 8px; flex-wrap: wrap; }
.view-switch, .theme-switch {
    background: var(--panel, white);
    border: 1px solid var(--border, #c8d1df);
    border-radius: 7px;
}
.view-switch { padding: 2px; gap: 2px; }
.view-switch button { background: transparent; border: 0; border-radius: 5px; padding: 5px 10px; }
button { color: var(--text, #32425a); gap: 6px; font-size: 14px; line-height: 20px; cursor: pointer; }
.theme-switch { width: 36px; height: 36px; justify-content: center; }
button:hover { background: var(--hover, #eff4fc); }
button[aria-pressed="true"]:not(.theme-switch) { background: var(--active, #e1edff); color: var(--accent, #0951a8); }
svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; }
@media (max-width: 620px) {
    .view-switch button { padding: 5px 7px; }
    .view-switch svg { display: none; }
}
</style>
