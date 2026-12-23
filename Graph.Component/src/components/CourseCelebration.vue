<template>
    <div class="course-finale" role="status" :style="{ '--delay': delay + 'ms' }"
         @animationend.self="$emit('finished')">
        <i v-for="(piece, i) in confetti" :key="i" :style="piece" aria-hidden="true"></i>
        <div class="prize">
            <svg viewBox="0 0 56 56" aria-hidden="true">
                <path d="M15 13H5q0 17 16 17m20-17h10q0 17-16 17M28 34v9m-8 2h16"
                      fill="none" stroke="#ffbf3e" stroke-width="4" stroke-linecap="round"/>
                <path fill="#ffe490" d="M13 7h30q0 29-15 29T13 7M16 46h24v4H16z"/>
                <path fill="#ffc244" d="M28 7h15q0 29-15 29z"/>
                <path fill="#99510a" d="m28 11 2.5 5.3 5.8.8-4.2 4.1 1 5.8-5.1-2.7-5.1 2.7 1-5.8-4.2-4.1 5.8-.8z"/>
            </svg>
            <div><strong>Все достижения получены!</strong><span>Собрано 100% наград курса</span></div>
        </div>
    </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

export default defineComponent({
    props: { delay: { type: Number, required: true } },
    emits: ['finished'],
    setup() {
        const colors = ['#ffc13b', '#fc8265', '#55c9ff', '#a883fd', '#39cf98'];
        const confetti = Array.from({ length: 60 }, (_, i) => ({
            backgroundColor: colors[i % colors.length],
            left: i % 2 ? '100%' : '0',
            '--travel': (i % 2 ? -1 : 1) * (12 + Math.random() * 69) + '%',
            '--peak': 4 + Math.random() * 40 + '%',
            '--spin': (i % 2 ? -1 : 1) * (360 + Math.random() * 720) + 'deg',
            '--wait': Math.round(Math.random() * 370) + 'ms'
        }));
        return { confetti };
    }
});
</script>

<style scoped>
.course-finale {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 11;
    animation: finale 3.4s var(--delay) both;
}
.prize {
    position: absolute;
    top: 9%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 12px;
    width: max-content;
    max-width: 94%;
    box-sizing: border-box;
    padding: 14px 22px 14px 16px;
    color: #fff;
    background: linear-gradient(110deg, #30294b, #131d37 75%);
    border: 1px solid #ffc657;
    border-radius: 18px;
    box-shadow: 0 8px 26px #14204638, 0 0 28px #ffc65752;
    animation: arrive 0.6s var(--delay) both;
}
.prize svg { width: 48px; flex: none; }
.prize strong { font: 700 17px/1.3 system-ui, sans-serif; }
.prize span { display: block; margin-top: 3px; color: #ffda7f; font: 500 14px/1.4 system-ui, sans-serif; }
.course-finale i {
    position: absolute;
    top: 76%;
    width: 7px;
    height: 13px;
    border-radius: 2px;
    animation: throw 2.3s linear calc(var(--delay) + var(--wait)) both;
}
@keyframes throw {
    0% { top: 76%; margin-left: 0; transform: rotate(0); animation-timing-function: ease-out; }
    38% { top: var(--peak); animation-timing-function: ease-in; }
    100% { top: 106%; margin-left: var(--travel); transform: rotate(var(--spin)); }
}
@keyframes arrive {
    0% { transform: translate(-50%, -15px) scale(0.82); }
    65% { transform: translate(-50%, 2px) scale(1.04); }
    100% { transform: translateX(-50%); }
}
@keyframes finale {
    0%, 100% { opacity: 0; }
    8%, 83% { opacity: 1; }
}
</style>
