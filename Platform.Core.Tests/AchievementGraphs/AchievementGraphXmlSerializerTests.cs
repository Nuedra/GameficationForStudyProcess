using System.Xml.Linq;
using Platform.Core.AchievementGraphs;
using Platform.DataAccess.Postgress;

namespace Platform.Core.Tests.AchievementGraphs;

public sealed class AchievementGraphXmlSerializerTests
{
    private static readonly Guid EarnedAchievementId =
        Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid AvailableAchievementId =
        Guid.Parse("22222222-2222-2222-2222-222222222222");

    private readonly AchievementGraphXmlSerializer _serializer = new();

    [Fact]
    public void Serialize_OnlyIncludesDetailsForUnlockedNodes()
    {
        var xml = _serializer.Serialize(
            """
            <graph>
              <node id="open" achievementId="11111111-1111-1111-1111-111111111111" label="Шаблон" icon="lab-good" />
              <node id="closed" achievementId="22222222-2222-2222-2222-222222222222" label="Секрет" info="Секрет" rarity="Секрет" icon="lab-perfect">
                <description>Секрет</description><condition>Секрет</condition>
              </node>
              <node id="unknown" achievementId="33333333-3333-3333-3333-333333333333" info="Секрет" label="Секрет" icon="lab-start"><rarity>Секрет</rarity></node>
            </graph>
            """,
            [
                new AchievementGraphNodeState(EarnedAchievementId, AchievementGraphStatus.Earned,
                    "Курс & проект", "Код <теста>", "Сдача в срок", Rarity: AchievementRarity.Epic),
                new AchievementGraphNodeState(AvailableAchievementId, AchievementGraphStatus.Locked,
                    "Защита проекта", "Секрет", "Секрет", Rarity: AchievementRarity.Legendary)
            ]);

        var node = XDocument.Parse(xml).Root!.Elements("node").First();
        Assert.Equal("Курс & проект", node.Attribute("label")?.Value);
        Assert.Equal("Код <теста>", node.Element("description")?.Value);
        Assert.Equal("Сдача в срок", node.Element("condition")?.Value);
        Assert.Equal("epic", node.Attribute("rarity")?.Value);
        Assert.Equal("lab-good", node.Attribute("icon")?.Value);
        var locked = node.ElementsAfterSelf("node").First();
        Assert.Equal("Защита проекта", locked.Attribute("label")?.Value);
        Assert.Equal("lab-perfect", locked.Attribute("icon")?.Value);
        Assert.Null(locked.Element("status")?.Attribute("flag"));
        var outsideCourse = locked.ElementsAfterSelf("node").Single();
        Assert.Equal("hidden", outsideCourse.Element("status")?.Attribute("flag")?.Value);
        Assert.DoesNotContain("lab-start", xml);
        Assert.DoesNotContain("legendary", xml);
        Assert.DoesNotContain("Секрет", xml);
    }

    [Fact]
    public void Serialize_AwardOutsideTemplate_AddsVisibleNodeAndDependency()
    {
        var awardId = Guid.NewGuid();
        var xml = _serializer.Serialize(
            """
            <graph>
              <canvas width="200" height="200"/>
              <node id="start" achievementId="11111111-1111-1111-1111-111111111111">
                <geometry x="100.5" y="100"/>
              </node>
            </graph>
            """,
            [
                new(EarnedAchievementId, AchievementGraphStatus.Earned),
                new(AvailableAchievementId, AchievementGraphStatus.Earned, "Бонус",
                    AwardId: awardId, IsFirstAnimationShown: false, PrerequisiteIds: [EarnedAchievementId])
            ]);

        var root = XDocument.Parse(xml).Root!;
        var bonus = root.Elements("node").Single(n => (string?)n.Attribute("label") == "Бонус");
        Assert.Equal(AvailableAchievementId, (Guid?)bonus.Attribute("AchivementId"));
        Assert.Equal(awardId, (Guid?)bonus.Element("status")?.Attribute("pendingAwardId"));
        Assert.Null(bonus.Element("status")?.Attribute("flag"));
        var y = (double)bonus.Element("geometry")!.Attribute("y")!;
        Assert.True(y > 200 && y < (double)root.Element("canvas")!.Attribute("height")!);
        var edge = Assert.Single(root.Elements("edge"));
        Assert.Equal("start", (string?)edge.Attribute("source"));
        Assert.Equal(bonus.Attribute("id")!.Value, (string?)edge.Attribute("target"));
        Assert.Equal("earned", (string?)edge.Element("status")?.Attribute("state"));
    }

