// Камера, подписи и события мыши используют CSS-пиксели. Только буфер Canvas
// и итоговое преобразование координат учитывают плотность дисплея.
interface CanvasViewport {
    width: number;
    height: number;
    scaleX: number;
    scaleY: number;
}

const viewports = new WeakMap<HTMLCanvasElement, CanvasViewport>();

export function canvasViewport(canvas: HTMLCanvasElement): CanvasViewport {
    return viewports.get(canvas) ?? { width: canvas.width, height: canvas.height, scaleX: 1, scaleY: 1 };
}

export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): boolean {
    // Ограничиваем расход памяти на больших внешних мониторах и в полноэкранном режиме.
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1,
        Math.sqrt(16_000_000 / (width * height)), 8192 / Math.max(width, height)));
    const pixelsX = Math.round(width * ratio);
    const pixelsY = Math.round(height * ratio);
    const previous = viewports.get(canvas);
    if (previous?.width === width && previous.height === height &&
        canvas.width === pixelsX && canvas.height === pixelsY) return false;

    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    if (canvas.width !== pixelsX) canvas.width = pixelsX;
    if (canvas.height !== pixelsY) canvas.height = pixelsY;
    viewports.set(canvas, { width, height, scaleX: width ? pixelsX / width : 1, scaleY: height ? pixelsY / height : 1 });
    return true;
}
