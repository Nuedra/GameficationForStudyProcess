<template>
    <div class="graph-container" :class="{ 'graph-fullscreen': fullscreen, 'graph-dark': dark }"
         @click="hideContextMenu" @keydown.esc="!fullscreen && clearFocus()">
        <Teleport v-if="displayTarget" :to="displayTarget" :disabled="fullscreen">
            <AchievementDisplayControls :view="view" :dark="dark" :show-theme="!appTheme || fullscreen" :class="{ 'graph-dark': dark }"
                @select="selectView" @theme="toggleTheme"/>
        </Teleport>
        <Teleport v-if="showAnalysisControls || showViewportControls" :to="controlsTarget || 'body'"
                  :disabled="!controlsTarget || fullscreen">
            <div class="graph-tools" :class="{ 'graph-dark': dark }" @keydown="onViewportKey" @keydown.esc.stop="!fullscreen && clearFocus()" @click="hideContextMenu">
                <template v-if="showAnalysisControls && view === 'tree'">
                    <div class="graph-modes" role="group" aria-label="Режим просмотра графа">
                        <button v-for="mode in modes" :key="mode.id" type="button"
                                :aria-pressed="analysisMode === mode.id"
                                @click="setAnalysisMode(mode.id)">{{ mode.label }}</button>
                    </div>
                    <div v-if="analysisMode === 'normal' && focusId" class="graph-modes">
                        <button type="button" @click="clearFocus()">Показать всё дерево</button>
                    </div>
                    <span v-if="analysisMode !== 'normal'" class="graph-hint" aria-live="polite">
                        {{ analysisHint }}
                    </span>
                </template>
                <GraphViewportControls v-if="showViewportControls && graph"
                    :scale="viewportScale" :min-scale="graph.minScale" :max-scale="graph.maxScale"
                    :fullscreen="fullscreen" :show-zoom="view === 'tree'" @zoom="zoomFromCenter" @fit="fitGraphToCanvas" @fullscreen="toggleFullscreen"/>
            </div>
        </Teleport>
        <div v-if="view !== 'tree' && graph" class="collection-viewport">
            <AchievementCollection :key="view" :nodes="graph._nodes" :view="view" :rarity-labels="rarityLabels"
                                   @locate="locateAchievement"/>
        </div>
        <div v-show="view === 'tree'" ref="surface" class="tree-viewport" :class="{ 'graph-surface': showViewportControls }"
             :style="showViewportControls && !fullscreen ? { aspectRatio: (width || xmlCanvasWidth) + ' / ' + (height || xmlCanvasHeight) } : undefined">
            <canvas class="graph" ref="graphCanvas" tabindex="0"
                    aria-label="Граф достижений. Колесо прокручивает граф, левая кнопка мыши перемещает его. Плюс и минус меняют масштаб, ноль вписывает граф."
                    :class="{ 'is-panning': panPointer !== null }"
                    @keydown="onViewportKey" @wheel="scrollGraph"
                    @pointerdown="startPan" @pointermove="movePan"
                    @pointerup="endPan" @pointercancel="endPan" @lostpointercapture="endPan"></canvas>
            <CourseCelebration v-if="courseComplete" :delay="awardDuration" @finished="courseComplete = false"/>
        </div>
        <div v-if="tooltip" ref="tooltipRef" class="graph-tooltip" role="tooltip">
            <div v-if="tooltip.title || tooltip.rarity" class="graph-tooltip-heading">
                <strong v-if="tooltip.title">{{ tooltip.title }}</strong>
                <small v-if="tooltip.rarity && rarityLabels.has(tooltip.rarity)"
                       class="graph-rarity" :data-rarity="tooltip.rarity">{{ rarityLabels.get(tooltip.rarity) }}</small>
            </div>
            <span :class="tooltip.status">{{ tooltip.message }}</span>
            <div v-if="tooltip.description" class="graph-description">{{ tooltip.description }}</div>
            <div v-if="tooltip.status === 'available' && tooltip.condition" class="graph-condition">
                <strong>Как получить</strong>
                {{ tooltip.condition }}
            </div>
        </div>
        <div v-if="contextMenu.visible"
             class="graph-context-menu"
             :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
             @click.stop
             @contextmenu.prevent>
            <button type="button" @click="createCircleFromContextMenu">Добавить круг</button>
        </div>
    </div>
</template>