    [Fact]
    public void Serialize_UpdatesNodeStatusesByAchievementId()
    {
        var xml = _serializer.Serialize(
            """
            <graph>
              <node id="node-1" achievementId="11111111-1111-1111-1111-111111111111" label="Первое достижение">
                <geometry x="0" y="0"/>
                <status state="locked"/>
              </node>
            </graph>
            """,
            [
                new AchievementGraphNodeState(
                    EarnedAchievementId,
                    AchievementGraphStatus.Earned)
            ]);

        var document = XDocument.Parse(xml);
        Assert.Equal("earned", GetNodeStatus(document, "node-1"));
    }

    [Fact]
    public void Serialize_DoesNotUseLabelAsAchievementIdentity()
    {
        var xml = _serializer.Serialize(
            """
            const xmlAchievementsGraph = `
            <graph>
              <node id="node-1" label="Первый коммит">
                <geometry x="0" y="0"/>
                <status state="locked"/>
              </node>
            </graph>
            `;
            """,
            [
                new AchievementGraphNodeState(
                    EarnedAchievementId,
                    AchievementGraphStatus.Available)
            ]);

        var document = XDocument.Parse(xml);
        Assert.Equal("locked", GetNodeStatus(document, "node-1"));
    }

    [Fact]
    public void Serialize_AddsMissingStatusElement()
    {
        var xml = _serializer.Serialize(
            """
            <graph>
              <node id="node-1" AchivementId="11111111-1111-1111-1111-111111111111" label="Первая ачивка">
                <geometry x="0" y="0"/>
              </node>
            </graph>
            """,
            [
                new AchievementGraphNodeState(
                    EarnedAchievementId,
                    AchievementGraphStatus.Earned)
            ]);

        var document = XDocument.Parse(xml);
        Assert.Equal("earned", GetNodeStatus(document, "node-1"));
    }

    [Fact]
    public void Serialize_UnknownNodeBecomesLocked()
    {
        var xml = _serializer.Serialize(
            """
            <graph>
              <node id="node-1" label="Неизвестная ачивка">
                <geometry x="0" y="0"/>
                <status state="earned"/>
              </node>
            </graph>
            """,
            []);

        var document = XDocument.Parse(xml);
        Assert.Equal("locked", GetNodeStatus(document, "node-1"));
    }

    [Fact]
    public void Serialize_UpdatesEdgesFromNodeStatuses()
    {
        var xml = _serializer.Serialize(
            """
            <graph>
              <node id="node-1" achievementId="11111111-1111-1111-1111-111111111111" label="Первая">
                <geometry x="0" y="0"/>
                <status state="locked"/>
              </node>
              <node id="node-2" achievementId="22222222-2222-2222-2222-222222222222" label="Вторая">
                <geometry x="0" y="0"/>
                <status state="locked"/>
              </node>
              <node id="node-3" label="Третья">
                <geometry x="0" y="0"/>
                <status state="locked"/>
              </node>
              <edge id="edge-1" source="node-1" target="node-2">
                <status state="locked"/>
              </edge>
              <edge id="edge-2" source="node-2" target="node-3">
                <status state="locked"/>
              </edge>
            </graph>
            """,
            [
                new AchievementGraphNodeState(
                    EarnedAchievementId,
                    AchievementGraphStatus.Earned),
                new AchievementGraphNodeState(
                    AvailableAchievementId,
                    AchievementGraphStatus.Available)
            ]);

        var document = XDocument.Parse(xml);
        Assert.Equal("available", GetEdgeStatus(document, "edge-1"));
        Assert.Equal("locked", GetEdgeStatus(document, "edge-2"));
    }

    [Fact]
    public void Serialize_InvalidTemplateThrowsReadableException()
    {
        var exception = Assert.Throws<AchievementGraphXmlException>(
            () => _serializer.Serialize("not xml", []));

        Assert.Contains("graph XML block", exception.Message);
    }

    private static string GetNodeStatus(XDocument document, string nodeId)
    {
        return document
            .Root!
            .Elements("node")
            .Single(node => node.Attribute("id")?.Value == nodeId)
            .Element("status")!
            .Attribute("state")!
            .Value;
    }

    private static string GetEdgeStatus(XDocument document, string edgeId)
    {
        return document
            .Root!
            .Elements("edge")
            .Single(edge => edge.Attribute("id")?.Value == edgeId)
            .Element("status")!
            .Attribute("state")!
            .Value;
    }
}
