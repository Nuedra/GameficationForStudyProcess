using Platform.DataAccess.Postgress;

namespace Platform.Core.AchievementGraphs;

public sealed record AchievementGraphNodeState(
    Guid AchievementId,
    AchievementGraphStatus Status,
    string? Title = null,
    string? Description = null,
    string? Condition = null,
    Guid? AwardId = null,
    bool IsFirstAnimationShown = true,
    AchievementRarity? Rarity = null,
    IReadOnlyCollection<Guid>? PrerequisiteIds = null);