<script lang="ts">
    import { defineComponent, markRaw, ref, PropType } from 'vue';
    import * as Graph from './Graph';
    import { getAchievementIcon } from './achievementIcons';
    import { canvasViewport, sizeCanvas } from './canvasViewport';
    import { AwardBurst, type EffectCenter } from './GraphEffects';
    import GraphViewportControls from './GraphViewportControls.vue';
    import CourseCelebration from './CourseCelebration.vue';
    import AchievementCollection from './AchievementCollection.vue';
    import AchievementDisplayControls from './AchievementDisplayControls.vue';
    import { displayPreferences, readPreference, storePreference, type AchievementView } from './graphPreferences';
    import * as Dialect from './Dialect';
    import { parseNeighborhoodDialect, type NeighborhoodDialectConfig } from './DialectNeighborhood';
    import { NeighborhoodAutomaton } from './NeighborhoodAutomaton';
    import { ReachabilityAnalyzer, type ReachabilityOptions } from './ReachabilityAnalyzer';

    const modes = [
        { id: 'normal', label: 'Общий вид' },
        { id: 'neighbors', label: 'Соседи' },
        { id: 'reachable', label: 'Достижимость' }
    ] as const;
    interface GraphTooltip {
        burstArea?: EffectCenter;
        message: string;
        status?: string;
        title?: string;
        rarity?: string;
        description?: string;
        condition?: string;
    }

    type AnalysisMode = typeof modes[number]['id'];
    type VertexClickMode = 'sticky' | 'toggle' | 'none';

    export default defineComponent({
        name: 'GraphComponent',
        components: { CourseCelebration, GraphViewportControls, AchievementCollection, AchievementDisplayControls },
        emits: ['award-viewed', 'toggle-theme'],

        props: {
            filePath: String as PropType<string | undefined>,
            xmlData: String as PropType<string | undefined>,
            dialectData: String as PropType<string | undefined>,
            vertexClickMode: {
                type: String as PropType<VertexClickMode>,
                default: 'toggle',
                validator: (value: string) => ['sticky', 'toggle', 'none'].includes(value)
            },
            showAnalysisControls: Boolean,
            showViewportControls: Boolean,
            enableNeighbors: { type: Boolean, default: true },
            controlsTarget: String,
            displayTarget: String,
            appTheme: String as PropType<'dark' | 'light'>,
            preferencesKey: String,
            cameraKey: String,
            editable: Boolean,
            celebrateUpdates: Boolean,
            animateCourse: Boolean,
            targetAwardId: String,
            width: {
                type: Number,
                default: undefined
            },
            height: {
                type: Number,
                default: undefined
            }
        },

        setup() {
            return {
                graphCanvas: ref<HTMLCanvasElement | null>(null),
                surface: ref<HTMLDivElement | null>(null),
                tooltipRef: ref<HTMLDivElement | null>(null),
                rarityLabels: new Map([
                    ['common', 'Обычное'],
                    ['rare', 'Редкое'],
                    ['epic', 'Эпическое'],
                    ['legendary', 'Легендарное']
                ])
            };
        },

        data() {
            return {
                ...displayPreferences(this.displayTarget ? this.preferencesKey : undefined, this.targetAwardId, this.appTheme),
                cameraTimer: null as number | null,
                graph: null as any,
                fullscreen: false,
                entranceChecked: false,
                courseComplete: false,
                awardDuration: AwardBurst.duration,
                viewportScale: 1,
                resizeObserver: null as ResizeObserver | null,
                densityQuery: null as MediaQueryList | null,
                dialect: null as Dialect.Dialect | null,
                neighborhoodDialect: null as NeighborhoodDialectConfig | null,
                analysisMode: 'normal' as AnalysisMode,
                focusId: '',
                tooltip: null as GraphTooltip | null,
                viewedAwards: new Set<string>(),
                reachabilityOptions: null as ReachabilityOptions | null,
                contextMenu: { visible: false, x: 0, y: 0, graphX: 0, graphY: 0 },
                didPan: false,
                xmlCanvasWidth: 800,  // Размер из XML
                xmlCanvasHeight: 600,  // Размер из XML
                containerRef: null as HTMLElement | null,
                panPointer: null as number | null,
                lastPanX: 0,
                lastPanY: 0,
                listenersAttached: false,
                enhancedListenersAttached: false
            };
        },

        computed: {
            modes(): ReadonlyArray<typeof modes[number]> {
                return this.enableNeighbors ? modes : modes.filter(mode => mode.id !== 'neighbors');
            },
            analysisHint(): string {
                if (!this.focusId) return 'Выберите достижение на графе';
                if (this.analysisMode === 'neighbors') {
                    return 'Зелёный контур — один шаг, голубой — два шага';
                }
                return 'Подсвечены достижения, до которых ведут стрелки';
            }
        },

        mounted() {
            this.containerRef = this.$el as HTMLElement;
            this.watchPixelDensity();
            if (this.cameraKey) window.addEventListener('pagehide', this.flushCamera);
            if (this.dialectData) this.setDialect(this.dialectData);
            this.prepareEmptyCanvas();
            if (this.xmlData) this.loadGraphFromXml(this.xmlData);
            if (this.showViewportControls && this.surface) {
                if (typeof ResizeObserver !== 'undefined') {
                    this.resizeObserver = markRaw(new ResizeObserver(() => this.handleCanvasSizeChange()));
                    this.resizeObserver.observe(this.surface);
                }
                document.addEventListener('fullscreenchange', this.onFullscreenChange);
                document.addEventListener('keydown', this.onFullscreenKey, true);
            }
        },

        beforeUnmount() {
            this.flushCamera();
            window.removeEventListener('pagehide', this.flushCamera);
            this.resizeObserver?.disconnect();
            this.densityQuery?.removeEventListener?.('change', this.onPixelDensityChange);
            document.removeEventListener('fullscreenchange', this.onFullscreenChange);
            document.removeEventListener('keydown', this.onFullscreenKey, true);
            this.graph?.dispose();
        },

        methods: {
            revealFirstTree(): void {
                if (!this.animateCourse || this.entranceChecked || this.view !== 'tree' || !this.graph?._nodes.length) return;
                this.entranceChecked = true;
                if (this.targetAwardId || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
                if (this.cameraKey) {
                    const key = this.cameraKey + ':intro';
                    try {
                        if (sessionStorage.getItem(key)) return;
                        sessionStorage.setItem(key, '1');
                    } catch {
                        // При запрете хранилища показываем один раз за время жизни компонента.
                    }
                }
                this.graph.revealTree();
            },

            selectView(view: AchievementView): void {
                if (this.view === view) return;
                this.endPan();
                this.tooltip = null;
                this.hideContextMenu();
                this.view = view;
                storePreference(this.preferencesKey, this.appTheme ? { view } : { view, dark: this.dark });
                if (!this.graph) return;
                this.graph.hovered = null;
                this.graph.suspended = view !== 'tree';
                this.courseComplete = false;
                this.graph.finishEntrance();
                if (view === 'tree') this.$nextTick(() => {
                    this.handleCanvasSizeChange();
                    this.revealFirstTree();
                    this.graph?.requestRedraw();
                });
            },

            async locateAchievement(id: string): Promise<void> {
                this.entranceChecked = true;
                this.selectView('tree');
                await this.$nextTick();
                const node = this.graph?.getNode(id);
                if (!node) return;
                this.flushCamera();
                this.analysisMode = 'normal';
                this.graph.clicked = null;
                this.focusId = id;
                this.refreshEffects();
                this.graph.finishEntrance();
                this.graph.centerOnNode(node);
                this.viewportScale = this.graph.viewportScale;
                this.graphCanvas?.focus({ preventScroll: true });
                if (!this.fullscreen) this.graphCanvas?.scrollIntoView?.({ block: 'center' });
            },

            toggleTheme(): void {
                if (this.appTheme) {
                    this.$emit('toggle-theme');
                    return;
                }
                this.dark = !this.dark;
                const { view } = displayPreferences(this.preferencesKey);
                storePreference(this.preferencesKey, { view, dark: this.dark });
            },

            scheduleCameraSave(): void {
                if (!this.cameraKey) return;
                if (this.cameraTimer !== null) window.clearTimeout(this.cameraTimer);
                this.cameraTimer = window.setTimeout(this.flushCamera, 150);
            },

            flushCamera(): void {
                if (this.cameraTimer === null) return;
                window.clearTimeout(this.cameraTimer);
                this.cameraTimer = null;
                storePreference(this.cameraKey, this.graph?.getCamera());
            },

            // ==================== PUBLIC ====================

            async loadGraphFromXml(xmlData: string): Promise<void> {
                try {
                    if (!this.graphCanvas) await this.$nextTick();
                    await this.initializeGraphFromXml(xmlData);
                } catch (error: unknown) {
                    console.error('Ошибка загрузки графа:', error);
                    throw error;
                }
            },

            setDialect(dialectData: string): void {
                const dialect = Dialect.Dialect.fromXML(dialectData);
                const config = parseNeighborhoodDialect(dialectData);
                for (const warning of config.warnings) console.warn(warning);
                this.dialect = markRaw(dialect);
                this.neighborhoodDialect = markRaw(config);
                this.refreshEffects();
            },

            setAnalysisMode(mode: AnalysisMode): void {
                if (mode === 'neighbors' && !this.enableNeighbors) return;
                this.graph?.finishEntrance();
                if (this.graph) this.graph.clicked = null;
                this.clearFocus(mode);
            },

            clearFocus(mode?: AnalysisMode): void {
                if (this.analysisMode === 'normal' && this.focusId) this.fitGraphToCanvas();
                if (mode) this.analysisMode = mode;
                this.hideContextMenu();
                this.focusId = '';
                this.refreshEffects();
            },

            refreshEffects(): void {
                if (!this.graph) return;
                const focus = this.graph.getNode(this.focusId);
                if (!focus) this.focusId = '';
                this.refreshNeighborhoodEffects();
                if (focus && this.analysisMode === 'reachable') {
                    const animate = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                    this.applyReachability({
                        fromNodeIds: [focus._id], respectDirection: true,
                        startColor: '#8055cc', reachableColor: '#239458',
                        reachableAnimation: animate ? 'pulse' : undefined
                    }, animate);
                } else if (this.reachabilityOptions) {
                    this.applyReachability(this.reachabilityOptions);
                } else {
                    this.graph.clearReachabilityEffects();
                }
                this.graph.requestRedraw();
            },

            refreshNeighborhoodEffects(): void {
                if (!this.graph) return;
                const automaton = new NeighborhoodAutomaton(this.graph);
                const focus = this.graph.getNode(this.focusId);
                const effects = focus && this.analysisMode === 'neighbors'
                    ? automaton.highlight(focus)
                    : automaton.compute(this.neighborhoodDialect);
                if (focus?._pendingAwardId && this.analysisMode === 'normal') {
                    effects.set(focus._id, { color: '#155bc4', depth: 0 });
                }
                this.graph.setNeighborhoodEffects(effects);
            },

            clearNeighborhoodEffects(): void {
                this.graph?.clearNeighborhoodEffects();
            },

            checkReachability(
                fromNodeIds: string[] | string,
                respectDirection = true,
                visualOptions: Omit<ReachabilityOptions, 'fromNodeIds' | 'respectDirection'> = {}
            ): { reachableIds: string[]; unreachableIds: string[] } {
                const ids = Array.isArray(fromNodeIds) ? fromNodeIds : fromNodeIds.split(',');
                this.reachabilityOptions = {
                    ...visualOptions,
                    fromNodeIds: ids.map(id => id.trim()).filter(Boolean),
                    respectDirection
                };
                return this.applyReachability(this.reachabilityOptions);
            },

            applyReachability(options: ReachabilityOptions, wave = false): { reachableIds: string[]; unreachableIds: string[] } {
                if (!this.graph) return { reachableIds: [], unreachableIds: [] };
                const analyzer = new ReachabilityAnalyzer(this.graph);
                const result = analyzer.compute(options, this.neighborhoodDialect);
                this.graph.setReachabilityEffects(result.effects, wave);
                return { reachableIds: result.reachableIds, unreachableIds: result.unreachableIds };
            },

            clearReachabilityEffect(): void {
                this.reachabilityOptions = null;
                this.graph?.clearReachabilityEffects();
            },

            applyReachabilityFromXml(xmlDoc: Document): void {
                const reachability = xmlDoc.getElementsByTagName("reachability")[0];

                if (!reachability) {
                    this.clearReachabilityEffect();
                    return;
                }

                const from = reachability.getAttribute("from")
                    || reachability.getAttribute("fromNodeIds")
                    || reachability.getAttribute("start")
                    || "";
                const respectDirection = reachability.getAttribute("respectDirection") !== "false";
                const display = reachability.getAttribute("display") || reachability.getAttribute("unreachableDisplay");
                const defaultDisplay = display === "red-gray" || display === "redgray"
                    ? "red-gray"
                    : display === "hidden" || display === "hide"
                        ? "hidden"
                        : "gray";

                this.checkReachability(from, respectDirection, {
                    reachableColor: reachability.getAttribute("reachableColor") || undefined,
                    startColor: reachability.getAttribute("startColor") || undefined,
                    reachableAnimation: reachability.getAttribute("reachableAnimation") || undefined,
                    defaultDisplay,
                    defaultColor: reachability.getAttribute("unreachableColor") || undefined
                });
            },

            getNodes(): Graph.DataShapes[] {
                return this.graph ? this.graph._nodes : [];
            },

            getEdges(): Graph.DataShapes[] {
                return this.graph ? this.graph._edges : [];
            },

            getObjectAt(x: number, y: number): Graph.DataShapes | null {
                if (!this.graph) return null;
                const point = this.graph.screenToGraph(x, y);
                return this.graph.getItemAt(point.x, point.y);
            },

            addNode(nodeData: any): void {
                if (!this.graph) return;
                const node = this.createNodeFromData(nodeData);
                if (!node) return;
                Graph.configureNodeStatus(node, nodeData.status, nodeData.animation, nodeData.reaction);
                node._dialectType = nodeData.dialectType || nodeData.type;
                this.graph.addNode(node);
                this.refreshEffects();
            },

            createCircleAt(x: number, y: number): void {
                this.addNode({
                    id: `circle_${Date.now()}`,
                    type: 'circle',
                    x,
                    y,
                    radius: 30,
                    color: '#4f8cff',
                    label_info: {
                        text: 'Круг',
                        color: 'black',
                        font: '16px Arial',
                        padding: 10
                    },
                    rotation: 0,
                    isEdgeDash: false
                });
            },

            createCircleFromContextMenu(): void {
                const { graphX, graphY } = this.contextMenu;
                this.createCircleAt(graphX, graphY);
                this.hideContextMenu();
            },

            hideContextMenu(): void {
                this.contextMenu.visible = false;
            },

            updateClickedLabelState(item: Graph.Node): void {
                const label = item._label_info;
                if (!label?.text || label.icon) return;
                const font = label.font || '16px Arial';
                if (/\bbold\b/i.test(font)) {
                    if (this.vertexClickMode === 'sticky') return;
                    label.font = font.replace(/\bbold\b\s*/ig, '').trim();
                } else {
                    label.font = 'bold ' + font;
                }
                item._label = new Graph.Label(label);
                this.graph.requestRedraw();
            },

            addEdge(edgeData: any): void {
                if (!this.graph) return;
                const source = this.graph.getNode(edgeData.sourceNodeId || edgeData.source || edgeData.sourceId || edgeData.from);
                const target = this.graph.getNode(edgeData.targetNodeId || edgeData.target || edgeData.targetId || edgeData.to);
                this.graph.addEdge(new Graph.Line(edgeData, edgeData.endArrow, edgeData.startArrow, target, source));
                this.refreshEffects();
            },

            deleteNode(nodeId: string): boolean {
                if (!this.graph?.removeNode(nodeId)) return false;
                this.refreshEffects();
                return true;
            },

            deleteEdge(edgeId: string): boolean {
                if (!this.graph?.removeEdge(edgeId)) return false;
                this.refreshEffects();
                return true;
            },

            clearGraph(): void {
                this.resetInteractiveState();
                this.reachabilityOptions = null;
                this.graph?.clear();
            },

            resetViewport(): void {
                this.graph?.resetViewport();
                this.viewportScale = 1;
            },

            fitGraphToCanvas(): void {
                const canvas = this.graphCanvas;
                if (!canvas || !this.graph) return;

                this.tooltip = null;
                this.graph.finishEntrance();
                this.graph.fitViewportToNodes();
                this.viewportScale = this.graph.viewportScale;
                this.scheduleCameraSave();
            },

            zoomFromCenter(factor: number): void {
                const canvas = this.graphCanvas;
                if (!canvas) return;
                const { width, height } = canvasViewport(canvas);
                this.zoomAt(width / 2, height / 2, factor);
            },

            zoomAt(x: number, y: number, factor: number): void {
                if (!this.graph) return;
                this.tooltip = null;
                this.graph.hovered = null;
                this.graph.finishEntrance();
                this.graph.zoomAt(x, y, factor);
                this.viewportScale = this.graph.viewportScale;
                this.scheduleCameraSave();
            },

            onViewportKey(event: KeyboardEvent): void {
                if (!this.graph || this.view !== 'tree' || event.altKey || event.isComposing || event.defaultPrevented) return;
                const key = event.key;
                if (!['+', '=', '-', '0'].includes(key)) return;
                event.preventDefault();
                if (key === '0') this.fitGraphToCanvas();
                else this.zoomFromCenter(key === '-' ? 0.8 : 1.25);
            },

            panGraph(dx: number, dy: number): boolean {
                this.tooltip = null;
                this.hideContextMenu();
                this.graph.hovered = null;
                this.graph.finishEntrance();
                const moved = this.graph.panBy(dx, dy);
                if (moved) this.scheduleCameraSave();
                return moved;
            },

            scrollGraph(event: WheelEvent): void {
                if (!this.graph || !event.deltaY) return;
                const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvasViewport(this.graphCanvas!).height
                    : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
                const moved = this.panGraph(0, -event.deltaY * unit);
                if (moved || this.fullscreen) event.preventDefault();
            },

            startPan(event: PointerEvent): void {
                if (!this.graph || event.button !== 0 || this.panPointer !== null || event.pointerType === 'touch') return;
                this.didPan = false;
                this.panPointer = event.pointerId;
                this.lastPanX = event.clientX;
                this.lastPanY = event.clientY;
                this.graphCanvas?.setPointerCapture?.(event.pointerId);
            },

            movePan(event: PointerEvent): void {
                if (this.panPointer !== event.pointerId) return;
                const dx = event.clientX - this.lastPanX;
                const dy = event.clientY - this.lastPanY;
                if (!this.didPan && Math.hypot(dx, dy) < 4) return;
                this.didPan = true;
                this.panGraph(dx, dy);
                this.lastPanX = event.clientX;
                this.lastPanY = event.clientY;
            },

            endPan(event?: PointerEvent): void {
                if (this.panPointer === null || (event && this.panPointer !== event.pointerId)) return;
                const pointer = this.panPointer;
                this.panPointer = null;
                if (this.graphCanvas?.hasPointerCapture?.(pointer)) this.graphCanvas.releasePointerCapture(pointer);
            },

            async toggleFullscreen(): Promise<void> {
                const container = this.containerRef;
                if (!container) return;
                this.tooltip = null;
                if (this.fullscreen) {
                    if (document.fullscreenElement === container) {
                        await document.exitFullscreen().catch(() => this.onFullscreenChange());
                    } else {
                        this.fullscreen = false;
                    }
                    return;
                }
                if (container.requestFullscreen && document.fullscreenEnabled !== false) {
                    try {
                        await container.requestFullscreen();
                        return;
                    } catch {
                        // Встроенные браузеры могут запрещать системный полный экран.
                    }
                }
                this.fullscreen = true;
            },

            onFullscreenChange(): void {
                this.fullscreen = document.fullscreenElement === this.containerRef;
                this.tooltip = null;
            },

            onFullscreenKey(event: KeyboardEvent): void {
                if (event.key !== 'Escape' || !this.fullscreen) return;
                event.stopPropagation();
                void this.toggleFullscreen();
            },

            getGraphData(): { nodes: any[]; edges: any[] } {
                const nodes = this.getNodes().map(node => this.nodeToData(node));
                const edges = this.getEdges().map(edge => this.edgeToData(edge as Graph.Line));

                return { nodes, edges };
            },

            exportToXml(): string {
                const data = this.getGraphData();
                return `<!-- Экспортированный граф -->
                        <graph>
                        <!-- ${data.nodes.length} вершин, ${data.edges.length} рёбер -->
                        <canvas width="800" height="600"/>
                        ${data.nodes.map(node => this.nodeToXml(node)).join('\n  ')}
                        ${data.edges.map(edge => this.edgeToXml(edge)).join('\n  ')}
                        </graph>`;
            },

            async updateGraphDataXML(newXmlData: string): Promise<void> {
                if (!this.graphCanvas) await this.$nextTick();
                await this.initializeGraphFromXml(newXmlData, true);
            },

            watchPixelDensity(): void {
                // При переносе окна между мониторами размер самого контейнера может не измениться.
                const query = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`);
                this.densityQuery = query ? markRaw(query) : null;
                query?.addEventListener?.('change', this.onPixelDensityChange, { once: true });
            },

            onPixelDensityChange(): void {
                this.watchPixelDensity();
                this.handleCanvasSizeChange();
            },

            // Обработчик изменения размеров
            handleCanvasSizeChange(): void {
                const canvas = this.graphCanvas;
                if (!canvas || !this.graph || this.view !== 'tree') return;

                const { width, height } = canvasViewport(canvas);
                const newWidth = this.getCurrentCanvasWidth();
                const newHeight = this.getCurrentCanvasHeight();
                if (!sizeCanvas(canvas, newWidth, newHeight)) return;
                if (width === newWidth && height === newHeight) {
                    this.graph.requestRedraw();
                    return;
                }

                this.tooltip = null;
                if (this.showViewportControls) {
                    this.graph.resizeViewport(width, height);
                    this.viewportScale = this.graph.viewportScale;
                } else {
                    this.fitGraphToCanvas();
                }
            },

            // Вспомогательный метод для определения текущих размеров
            getCurrentCanvasWidth(): number {
                if (this.showViewportControls && this.surface?.clientWidth) return this.surface.clientWidth;
                if (this.width !== undefined) {
                    return this.width;
                }
                return this.xmlCanvasWidth || 800;
            },

            getCurrentCanvasHeight(): number {
                if (this.showViewportControls && this.surface?.clientHeight) return this.surface.clientHeight;
                if (this.height !== undefined) {
                    return this.height;
                }
                return this.xmlCanvasHeight || 600;
            },

            getSelection(): Graph.DataShapes[] {
                return this.graph ? this.graph.getSelection() : [];
            },

            select(item: Graph.DataShapes): void {
                if (this.graph && this.graph.canSelect(item)) {
                    this.graph.select(item);
                }
            },

            deselect(item: Graph.DataShapes): void {
                if (this.graph) {
                    this.graph.deselect(item);
                }
            },

            canSelect(item: Graph.DataShapes): boolean {
                return this.graph ? this.graph.canSelect(item) : false;
            },

            emphasize(item: Graph.DataShapes): void {
                if (this.graph) {
                    this.graph.emphasize(item);
                }
            },

            deEmphasize(item: Graph.DataShapes): void {
                if (this.graph) {
                    this.graph.deEmphasize(item);
                }
            },

            getAvailableEvents(item: Graph.DataShapes): string[] {
                return this.graph ? this.graph.getAvailableEvents(item) : [];
            },

            getAttachedEvents(): any[] {
                return this.graph ? this.graph.getAttachedEvents() : [];
            },

            setStyle(item: Graph.DataShapes, eventType: string, styleInfo: any): void {
                if (this.graph) {
                    this.graph.setStyle(item, eventType, styleInfo);
                }
            },

            attachEvent(item: Graph.DataShapes, eventInfo: any): void {
                if (this.graph) {
                    this.graph.attachEvent(item, eventInfo);
                }
            },

            clearSelection(): void {
                if (this.graph) {
                    this.graph.clearSelection();
                }
            },

            clearEmphasis(): void {
                if (this.graph) {
                    this.graph.clearEmphasis();
                }
            },

            // Расширенные методы выбора
            selectWithMode(item: Graph.DataShapes, mode: 'toggle' | 'add' | 'replace' = 'toggle'): boolean {
                return this.graph?.select(item, mode) || false;
            },

            deselectWithCheck(item: Graph.DataShapes): boolean {
                return this.graph?.deselect(item) || false;
            },

            getSelectedByType(type: string): Graph.DataShapes[] {
                return this.graph?.getSelectedByType(type) || [];
            },

            getSelectionCount(type?: string): number {
                return this.graph?.getSelectionCount(type) || 0;
            },

            setSelectionConstraint(constraint: any): void {
                this.graph?.setSelectionConstraint(constraint);
            },

            getSelectionConstraint(type: string): any {
                return this.graph?.getSelectionConstraint(type);
            },

            selectMultiple(items: Graph.DataShapes[], clearExisting: boolean = true): number {
                return this.graph?.selectMultiple(items, clearExisting) || 0;
            },

            clearSelectionByType(type?: string): void {
                this.graph?.clearSelectionByType(type);
            },

            // Обработка кликов с учетом системы ограничений
            setupEnhancedClickHandlers(): void {
                const canvas = this.graphCanvas;
                if (!canvas || !this.graph) return;
                if (this.enhancedListenersAttached) return;
                this.enhancedListenersAttached = true;

                canvas.addEventListener("click", (event) => {
                    const rect = canvas.getBoundingClientRect();
                    const mouseX = event.clientX - rect.left;
                    const mouseY = event.clientY - rect.top;

                    if (this.didPan) {
                        this.didPan = false;
                        return;
                    }
                    const clickedItem = this.getObjectAt(mouseX, mouseY);
                    if (this.analysisMode !== 'normal') {
                        const clickedId = clickedItem instanceof Graph.Node ? clickedItem._id : '';
                        this.focusId = clickedId === this.focusId ? '' : clickedId;
                        this.refreshEffects();
                        return;
                    }
                    const ignoreNode = clickedItem instanceof Graph.Node && this.vertexClickMode === 'none';
                    this.graph.clicked = ignoreNode ? null : clickedItem;
                    this.graph.requestRedraw();
                    if (clickedItem instanceof Graph.Node) {
                        if (this.vertexClickMode === 'none') return;
                        this.updateClickedLabelState(clickedItem);
                    }
                    if (clickedItem) {
                        // Передаем событие в граф для обработки с учетом модификаторов
                        this.graph.handleClick(clickedItem, event);
                    } else {
                        // Клик мимо объектов - снимаем выделение
                        if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
                            this.graph.clearSelectionByType();
                        }
                    }
                });

                // Контекстное меню для снятия выделения
                canvas.addEventListener("contextmenu", (event) => {
                    const rect = canvas.getBoundingClientRect();
                    const mouseX = event.clientX - rect.left;
                    const mouseY = event.clientY - rect.top;

                    const clickedItem = this.getObjectAt(mouseX, mouseY);
                    this.hideContextMenu();
                    if (!clickedItem && this.editable) {
                        event.preventDefault();
                        const container = this.containerRef!.getBoundingClientRect();
                        const point = this.graph.screenToGraph(mouseX, mouseY);
                        this.contextMenu = {
                            visible: true,
                            x: event.clientX - container.left,
                            y: event.clientY - container.top,
                            graphX: point.x,
                            graphY: point.y
                        };
                    } else if (clickedItem) {
                        event.preventDefault();

                        const constraint = this.graph.getSelectionConstraint(clickedItem._type);
                        if (constraint?.deselectMode === 'context_menu') {
                            this.graph.deselect(clickedItem);
                        }
                    }
                });
            },

            // Пример использования: настройка ограничений
            setupSelectionConstraints(): void {
                // Только 1 квадрат может быть выбран
                this.setSelectionConstraint({
                    type: 'rectangle',
                    maxSelection: 1,
                    selectionMode: 'single',
                    allowDeselect: true,
                    deselectMode: 'click'
                });

                // До 5 кругов
                this.setSelectionConstraint({
                    type: 'circle',
                    maxSelection: 5,
                    selectionMode: 'multiple',
                    allowDeselect: true,
                    deselectMode: 'ctrl+click'
                });

                // Треугольники нельзя снимать выделение
                this.setSelectionConstraint({
                    type: 'triangle',
                    maxSelection: 3,
                    selectionMode: 'multiple',
                    allowDeselect: false,
                    deselectMode: 'context_menu' // Но можно через контекстное меню
                });

                // Глобальные ограничения
                this.graph.selectionManager.updateConfig({
                    globalMaxSelection: 15,
                    allowMixedSelection: true,
                    autoDeselect: true
                });
            },

            // ==================== PRIVATE ====================

            async initializeGraphFromXml(xmlData: string, reuseGraph = false): Promise<void> {
                const canvas = this.graphCanvas;
                if (!canvas) throw new Error('Canvas не найден');

                const ctx = canvas.getContext("2d");
                if (!ctx) throw new Error('Не удалось получить 2D контекст');

                const xmlDoc = this.parseXML(xmlData);
                if (xmlDoc.documentElement.tagName !== 'graph' || xmlDoc.querySelector('parsererror')) {
                    throw new Error('Ожидается XML с корневым элементом graph');
                }
                this.flushCamera();
                this.resetInteractiveState();
                const size = xmlDoc.getElementsByTagName('canvas')[0];
                this.xmlCanvasWidth = this.readIntegerAttribute(size, ['width'], 800);
                this.xmlCanvasHeight = this.readIntegerAttribute(size, ['height'], 600);
                this.prepareEmptyCanvas();
                canvas.style.backgroundColor = this.getGraphBackgroundColor(xmlDoc) || '#f5f5f5';

                // Standalone XML can describe status changes without server award IDs.
                const celebrateOnEarn = new Set<string>();
                const alreadyVisible = new Set<string>();
                for (const node of this.graph?._nodes || []) {
                    if (node._achievementState === 'available' && !node._unlock) alreadyVisible.add(node._id);
                    if (this.celebrateUpdates && node._achievementState && (node._achievementState !== 'earned' ||
                        (node._celebrating && !node._pendingAwardId))) {
                        celebrateOnEarn.add(node._id);
                    }
                }
                if (reuseGraph && this.graph) {
                    this.graph.clear();
                } else {
                    this.graph?.dispose();
                    this.graph = markRaw(new Graph.Graph());
                    this.graph.bindCanvas(canvas, ctx);
                    this.setupSelectionConstraints();
                }

                this.graph.darkTheme = this.dark;
                this.graph.suspended = this.view !== 'tree';
                this.initializeDialect(xmlDoc);

                const customDescriptions = this.loadCustomDescriptions(xmlDoc);

                this.createNodesFromXml(xmlDoc, customDescriptions);
                this.createEdgesFromXml(xmlDoc);
                if (celebrateOnEarn.size) {
                    for (const node of this.graph._nodes) {
                        if (node._achievementState === 'earned' && celebrateOnEarn.has(node._id)) {
                            node._celebrating = true;
                        }
                    }
                }
                this.refreshNeighborhoodEffects();
                this.applyReachabilityFromXml(xmlDoc);
                if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                    this.graph.prepareUnlocks(alreadyVisible);
                }
                this.graph.onUnlocked = (node: Graph.Node) => {
                    if (this.graph.hovered !== node) return;
                    this.tooltip = this.getTooltip(node);
                    const center = this.graph.awardBurstArea(node);
                    const rect = canvas.getBoundingClientRect();
                    if (center) this.$nextTick(() => this.positionTooltip(rect.left + center.x, rect.top + center.y));
                };
                this.graph.fitViewportToNodes();
                const target = this.graph.getNode(this.focusId);
                if (target && this.analysisMode === 'normal') {
                    this.graph.centerOnNode(target);
                } else {
                    this.graph.restoreCamera(readPreference<Graph.GraphCamera>(this.cameraKey));
                }
                this.viewportScale = this.graph.viewportScale;
                this.revealFirstTree();
                this.setupEnhancedClickHandlers();
                this.setupEventListeners();
            },

            prepareEmptyCanvas(): void {
                const canvas = this.graphCanvas;
                if (!canvas) return;

                sizeCanvas(canvas, this.getCurrentCanvasWidth(), this.getCurrentCanvasHeight());
            },

            resetInteractiveState(): void {
                this.courseComplete = false;
                this.focusId = '';
                this.endPan();
                this.didPan = false;
                this.hideContextMenu();
                this.tooltip = null;
                if (this.graph) {
                    this.graph.hovered = null;
                    this.graph.clicked = null;
                }
            },

            initializeDialect(xmlDoc: Document): void {
                const name = xmlDoc.documentElement.getAttribute('dialect');
                if (!name || name === 'base' || this.dialect?.name === name) return;
                if (this.dialectData && this.parseXML(this.dialectData).documentElement.getAttribute('name') === name) {
                    this.setDialect(this.dialectData);
                    return;
                }
                this.dialect = null;
                this.neighborhoodDialect = null;
                console.warn('Диалект графа не задан:', name);
            },

            validateNodeType(type: string, dialectName: string | null): string {
                const definition = this.neighborhoodDialect?.vertexTypes.get(type);
                const mapped = this.dialect?.nodeTypes.get(type) || definition?.baseType;
                if (dialectName && this.dialect && dialectName !== 'base' && !mapped && !definition) {
                    throw new Error('В диалекте не разрешён тип узла ' + type);
                }
                return this.normalizeNodeRenderType(mapped || type);
            },

            normalizeNodeRenderType(type: string): string {
                const normalized = (type || '').trim().toLowerCase();

                if (normalized === 'rhombus') return 'rhomb';
                if (normalized === 'regularpolygon') return 'regular polygon';
                if (normalized === 'star') return 'star';

                return type;
            },

            validateEdgeType(type: string, dialectName: string | null): string {
                if (dialectName && this.dialect && dialectName !== "base") {
                    if (this.dialect.validateEdgeType(type)) {
                        const validatedType = this.dialect.edgeTypes.get(type) || type;
                        return validatedType;
                    } else {
                        throw new Error(`Тип ребра "${type}" не разрешен в диалекте "${dialectName}"`);
                    }
                }
                return type;
            },

            validateArrowType(arrowType: string, dialectName: string | null): string {
                if (arrowType !== "none" && dialectName && this.dialect && dialectName !== "base") {
                    if (this.dialect.validateArrowheadType(arrowType)) {
                        const validatedType = this.dialect.arrowheadTypes.get(arrowType) || "none";
                        return validatedType;
                    } else {
                        throw new Error(`Тип стрелки "${arrowType}" не разрешен в диалекте "${dialectName}"`);
                    }
                }
                return arrowType;
            },

            getStatusState(element: Element): string | undefined {
                const statusElement = element.getElementsByTagName("status")[0];
                const state = statusElement?.getAttribute("state") || undefined;

                return state && ["earned", "available", "locked"].includes(state)
                    ? state
                    : undefined;
            },

            getNodeColor(status: string | undefined, fallback: string): string {
                switch (status) {
                    case "earned":
                        return "#4caf50";
                    case "available":
                        return "#ffd54f";
                    case "locked":
                        return "#cfd8dc";
                    default:
                        return fallback;
                }
            },

            getEdgeColor(status: string | undefined, fallback: string): string {
                switch (status) {
                    case "earned":
                        return "#2e7d32";
                    case "available":
                        return "#f9a825";
                    case "locked":
                        return "#90a4ae";
                    default:
                        return fallback;
                }
            },

            getStatusTooltip(status: string | undefined): string {
                switch (status) {
                    case "earned":
                        return "Достижение получено";
                    case "available":
                        return "Достижение доступно для получения";
                    case "locked":
                        return "Заблокировано";
                    default:
                        return "";
                }
            },

            getGraphBackgroundColor(xmlDoc: Document): string | undefined {
                const graphElement = xmlDoc.getElementsByTagName("graph")[0];
                if (!graphElement) return undefined;

                const backgroundElement = Array
                    .from(graphElement.children)
                    .find(child => child.tagName === "background");
                const fillElement = backgroundElement?.getElementsByTagName("fill")[0];

                return fillElement?.getAttribute("color") || undefined;
            },

            parseXML(xml_text: string): Document {
                const parser = new DOMParser();
                return parser.parseFromString(xml_text, "application/xml");
            },

            readNumberAttribute(
                element: Element | undefined,
                names: string[],
                defaultValue: number
            ): number {
                if (!element) return defaultValue;

                for (const name of names) {
                    const value = element.getAttribute(name);
                    if (value === null || value === "") continue;

                    const parsedValue = parseFloat(value);
                    if (Number.isFinite(parsedValue)) {
                        return parsedValue;
                    }
                }

                return defaultValue;
            },

            readIntegerAttribute(
                element: Element | undefined,
                names: string[],
                defaultValue: number
            ): number {
                const value = this.readNumberAttribute(element, names, defaultValue);
                return Number.isFinite(value) ? Math.trunc(value) : defaultValue;
            },

            readNodeStatus(node: Element): { status?: string; animation?: string; reaction?: string } {
                const statusElement = node.getElementsByTagName("status")[0];
                const animationElement = node.getElementsByTagName("animation")[0];
                const reactionElement = node.getElementsByTagName("reaction")[0];

                return {
                    status: statusElement?.getAttribute("flag")
                        || statusElement?.getAttribute("state")
                        || node.getAttribute("status")
                        || node.getAttribute("flag")
                        || undefined,
                    animation: animationElement?.getAttribute("type")
                        || node.getAttribute("animation")
                        || undefined,
                    reaction: reactionElement?.getAttribute("type")
                        || node.getAttribute("reaction")
                        || undefined
                };
            },

            loadCustomDescriptions(xmlDoc: Document): Map<string, any> {
                const customDescriptions = new Map<string, any>();
                const descriptions = xmlDoc.getElementsByTagName("customDescription");

                for (const description of Array.from(descriptions)) {
                    const descType = description.getAttribute("type") || "";
                    const points: Array<{ x: number; y: number }> = [];
                    const curve: Array<{ isCurved: boolean; cp1x: number; cp1y: number; cp2x: number; cp2y: number; }> = [];

                    const pointNodes = description.getElementsByTagName("point");
                    for (const pointNode of Array.from(pointNodes)) {
                        const x = parseFloat(pointNode.getAttribute("x") || "0");
                        const y = parseFloat(pointNode.getAttribute("y") || "0");
                        points.push({ x, y });
                    }

                    const curveNodes = description.getElementsByTagName("curvePoint");
                    for (const curveNode of Array.from(curveNodes)) {
                        const cp1x = parseFloat(curveNode.getAttribute("cp1x") || "0");
                        const cp1y = parseFloat(curveNode.getAttribute("cp1y") || "0");
                        const cp2x = parseFloat(curveNode.getAttribute("cp2x") || "0");
                        const cp2y = parseFloat(curveNode.getAttribute("cp2y") || "0");
                        const isCurved = curveNode.getAttribute("isCurved") === "true";
                        curve.push({ isCurved, cp1x, cp1y, cp2x, cp2y });
                    }

                    const customDescription = {
                        typeName: descType,
                        points,
                        curve
                    };

                    customDescriptions.set(descType, customDescription);
                }

                return customDescriptions;
            },

            createNodesFromXml(xmlDoc: Document, customDescriptions: Map<string, any>): void {
                const nodes = xmlDoc.getElementsByTagName("node");
                const dialectName = xmlDoc.getElementsByTagName("graph")[0].getAttribute("dialect");

                for (const node of Array.from(nodes)) {
                    const id = node.getAttribute("id") || "";
                    let type = node.getAttribute("type") || "";
                    const label = node.getAttribute("label") || "";
                    const info = node.getAttribute("info") || "";
                    const rotation = parseInt(node.getAttribute("rotation") || "0", 10);
                    const geometry = node.getElementsByTagName("geometry")[0];
                    const background = node.getElementsByTagName("background")[0];
                    const edgeStyle = node.getElementsByTagName("edgeStyle")[0];
                    const labelSettings = node.getElementsByTagName("labelSettings")[0];
                    const flags = this.readNodeStatus(node);
                    const defaultFlag = this.neighborhoodDialect?.vertexTypes.get(type)?.defaultState;
                    const status = this.getStatusState(node)
                        ?? ((flags.status ?? defaultFlag)?.trim().toLowerCase() === 'locked' ? 'locked' : undefined);
                    const isLocked = status === "locked";
                    const dialectType = type;
                    const flag = flags.status === 'hidden' || (status === 'earned' && flags.status === 'new')
                        ? flags.status : status || flags.status || defaultFlag;

                    const connectors = this.loadConnectorsForNode(xmlDoc, id);

                    const labelInfo = {
                        text: label,
                        icon: getAchievementIcon(node.getAttribute('icon'))?.id ?? (isLocked ? 'lock' as const : undefined),
                        locked: isLocked,
                        color: labelSettings?.getAttribute("color") || 'black',
                        font: labelSettings?.getAttribute("font") || '16px Arial',
                        padding: 10,
                    };

                    let isEdgeDash = false;
                    if (edgeStyle) {
                        isEdgeDash = edgeStyle.getAttribute("isEdgeDash") === 'true';
                    }

                    const image_src = node.getAttribute("image_src") || undefined;
                    const image_scale = node.getAttribute("image_scale") ?
                        parseFloat(node.getAttribute("image_scale")!) : undefined;
                    const image_rotation = node.getAttribute("image_rotation") ?
                        parseFloat(node.getAttribute("image_rotation")!) : undefined;

                    type = this.validateNodeType(type, dialectName);

                    if (geometry) {
                        const baseParams = {
                            id, type, labelInfo, rotation, isEdgeDash, connectors,
                            info: status ? this.getStatusTooltip(status) : info,
                            status,
                            image_src, image_scale, image_rotation
                        };

                        const nodeObj = this.createNodeObject(type, geometry, background, baseParams, customDescriptions);

                        if (nodeObj && this.graph) {
                            nodeObj._dialectType = dialectType;
                            nodeObj._achievementState = status;
                            if (status === 'earned') {
                                const statusElement = node.querySelector('status');
                                if (this.targetAwardId && statusElement?.getAttribute('awardId') === this.targetAwardId) {
                                    this.focusId = id;
                                }
                                const awardId = statusElement?.getAttribute('pendingAwardId');
                                if (awardId && !this.viewedAwards.has(awardId)) {
                                    nodeObj._pendingAwardId = awardId;
                                    nodeObj._celebrating = true;
                                }
                            }
                            if (status && !isLocked) {
                                nodeObj._details = {
                                    rarity: node.getAttribute('rarity')?.trim().toLowerCase(),
                                    description: node.querySelector('description')?.textContent?.trim()
                                        || node.getAttribute('description')?.trim() || info.trim(),
                                    condition: node.querySelector('condition')?.textContent?.trim()
                                        || node.getAttribute('condition')?.trim()
                                };
                            }
                            Graph.configureNodeStatus(nodeObj, flag, flags.animation, flags.reaction);
                            this.graph.addNode(nodeObj);
                        }
                    }
                }
            },

            loadConnectorsForNode(xmlDoc: Document, nodeId: string): any[] {
                const connectors = [];
                const seen = new Set<string>();
                for (const element of Array.from(xmlDoc.getElementsByTagName('connector'))) {
                    const parent = element.getAttribute('parent_id') || element.closest('node')?.getAttribute('id');
                    const id = element.getAttribute('id') || undefined;
                    if (parent !== nodeId || (id && seen.has(id))) continue;
                    if (id) seen.add(id);
                    connectors.push({
                        id, parent_id: parent,
                        x: this.readNumberAttribute(element, ['x'], 0),
                        y: this.readNumberAttribute(element, ['y'], 0),
                        type: element.getAttribute('type') || undefined,
                        info: element.getAttribute('info') || undefined
                    });
                }
                return connectors;
            },

            inferNodeTypeFromGeometry(geometry: Element): string | null {
                if (
                    geometry.hasAttribute("x1")
                    && geometry.hasAttribute("y1")
                    && geometry.hasAttribute("x2")
                    && geometry.hasAttribute("y2")
                    && geometry.hasAttribute("x3")
                    && geometry.hasAttribute("y3")
                ) {
                    return "triangle";
                }

                if (geometry.hasAttribute("radius_x") || geometry.hasAttribute("radius_y")) {
                    return "ellipse";
                }

                if (geometry.hasAttribute("number_of_edges")) {
                    return "regular polygon";
                }

                if (geometry.hasAttribute("rad") || geometry.hasAttribute("amount_points")) {
                    return "star";
                }

                if (geometry.hasAttribute("radius")) {
                    return "circle";
                }

                if (geometry.hasAttribute("width") && geometry.hasAttribute("height")) {
                    return "rectangle";
                }

                return null;
            },

            createNodeObject(
                type: string,
                geometry: Element,
                background: Element | undefined,
                baseParams: any,
                customDescriptions: Map<string, any>): Graph.Node | null {
                const baseColor = background?.getAttribute("color") || "black";
                const color = this.getNodeColor(baseParams.status, baseColor);
                const params = {
                    ...baseParams,
                    label_info: baseParams.labelInfo,
                    color
                };

                switch (type) {
                    case 'circle': {
                        const x = parseFloat(geometry.getAttribute("x") || "0");
                        const y = parseFloat(geometry.getAttribute("y") || "0");
                        const radius = parseFloat(geometry.getAttribute("radius") || "0");

                        return new Graph.Circle({
                            ...params,
                            x, y, radius
                        });
                    }
                    case 'rectangle': {
                        const x = parseFloat(geometry.getAttribute("x") || "0");
                        const y = parseFloat(geometry.getAttribute("y") || "0");
                        const width = parseFloat(geometry.getAttribute("width") || "0");
                        const height = parseFloat(geometry.getAttribute("height") || "0");

                        return new Graph.Rectangle({
                            ...params,
                            x, y, width, height
                        });
                    }
                    case 'triangle': {
                        const x1 = parseFloat(geometry.getAttribute("x1") || "0");
                        const y1 = parseFloat(geometry.getAttribute("y1") || "0");
                        const x2 = parseFloat(geometry.getAttribute("x2") || "0");
                        const y2 = parseFloat(geometry.getAttribute("y2") || "0");
                        const x3 = parseFloat(geometry.getAttribute("x3") || "0");
                        const y3 = parseFloat(geometry.getAttribute("y3") || "0");

                        return new Graph.Triangle({
                            ...params,
                            x_1: x1, y_1: y1, x_2: x2, y_2: y2, x_3: x3, y_3: y3
                        });
                    }
                    case 'regular polygon': {
                        const x = parseFloat(geometry.getAttribute("x") || "0");
                        const y = parseFloat(geometry.getAttribute("y") || "0");
                        const radius = parseFloat(geometry.getAttribute("radius") || "0");
                        const number_of_edges = parseInt(geometry.getAttribute("number_of_edges") || "0", 10);

                        return new Graph.RegularPolygon({
                            ...params,
                            x, y, radius, number_of_edges
                        });
                    }
                    case 'ellipse': {
                        const x = parseFloat(geometry.getAttribute("x") || "0");
                        const y = parseFloat(geometry.getAttribute("y") || "0");
                        const radius_x = parseFloat(geometry.getAttribute("radius_x") || "0");
                        const radius_y = parseFloat(geometry.getAttribute("radius_y") || "0");

                        return new Graph.Ellipse({
                            ...params,
                            x, y, radius_x, radius_y
                        });
                    }
                    case 'rhomb': {
                        const x = parseFloat(geometry.getAttribute("x") || "0");
                        const y = parseFloat(geometry.getAttribute("y") || "0");
                        const width = parseFloat(geometry.getAttribute("width") || "0");
                        const height = parseFloat(geometry.getAttribute("height") || "0");

                        return new Graph.Rhombus({
                            ...params,
                            x, y, width, height
                        });
                    }
                    case 'star': {
                        const x_C = this.readNumberAttribute(geometry, ["x_C", "x", "x_center"], 0);
                        const y_C = this.readNumberAttribute(geometry, ["y_C", "y", "y_center"], 0);
                        const rad = this.readNumberAttribute(geometry, ["rad", "radius"], 30);
                        const amount_points = this.readIntegerAttribute(geometry, ["amount_points", "amountPoints", "points"], 5);
                        const m = this.readNumberAttribute(geometry, ["m", "innerRadiusRatio"], 0.5);

                        return new Graph.Star({
                            ...params,
                            x_C, y_C, rad, amount_points, m
                        });
                    }
                    case 'cloud': {
                        const x_C = this.readNumberAttribute(geometry, ["x_C", "x", "x_center"], 0);
                        const y_C = this.readNumberAttribute(geometry, ["y_C", "y", "y_center"], 0);
                        const width = this.readNumberAttribute(geometry, ["width"], 120);
                        const height = this.readNumberAttribute(geometry, ["height"], 70);

                        return new Graph.Cloud({
                            ...params,
                            x_C, y_C, width, height
                        });
                    }
                    default: {
                        const description = customDescriptions.get(type);
                        if (description) {
                            const xCenter = this.readNumberAttribute(geometry, ["x_center", "x", "x_C"], 0);
                            const yCenter = this.readNumberAttribute(geometry, ["y_center", "y", "y_C"], 0);

                            const custom_info = {
                                ...params,
                                x_center: xCenter,
                                y_center: yCenter
                            };

                            return new Graph.CustomShape(custom_info, description);
                        }

                        const fallbackType = this.inferNodeTypeFromGeometry(geometry);
                        if (fallbackType && fallbackType !== type) {
                            return this.createNodeObject(
                                fallbackType,
                                geometry,
                                background,
                                {
                                    ...baseParams,
                                    type: fallbackType,
                                    dialectType: baseParams.dialectType || type
                                },
                                customDescriptions
                            );
                        }

                        return null;
                    }
                }
            },

            createEdgesFromXml(xmlDoc: Document): void {
                const edges = xmlDoc.getElementsByTagName("edge");
                const dialectName = xmlDoc.getElementsByTagName("graph")[0].getAttribute("dialect");

                for (const edge of Array.from(edges)) {
                    const id = edge.getAttribute("id") || "";
                    let type = edge.getAttribute("type") || "";
                    const label = edge.getAttribute("label") || "";
                    const info = edge.getAttribute("info") || "";
                    const rotation = parseFloat(edge.getAttribute("rotation") || "0");
                    const geometry = edge.getElementsByTagName("geometry")[0] || edge.getElementsByTagName("lineGeometry")[0];
                    const background = edge.getElementsByTagName("background")[0];
                    const edgeStyle = edge.getElementsByTagName("edgeStyle")[0];
                    const status = this.getStatusState(edge);
                    let startArrow = edge.getAttribute("startArrow") || "none";
                    let endArrow = edge.getAttribute("endArrow") || "none";

                    let isEdgeDash = false;
                    let is_corners_rounded = false;
                    const internalPoints: Array<{ x: number; y: number }> = [];

                    const internalPointElements = edge.getElementsByTagName("internalPoint");
                    for (let i = 0; i < internalPointElements.length; i++) {
                        const x = parseFloat(internalPointElements[i].getAttribute('x') || "0");
                        const y = parseFloat(internalPointElements[i].getAttribute('y') || "0");
                        internalPoints.push({ x, y });
                    }

                    const labelSettings = edge.getElementsByTagName("labelSettings")[0];
                    const labelInfo = {
                        text: label,
                        color: (labelSettings && labelSettings.getAttribute("color")) || 'black',
                        font: (labelSettings && labelSettings.getAttribute("font")) || '12px Arial',
                        padding: 10,
                    };

                    const sourceNodeId = edge.getAttribute("sourceNodeId")
                        || edge.getAttribute("source")
                        || edge.getAttribute("sourceId")
                        || edge.getAttribute("from");
                    const targetNodeId = edge.getAttribute("targetNodeId")
                        || edge.getAttribute("target")
                        || edge.getAttribute("targetId")
                        || edge.getAttribute("to");

                    type = this.validateEdgeType(type, dialectName);
                    startArrow = this.validateArrowType(startArrow, dialectName);
                    endArrow = this.validateArrowType(endArrow, dialectName);

                    if (geometry && type === 'line') {
                        const startX = parseFloat(geometry.getAttribute("startX") || "0");
                        const startY = parseFloat(geometry.getAttribute("startY") || "0");
                        const endX = parseFloat(geometry.getAttribute("endX") || "0");
                        const endY = parseFloat(geometry.getAttribute("endY") || "0");
                        const baseColor = background?.getAttribute('color') || edgeStyle?.getAttribute('edgeColor')
                            || edge.getAttribute('color') || 'black';
                        const color = this.getEdgeColor(status, baseColor);
                        const lineWidth = this.readNumberAttribute(edgeStyle, ["lineWidth"], 1);

                        if (edgeStyle) {
                            isEdgeDash = edgeStyle.getAttribute("isEdgeDash") === 'true';
                            is_corners_rounded = edgeStyle.getAttribute("isRounded") === 'true';
                        }
                        if (status === 'locked') isEdgeDash = true;
                        if (status === 'earned') isEdgeDash = false;

                        const max_radius_of_corners = this.readNumberAttribute(edgeStyle, ["maxRadiusOfCorners"], 7);

                        let sourceNode: Graph.Node | undefined;
                        let targetNode: Graph.Node | undefined;

                        if (sourceNodeId && this.graph) {
                            sourceNode = this.graph.getNode(sourceNodeId);
                        }
                        if (targetNodeId && this.graph) {
                            targetNode = this.graph.getNode(targetNodeId);
                        }

                        const line = new Graph.Line({
                            id, type, startX, startY, endX, endY, color, label_info: labelInfo,
                            rotation, lineWidth, isEdgeDash, points: internalPoints, status,
                            info: status === 'locked' ? this.getStatusTooltip(status) : info || this.getStatusTooltip(status),
                            is_corners_rounded, max_radius_of_corners,
                            direction: edge.getAttribute("direction") || undefined
                        }, endArrow, startArrow, targetNode, sourceNode);

                        if (this.graph) {
                            this.graph.addEdge(line);
                        }
                    }
                }
            },

            createNodeFromData(nodeData: any): Graph.Node | null {
                const baseParams = {
                    id: nodeData.id,
                    type: nodeData.type,
                    color: nodeData.color,
                    label_info: nodeData.label_info || {
                        text: '',
                        color: 'black',
                        font: '16px Arial',
                        padding: 10
                    },
                    rotation: nodeData.rotation || 0,
                    isEdgeDash: nodeData.isEdgeDash || false,
                    info: nodeData.info
                };

                switch (nodeData.type) {
                    case 'circle': {
                        const circleData = nodeData;
                        return new Graph.Circle({
                            ...baseParams,
                            x: circleData.x,
                            y: circleData.y,
                            radius: circleData.radius
                        });
                    }
                    case 'rectangle': {
                        const rectData = nodeData;
                        return new Graph.Rectangle({
                            ...baseParams,
                            x: rectData.x,
                            y: rectData.y,
                            width: rectData.width,
                            height: rectData.height
                        });
                    }
                    default:
                        return null;
                }
            },

            nodeToData(node: Graph.DataShapes): any {
                const shape = node as any;

                return {
                    id: shape?._id,
                    type: shape?._type,
                    color: shape?._color,
                    label_info: shape?._label_info,
                    rotation: shape?._rotation,
                    isEdgeDash: shape?._isEdgeDash,
                    info: shape?._info,
                    status: shape?._status,
                    state: shape?._achievementState,
                    animation: shape?._statusAnimation,
                    reaction: shape?._statusReaction
                };
            },

            edgeToData(edge: Graph.Line): any {
                return {
                    id: edge._id,
                    type: edge._type,
                    startX: edge._startX,
                    startY: edge._startY,
                    endX: edge._endX,
                    endY: edge._endY,
                    color: edge._color,
                    label_info: edge._label_info,
                    lineWidth: edge._lineWidth,
                    info: edge._info,
                    source: edge._source?._id,
                    target: edge._target?._id,
                    direction: edge._direction
                };
            },

            nodeToXml(node: any): string {
                const icon = getAchievementIcon(node.label_info?.icon);
                const iconAttribute = icon ? ` icon="${icon.id}"` : '';
                return `<node id="${node.id}" type="${node.type}" label="${node.label_info?.text || ''}"${iconAttribute} />`;
            },

            edgeToXml(edge: any): string {
                return `<edge id="${edge.id}" type="${edge.type}" label="${edge.label_info?.text || ''}" />`;
            },

            getTooltip(item: Graph.Node | Graph.Edge | null): GraphTooltip | null {
                if (!(item instanceof Graph.Node)) return null;
                if (item._unlock || item._achievementState === 'locked') {
                    return { title: item._label_info?.text, status: 'locked', message: this.getStatusTooltip('locked') };
                }
                if (item._achievementState) {
                    return {
                        burstArea: item._awardBurst ? this.graph.awardBurstArea(item) : undefined,
                        title: item._label_info?.text,
                        status: item._achievementState,
                        message: this.getStatusTooltip(item._achievementState),
                        ...item._details
                    };
                }
                return item._info ? { message: item._info } : null;
            },

            positionTooltip(clientX: number, clientY: number): void {
                const tooltip = this.tooltipRef;
                const container = this.containerRef;
                if (!tooltip || !container) return;
                const bounds = container.getBoundingClientRect();
                const area = this.tooltip?.burstArea;
                if (area && this.graphCanvas) {
                    const canvas = this.graphCanvas.getBoundingClientRect();
                    clientX = canvas.left + area.x;
                    clientY = canvas.top + area.y;
                }
                const place = (cursor: number, size: number, start: number, end: number) => {
                    const gap = area ? area.radius / Math.SQRT2 + 5 : 14;
                    const after = cursor + gap + size <= end || (area && end - cursor > cursor - start);
                    const preferred = after ? cursor + gap : cursor - gap - size;
                    return Math.max(start, Math.min(preferred, end - size));
                };
                const x = place(clientX, tooltip.offsetWidth, Math.max(0, bounds.left), Math.min(window.innerWidth, bounds.right));
                const y = place(clientY, tooltip.offsetHeight, Math.max(0, bounds.top), Math.min(window.innerHeight, bounds.bottom));
                tooltip.style.left = (x - bounds.left) + 'px';
                tooltip.style.top = (y - bounds.top) + 'px';
            },

            setupEventListeners(): void {
                const canvas = this.graphCanvas;
                if (!canvas || !this.graph || this.listenersAttached) return;
                this.listenersAttached = true;

                canvas.addEventListener("mousemove", (event) => {
                    if (this.panPointer !== null) return;
                    const rect = canvas!.getBoundingClientRect();
                    const mouseX = event.clientX - rect.left;
                    const mouseY = event.clientY - rect.top;

                    const previousHover = this.graph.hovered;
                    this.graph.hovered = this.getObjectAt(mouseX, mouseY);
                    const hovered = this.graph.hovered;
                    if (hovered instanceof Graph.Node && hovered._achievementState === 'earned' &&
                        (hovered._celebrating || hovered._status === 'new')) {
                        hovered._celebrating = false;
                        hovered._status = 'achived';
                        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                            this.graph.finishEntrance();
                            hovered._awardBurst = new AwardBurst(hovered._details?.rarity);
                            this.graph.celebrateBranch(hovered);
                            if (this.animateCourse && this.graph.hasCompletedCourse()) this.courseComplete = true;
                        }
                        this.graph.startUnlocks(hovered);
                        if (hovered._pendingAwardId) {
                            this.viewedAwards.add(hovered._pendingAwardId);
                            this.$emit('award-viewed', hovered._pendingAwardId);
                            hovered._pendingAwardId = undefined;
                            if (this.analysisMode === 'normal' && this.focusId === hovered._id) {
                                this.refreshNeighborhoodEffects();
                            }
                        }
                        this.graph.requestRedraw();
                    }

                    if (this.graph.hovered !== previousHover || !this.tooltip) {
                        this.tooltip = this.getTooltip(this.graph.hovered);
                    }
                    if (this.tooltip) {
                        this.$nextTick(() => this.positionTooltip(event.clientX, event.clientY));
                    }
                    if (this.graph.hovered !== previousHover) {
                        this.graph.requestRedraw();
                    }
                });

                canvas.addEventListener("mouseleave", () => {
                    this.graph.hovered = null;
                    this.graph.requestRedraw();
                    this.tooltip = null;
                });
            }
        },
        watch: {
            appTheme(theme: string) {
                this.dark = theme === 'dark';
            },
            dark(enabled: boolean) {
                if (!this.graph) return;
                this.graph.darkTheme = enabled;
                this.graph.requestRedraw();
            },
            fullscreen() {
                if (this.view === 'tree') this.$nextTick(() => this.graphCanvas?.focus({ preventScroll: true }));
            },
            enableNeighbors(enabled: boolean) {
                if (!enabled && this.analysisMode === 'neighbors') this.setAnalysisMode('normal');
            },
            width() {
                this.handleCanvasSizeChange();
            },
            height() {
                this.handleCanvasSizeChange();
            },
            xmlData(newXml) {
                if (newXml) this.loadGraphFromXml(newXml);
                else this.clearGraph();
            },
            dialectData(newDialect) {
                if (newDialect) {
                    this.setDialect(newDialect);
                } else {
                    this.dialect = null;
                    this.neighborhoodDialect = null;
                    this.refreshEffects();
                }
            }
        },

        expose: [
            'loadGraphFromXml',
            'setDialect',
            'setAnalysisMode',
            'refreshNeighborhoodEffects',
            'clearNeighborhoodEffects',
            'checkReachability',
            'clearReachabilityEffect',
            'createCircleAt',
            'fitGraphToCanvas',
            'getNodes',
            'getEdges',
            'getObjectAt',
            'addNode',
            'addEdge',
            'deleteNode',
            'deleteEdge',
            'clearGraph',
            'resetViewport',
            'resetInteractiveState',
            'getGraphData',
            'exportToXml',
            'updateGraphDataXML',
            'getSelection',
            'select',
            'deselect',
            'canSelect',
            'emphasize',
            'deEmphasize',
            'getAvailableEvents',
            'getAttachedEvents',
            'setStyle',
            'attachEvent',
            'clearSelection',
            'clearEmphasis',
            'selectWithMode',
            'deselectWithCheck',
            'getSelectedByType',
            'getSelectionCount',
            'setSelectionConstraint',
            'getSelectionConstraint',
            'selectMultiple',
            'clearSelectionByType',
            'setupSelectionConstraints'
        ]
    });
</script>

<style scoped>
    .graph-dark {
        --panel: #1c2a3e;
        --border: #41536b;
        --text: #e6eefb;
        --muted: #becde0;
        --hover: #243650;
        --active: #25446e;
        --accent: #a7d2ff;
        color: var(--text);
    }

    .graph-container.graph-dark { background: #101927; }
    .graph-dark .graph { background-color: #101927 !important; }
    .graph-dark .graph-tooltip { background: #243650; border: 1px solid var(--border); }
    .collection-viewport { width: 100%; }
    .graph-dark .collection-viewport { padding: 0 16px; }
    .graph-fullscreen .collection-viewport { flex: 1; min-height: 0; overflow-y: auto; }
    .graph-fullscreen > .display-controls { align-self: flex-end; margin-bottom: 10px; }
    .graph {
        box-sizing: content-box;
        background: #f5f5f5;
        cursor: default;
        user-select: none;
    }

    .graph.is-panning {
        cursor: grabbing;
    }

    .graph:focus-visible {
        outline: 2px solid #5b92d2;
        outline-offset: -2px;
    }

    .graph-container {
        position: relative;
        display: flex;
        justify-content: center;
        align-items: center;
        flex-direction: column;
        padding: 12px 0;
    }

    .tree-viewport { position: relative; }

    .graph-surface {
        width: 100%;
        min-height: min(320px, 50vh);
        overflow: hidden;
    }

    .graph-surface canvas {
        position: absolute;
        inset: 0;
    }

    :global(body:has(.graph-fullscreen)) {
        overflow: hidden;
    }

    .graph-fullscreen {
        position: fixed;
        inset: 0;
        z-index: 1100;
        box-sizing: border-box;
        background: white;
        padding: 12px;
    }

    .graph-fullscreen .graph-surface {
        flex: 1;
        min-height: 0;
    }

    .graph-tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 16px;
        align-self: stretch;
    }

    .graph-container > .graph-tools {
        margin-bottom: 12px;
    }

    .graph-modes {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
    }

    .graph-modes button, .graph-context-menu button {
        cursor: pointer;
        font: inherit;
        font-size: 14px;
        background: var(--panel, white);
        color: var(--text, #32425a);
        border: 1px solid var(--border, #c8d1df);
        border-radius: 5px;
        padding: 5px 10px;
    }

    .graph-modes button[aria-pressed="true"] {
        background: var(--active, #e7f1ff);
        color: var(--accent, #094fae);
        border-color: #6094d9;
    }

    .graph-hint {
        font-size: 14px;
        color: var(--muted, #526173);
    }

    .graph-context-menu {
        position: absolute;
        z-index: 2;
        box-shadow: 0 3px 12px #20304026;
    }

    .graph-tooltip {
        position: absolute;
        z-index: 10;
        pointer-events: none;
        box-sizing: border-box;
        width: max-content;
        max-width: min(320px, 100%, calc(100vw - 20px));
        overflow-wrap: anywhere;
        white-space: pre-line;
        padding: 9px 13px;
        border-radius: 8px;
        background: #192638;
        color: #f8fafc;
        font: 14px/1.45 Arial, sans-serif;
        box-shadow: 0 4px 14px #10213633;
    }

    .graph-tooltip strong {
        display: block;
        margin-bottom: 2px;
    }

    .graph-tooltip-heading {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px 10px;
        margin-bottom: 4px;
    }

    .graph-tooltip-heading strong { font-size: 15px; margin: 0; min-width: 0; }
    :deep(.graph-rarity) {
        border-radius: 6px;
        padding: 2px 7px;
        font-size: 12px;
        font-weight: 600;
    }

    :deep(.graph-rarity[data-rarity="common"]) { color: #475569; background: #e5ebf2; }
    :deep(.graph-rarity[data-rarity="rare"]) { color: #1259aa; background: #dcedff; }
    :deep(.graph-rarity[data-rarity="epic"]) { color: #7232a8; background: #f0e2ff; }
    :deep(.graph-rarity[data-rarity="legendary"]) { color: #914e05; background: #ffedc1; }

    .graph-tooltip .locked { color: #cfd8dc; }
    .graph-tooltip .earned { color: #91e6b2; }
    .graph-tooltip .available { color: #ffda7a; }
    .graph-description { margin-top: 6px; }

    .graph-condition {
        margin-top: 8px;
        padding-top: 7px;
        border-top: 1px solid #ffffff38;
    }
</style>
