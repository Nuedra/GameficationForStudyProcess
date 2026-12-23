<template>
    <main class="preview-page">
        <header class="preview-toolbar">
            <div>
                <h1>Предпросмотр графа</h1>
                <p>{{ statusText }}</p>
            </div>
            <div class="toolbar-actions">
                <select v-model="exampleIndex" aria-label="Пример графа">
                    <option v-for="(example, index) in previewExamples" :key="example.title" :value="index">
                        {{ example.title }}
                    </option>
                </select>
                <button v-if="exampleIndex === 0"
                    type="button"
                    :class="{ active: mode === 'initial' }"
                    @click="showInitial">
                    До обновления
                </button>
                <button v-if="exampleIndex === 0"
                    type="button"
                    :class="{ active: mode === 'refreshed' }"
                    @click="showRefreshed">
                    После обновления
                </button>
                <button v-if="isCoursePreview" type="button" class="active" @click="replay++">Повторить анимации</button>
                <label v-else-if="!isWavePreview">
                    <input type="checkbox" v-model="stickyLabels" />
                    Фиксировать выделение подписи
                </label>
                <button v-if="!isCoursePreview" type="button" @click="resetViewport">
                    Сбросить вид
                </button>
            </div>
        </header>

        <section class="graph-stage">
            <GraphComponent
                ref="graphComponent"
                :key="exampleIndex + '-' + replay"
                :animate-course="isCoursePreview"
                :show-analysis-controls="exampleIndex === 0 || isWavePreview"
                :enable-neighbors="!isWavePreview"
                :dialect-data="example.dialect"
                celebrate-updates
                :editable="!isWavePreview && !isCoursePreview"
                :vertex-click-mode="vertexClickMode"
                :xml-data="example.xml || graphXml"
                :width="920" />
        </section>
    </main>
</template>

<script lang="ts">
    import { defineComponent } from 'vue';
    import GraphComponent from '../components/GraphComponent.vue';
    import {
        initialPreviewGraphXml,
        refreshedPreviewGraphXml
    } from './previewGraphXml';

    import { coursePreview, iconPreview, previewExamples, wavePreview } from './previewExamples';

    type PreviewMode = 'initial' | 'refreshed';

    export default defineComponent({
        name: 'PreviewApp',

        components: {
            GraphComponent
        },

        data() {
            return {
                mode: 'initial' as PreviewMode,
                stickyLabels: false,
                replay: 0,
                previewExamples,
                exampleIndex: location.hash === '#icons' ? previewExamples.indexOf(iconPreview)
                    : location.hash === '#course' ? previewExamples.indexOf(coursePreview)
                    : location.hash === '#waves' ? previewExamples.indexOf(wavePreview) : 0,
                graphXml: initialPreviewGraphXml
            };
        },

        computed: {
            example(): (typeof previewExamples)[number] {
                return this.previewExamples[this.exampleIndex];
            },
            isCoursePreview(): boolean {
                return this.example.title === coursePreview.title;
            },
            isWavePreview(): boolean {
                return this.example.title === wavePreview.title;
            },
            vertexClickMode(): 'toggle' | 'sticky' | 'none' {
                if (this.isWavePreview || this.isCoursePreview) return 'none';
                return this.stickyLabels ? 'sticky' : 'toggle';
            },
            statusText(): string {
                if (this.example.description) return this.example.description;
                return this.mode === 'initial'
                    ? 'Старт получен, практика доступна, экзамен закрыт.'
                    : 'Практика получена, экзамен стал доступен.';
            }
        },

        methods: {
            showInitial(): void {
                this.mode = 'initial';
                this.graphXml = initialPreviewGraphXml;
            },

            showRefreshed(): void {
                this.mode = 'refreshed';
                this.graphXml = refreshedPreviewGraphXml;
            },

            resetViewport(): void {
                (this.$refs.graphComponent as any)?.resetViewport?.();
            }
        }
    });
</script>

<style>
    * {
        box-sizing: border-box;
    }

    body {
        margin: 0;
        color: #18202f;
        background: #eef2f7;
        font-family: Arial, Helvetica, sans-serif;
    }

    button, select {
        border: 1px solid #aeb8c8;
        border-radius: 6px;
        background: white;
        color: #1f2937;
        cursor: pointer;
        font: inherit;
        min-height: 38px;
        padding: 0 14px;
    }

    button:hover {
        border-color: #4f6f9f;
    }

    button.active {
        background: #1f6feb;
        border-color: #1f6feb;
        color: white;
    }

    .preview-page {
        min-height: 100vh;
        display: grid;
        grid-template-rows: auto 1fr;
    }

    .preview-toolbar {
        align-items: center;
        background: white;
        border-bottom: 1px solid #d9e0eb;
        display: flex;
        gap: 20px;
        justify-content: space-between;
        padding: 18px 24px;
    }

    .preview-toolbar h1 {
        font-size: 20px;
        line-height: 1.2;
        margin: 0;
    }

    .preview-toolbar p {
        color: #526173;
        font-size: 14px;
        line-height: 1.4;
        margin: 6px 0 0;
    }

    .toolbar-actions {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        justify-content: flex-end;
    }

    .graph-stage {
        align-items: center;
        display: grid;
        justify-items: center;
        min-width: 0;
        overflow: auto;
        padding: 24px;
    }

    .graph-stage .graph-container {
        padding: 0;
    }

    .graph-stage canvas {
        border: 1px solid #c7d1df;
        box-shadow: 0 12px 32px rgba(42, 55, 78, 0.16);
        display: block;
    }

    @media (max-width: 720px) {
        .preview-toolbar {
            align-items: flex-start;
            flex-direction: column;
            padding: 14px;
        }

        .toolbar-actions {
            justify-content: flex-start;
        }

        .graph-stage {
            justify-items: start;
            padding: 14px;
        }
    }
</style>
