import { canvasViewport } from './canvasViewport';
import { AchievementIcon, iconFills, iconInk } from './achievementIcons';

const paths = new Map<string, Path2D>();

function drawIcon(ctx: CanvasRenderingContext2D, icon: AchievementIcon, size: number, y: number) {
    ctx.save();
    ctx.translate(-size / 2, y - size / 2);
    ctx.scale(size / 32, size / 32);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = iconInk;
    for (const [fill, data] of icon.layers) {
        let path = paths.get(data);
        if (!path) {
            path = new Path2D(data);
            paths.set(data, path);
        }
        if (fill !== 'line') {
            ctx.fillStyle = iconFills[fill];
            ctx.fill(path);
        }
        ctx.stroke(path);
    }
    ctx.restore();
}

function fitTitle(ctx: CanvasRenderingContext2D, text: string, width: number, height: number) {
    const words = text.trim().split(/\s+/);
    const maxWidth = width * .85;
    for (let size = Math.round(height * .15); size >= height * .105; size--) {
        ctx.font = `600 ${size}px Arial, sans-serif`;
        const lines: string[] = [];
        for (const word of words) {
            const last = lines.length - 1;
            if (last >= 0 && ctx.measureText(lines[last] + ' ' + word).width <= maxWidth) {
                lines[last] += ' ' + word;
            } else {
                lines.push(word);
            }
        }
        if (lines.length <= 3 && lines.every(line => ctx.measureText(line).width <= maxWidth || size === Math.ceil(height * .105))) {
            return { font: ctx.font, spacing: size * 1.1, lines };
        }
    }
    // Preserve the full name in the tooltip if even the smallest readable type doesn't fit.
    return undefined;
}

export class AchievementIconLabel {
    private layout?: ReturnType<typeof fitTitle>;
    private lastTitle?: string;
    private lastWidth?: number;

    constructor(private icon: AchievementIcon, private height?: number) {}

    draw(ctx: CanvasRenderingContext2D, text: string, width: number) {
        const height = Math.min(this.height || width, width);
        const { scaleX, scaleY } = canvasViewport(ctx.canvas);
        const transform = ctx.getTransform();
        const scale = Math.hypot(transform.a / scaleX, transform.b / scaleY);
        if (!text || height * scale < 60) {
            drawIcon(ctx, this.icon, height * .62, 0);
            return;
        }

        // Measure once per caption, including during continuous redraws of new awards.
        if (this.lastTitle !== text || this.lastWidth !== width) {
            this.layout = fitTitle(ctx, text, width, height);
            this.lastTitle = text;
            this.lastWidth = width;
        }
        if (!this.layout) {
            drawIcon(ctx, this.icon, height * .62, 0);
            return;
        }
        const { font, spacing, lines } = this.layout;
        const iconSize = height * (lines.length === 3 ? .30 : .36);
        const gap = height * .035;
        const top = -(iconSize + gap + lines.length * spacing) / 2;
        drawIcon(ctx, this.icon, iconSize, top + iconSize / 2);
        ctx.font = font;
        ctx.fillStyle = '#102335';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        lines.forEach((line, i) => {
            const y = top + iconSize + gap + (i + .5) * spacing;
            // Keep the bottom line inside the curved edge of the circle.
            const chord = Math.sqrt(Math.max(0, 1 - ((y + spacing * .4) * 2 / height) ** 2));
            ctx.fillText(line, 0, y, width * chord * .94);
        });
    }
}
