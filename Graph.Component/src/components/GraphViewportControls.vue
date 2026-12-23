<template>
    <div class="viewport-controls" role="group" aria-label="Масштаб и размер графа">
        <div v-if="showZoom" class="zoom-controls">
            <button type="button" aria-label="Уменьшить" title="Уменьшить (−)"
                    :disabled="scale <= minScale" @click="$emit('zoom', 0.8)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
            </button>
            <span class="scale" aria-label="Масштаб">{{ Math.round(scale * 100) }}%</span>
            <button type="button" aria-label="Увеличить" title="Увеличить (+)"
                    :disabled="scale >= maxScale" @click="$emit('zoom', 1.25)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>
            </button>
        </div>
        <button v-if="showZoom" type="button" aria-label="Вписать граф" title="Вписать граф (0)" @click="$emit('fit')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4"/>
                <rect x="7" y="8" width="10" height="8" rx="1"/>
            </svg>
        </button>
        <button type="button" :aria-label="fullscreenLabel" :title="fullscreenLabel" @click="$emit('fullscreen')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path v-if="fullscreen" d="M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6"/>
                <path v-else d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>
            </svg>
        </button>
    </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
    props: {
        scale: { type: Number, required: true },
        minScale: { type: Number, required: true },
        maxScale: { type: Number, required: true },
        showZoom: { type: Boolean, default: true },
        fullscreen: Boolean
    },
    emits: ['zoom', 'fit', 'fullscreen'],
    computed: {
        fullscreenLabel(): string {
            return this.fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран';
        }
    }
});
</script>

<style scoped>
.viewport-controls, .zoom-controls {
    display: flex;
    align-items: center;
}
.viewport-controls {
    gap: 6px;
    margin-left: auto;
}
.zoom-controls, button {
    border: 1px solid var(--border, #c8d1df);
    background: var(--panel, white);
    border-radius: 5px;
    color: var(--text, #32425a);
}
button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 33px;
    cursor: pointer;
    padding: 0;
}
.zoom-controls button {
    border: none;
    height: 31px;
}
.scale {
    min-width: 48px;
    text-align: center;
    font: 14px/1.5 Arial, sans-serif;
    font-variant-numeric: tabular-nums;
}
button:enabled:hover {
    color: var(--accent, #094fae);
    background: var(--active, #e7f1ff);
}
button:disabled {
    opacity: 0.4;
    cursor: default;
}
svg {
    width: 18px;
    height: 18px;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
    fill: none;
}
</style>
