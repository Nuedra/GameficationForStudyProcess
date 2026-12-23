using System.Globalization;
using System.Xml.Linq;

namespace Platform.Core.AchievementGraphs;

/// <summary>Привязывает геометрию шаблона к ID достижений конкретного курса.</summary>
public static class AchievementGraphLayout
{
    private static readonly string[] IdAttributes =
        ["achievementId", "AchievementId", "achievement-id", "data-achievement-id", "achivementId", "AchivementId"];

    public static Guid? GetAchievementId(XElement node)
    {
        foreach (var name in IdAttributes)
            if (Guid.TryParse((string?)node.Attribute(name), out var id))
                return id;
        return null;
    }

    public static void Complete(XElement root, IReadOnlyCollection<AchievementGraphNodeState> states)
    {
        var remaining = states.Select(state => state.AchievementId).ToHashSet();
        var nodes = new Dictionary<Guid, XElement>();
        foreach (var node in root.Elements("node"))
        {
            var alternate = (string?)node.Attribute("alternateAchievementId");
            node.Attribute("alternateAchievementId")?.Remove();
            if (GetAchievementId(node) is Guid id && remaining.Remove(id))
            {
                nodes[id] = node;
            }
            else if (Guid.TryParse(alternate, out var other) && remaining.Remove(other))
            {
                foreach (var name in IdAttributes)
                    node.Attribute(name)?.Remove();
                node.SetAttributeValue("AchivementId", other);
                nodes[other] = node;
            }
        }

        if (remaining.Count == 0) return;

        var positions = nodes.Values.Select(Position).ToArray();
        var left = positions.Length == 0 ? 100 : positions.Min(p => p.X);
        var right = positions.Length == 0 ? 100 : positions.Max(p => p.X);
        var top = positions.Length == 0 ? 100 : positions.Max(p => p.Y) + 180;
        var columns = (int)Math.Clamp((right - left) / 180 + 1, 4, 12);
        var index = 0;
        foreach (var state in states.Where(s => remaining.Contains(s.AchievementId)).OrderBy(s => s.AchievementId))
        {
            var x = left + index % columns * 180;
            var y = top + index / columns * 180;
            var node = new XElement("node",
                new XAttribute("id", $"achievement-{state.AchievementId:N}"),
                new XAttribute("AchivementId", state.AchievementId),
                new XAttribute("dialect", "base"), new XAttribute("type", "circle"),
                new XAttribute("icon", "universal-trophy"), new XAttribute("label", state.Title ?? ""),
                new XElement("geometry", new XAttribute("x", x), new XAttribute("y", y),
                    new XAttribute("radius", 50), new XAttribute("border", true)),
                new XElement("status", new XAttribute("state", "locked")),
                new XElement("background", new XAttribute("color", "#f0f4c3")),
                new XElement("style", new XAttribute("alpha", 1), new XAttribute("border", true)));
            nodes[state.AchievementId] = node;
            root.Add(node);
            index++;
        }

        if (root.Element("canvas") is { } canvas)
        {
            canvas.SetAttributeValue("width", Math.Max(Coordinate(canvas.Attribute("width")),
                left + (Math.Min(index, columns) - 1) * 180 + 100));
            canvas.SetAttributeValue("height", Math.Max(Coordinate(canvas.Attribute("height")),
                top + (index - 1) / columns * 180 + 100));
        }

        foreach (var state in states)
        foreach (var sourceId in state.PrerequisiteIds ?? [])
        {
            if (!remaining.Contains(sourceId) && !remaining.Contains(state.AchievementId)) continue;
            if (!nodes.TryGetValue(sourceId, out var source)) continue;
            var target = nodes[state.AchievementId];
            if (source.Attribute("id") is not { } sourceKey || target.Attribute("id") is not { } targetKey)
                continue;
            var from = Position(source);
            var to = Position(target);
            var angle = Math.Atan2(to.Y - from.Y, to.X - from.X);
            var dx = Math.Round(Math.Cos(angle) * 50);
            var dy = Math.Round(Math.Sin(angle) * 50);
            root.Add(new XElement("edge",
                new XAttribute("id", $"edge-{sourceId:N}-{state.AchievementId:N}"),
                new XAttribute("source", sourceKey.Value),
                new XAttribute("target", targetKey.Value),
                new XAttribute("dialect", "base"), new XAttribute("type", "line"),
                new XAttribute("startArrow", "none"), new XAttribute("endArrow", ">"),
                new XElement("lineGeometry", new XAttribute("startX", from.X + dx),
                    new XAttribute("startY", from.Y + dy), new XAttribute("endX", to.X - dx),
                    new XAttribute("endY", to.Y - dy)),
                new XElement("status", new XAttribute("state", "locked")),
                new XElement("edgeStyle", new XAttribute("lineWidth", 2))));
        }
    }

    private static double Coordinate(XAttribute? attribute) =>
        double.TryParse(attribute?.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            && double.IsFinite(value) ? value : 0;

    private static (double X, double Y) Position(XElement node)
    {
        var geometry = node.Element("geometry");
        return (Coordinate(geometry?.Attribute("x")), Coordinate(geometry?.Attribute("y")));
    }
}
