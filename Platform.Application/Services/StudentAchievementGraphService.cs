using Microsoft.EntityFrameworkCore;
using System.Globalization;
using Platform.Core.AchievementGraphs;
using Platform.Core.Appraisals;
using Platform.Core.Processing;
using Platform.DataAccess.Postgress;
using Platform.Lms;

namespace Platform.Application.Services;

public sealed class StudentAchievementGraphService(
    AchievementDbContext dbContext,
    ILmsDataSource lmsDataSource,
    TimeProvider timeProvider,
    IAchievementGraphTemplateProvider templateProvider,
    IAchievementGraphXmlSerializer serializer,
    StudentNotificationService notifications,
    AchievementProcessingCycle achievementProcessingCycle) : IStudentAchievementGraphService
{
    private const string TemplateAchievementCriterionPrefix = "template_achievement_";

    public async Task<StudentAchievementGraphQueryResult> GetGraphXmlAsync(
        Guid studentId,
        Guid courseId,
        int year,
        CancellationToken cancellationToken = default)
    {
        var accessStatus = await CheckAccessAsync(
            studentId,
            courseId,
            year,
            cancellationToken);

        if (accessStatus != StudentAchievementGraphQueryStatus.Success)
            return new StudentAchievementGraphQueryResult(accessStatus);

        var nodeStates = await GetNodeStatesAsync(
            studentId,
            courseId,
            year,
            cancellationToken);

        string template;
        try
        {
            template = await templateProvider.GetTemplateAsync(cancellationToken);
        }
        catch (Exception exception) when (
            exception is FileNotFoundException or DirectoryNotFoundException)
        {
            return new StudentAchievementGraphQueryResult(
                StudentAchievementGraphQueryStatus.TemplateNotFound);
        }

        try
        {
            var xml = serializer.Serialize(template, nodeStates);
            return new StudentAchievementGraphQueryResult(
                StudentAchievementGraphQueryStatus.Success,
                xml);
        }
        catch (AchievementGraphXmlException)
        {
            return new StudentAchievementGraphQueryResult(
                StudentAchievementGraphQueryStatus.InvalidTemplate);
        }
    }

    public async Task<StudentAchievementGraphQueryResult> RefreshGraphXmlAsync(
        Guid studentId,
        Guid courseId,
        int year,
        CancellationToken cancellationToken = default)
    {
        var accessStatus = await CheckAccessAsync(
            studentId,
            courseId,
            year,
            cancellationToken);

        if (accessStatus != StudentAchievementGraphQueryStatus.Success)
            return new StudentAchievementGraphQueryResult(accessStatus);

        var result = await achievementProcessingCycle.RunAsync(studentId, cancellationToken);
        if (result.AssignedAchievements.Count > 0)
            notifications.NotifyChanged(studentId);

        return await GetGraphXmlAsync(
            studentId,
            courseId,
            year,
            cancellationToken);
    }

    public async Task<StudentAchievementGraphQueryStatus> MarkAwardViewedAsync(
        Guid studentId,
        Guid courseId,
        int year,
        Guid awardId,
        CancellationToken cancellationToken = default)
    {
        var access = await CheckAccessAsync(studentId, courseId, year, cancellationToken);
        if (access != StudentAchievementGraphQueryStatus.Success)
            return access;

        var award = await dbContext.StudentAchievements.SingleOrDefaultAsync(item =>
            item.Id == awardId && item.StudentID == studentId &&
            item.Achievement.CourseID == courseId && item.Achievement.Year == year, cancellationToken);
        if (award is null)
            return StudentAchievementGraphQueryStatus.AwardNotFound;

        if (!award.IsFirstAnimationShown)
        {
            award.IsFirstAnimationShown = true;
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        return StudentAchievementGraphQueryStatus.Success;
    }

    private async Task<StudentAchievementGraphQueryStatus> CheckAccessAsync(
        Guid studentId,
        Guid courseId,
        int year,
        CancellationToken cancellationToken)
    {
        var studentExists = await lmsDataSource.GetPersonAsync(
            studentId,
            cancellationToken) is not null;

        if (!studentExists)
            return StudentAchievementGraphQueryStatus.StudentNotFound;

        var courseExists = await lmsDataSource.CourseInstanceExistsAsync(
            courseId,
            year,
            cancellationToken);

        if (!courseExists)
            return StudentAchievementGraphQueryStatus.CourseNotFound;

        var hasCourseAccess = await lmsDataSource.HasActiveEnrollmentAsync(
            studentId,
            courseId,
            year,
            timeProvider.GetUtcNow(),
            cancellationToken);

        return hasCourseAccess
            ? StudentAchievementGraphQueryStatus.Success
            : StudentAchievementGraphQueryStatus.AccessDenied;
    }

    private async Task<IReadOnlyList<AchievementGraphNodeState>> GetNodeStatesAsync(
        Guid studentId,
        Guid courseId,
        int year,
        CancellationToken cancellationToken)
    {
        var achievements = await dbContext.Achievements
            .AsNoTracking()
            .Where(achievement =>
                achievement.CourseID == courseId &&
                achievement.Year == year)
            .Select(achievement => new CourseAchievementGraphNode(
                achievement.Id,
                achievement.Title,
                achievement.Description,
                achievement.Rarity,
                achievement.LabID.HasValue,
                achievement.Criteria == null ? null : achievement.Criteria.Expression,
                achievement.Criteria != null && achievement.Criteria.IsEnabled,
                achievement.Criteria == null ? AchievementCriteriaScope.SameMark : achievement.Criteria.Scope))
            .ToListAsync(cancellationToken);

        var achievementIds = achievements
            .Select(achievement => achievement.AchievementId)
            .ToHashSet();

        var awards = await dbContext.StudentAchievements
            .AsNoTracking()
            .Where(item => item.StudentID == studentId && achievementIds.Contains(item.AchievementID))
            .Select(item => new { item.AchievementID, item.Id, item.IsFirstAnimationShown })
            .ToDictionaryAsync(item => item.AchievementID, cancellationToken);
        var earnedIds = awards.Keys.ToHashSet();

        var dependencies = await dbContext.AchievementConnections
            .AsNoTracking()
            .Where(connection =>
                achievementIds.Contains(connection.SourceId) &&
                achievementIds.Contains(connection.TargetId))
            .Select(connection => new AchievementDependency(
                connection.SourceId,
                connection.TargetId))
            .ToListAsync(cancellationToken);

        var dependenciesByTarget = dependencies
            .GroupBy(dependency => dependency.TargetId)
            .ToDictionary(
                group => group.Key,
                group => group.Select(dependency => dependency.SourceId).ToHashSet());

        var titles = achievements.ToDictionary(item => item.AchievementId, item => item.Title);
        return achievements.Select(achievement =>
        {
            var id = achievement.AchievementId;
            var templateId = ResolveTemplateAchievementId(achievement);
            var status = ResolveStatus(id, earnedIds, dependenciesByTarget);
            if (status == AchievementGraphStatus.Locked)
                return new AchievementGraphNodeState(templateId, status);

            var condition = DescribeCriterion(achievement);
            if (dependenciesByTarget.TryGetValue(id, out var prerequisites))
            {
                // Достаточно одного предшественника. Не раскрываем названия закрытых веток.
                var fulfilled = prerequisites.Where(earnedIds.Contains)
                    .Select(source => titles[source]).OrderBy(title => title).FirstOrDefault();
                if (fulfilled != null)
                {
                    var prefix = prerequisites.Count == 1
                        ? $"Предварительное достижение — «{fulfilled}»."
                        : $"Нужно одно из предыдущих достижений. Уже получено «{fulfilled}».";
                    condition = $"{prefix} {condition}".Trim();
                }
            }

            var award = awards.GetValueOrDefault(id);
            return new AchievementGraphNodeState(
                templateId, status, achievement.Title, achievement.Description, condition,
                award?.Id, award?.IsFirstAnimationShown ?? true, achievement.Rarity);
        }).ToList();
    }

    private static string? DescribeCriterion(CourseAchievementGraphNode achievement)
    {
        if (!achievement.CriteriaEnabled || string.IsNullOrWhiteSpace(achievement.CriteriaExpression))
            return null;

        var tags = AchievementTagMatcher.ParseExpression(achievement.CriteriaExpression);
        if (tags.Count == 0) return null;
        if (achievement.Scope == AchievementCriteriaScope.SameMark && !achievement.HasLab &&
            TryParseTemplateAchievementNumber(achievement.CriteriaExpression, out var number))
            return $"Нужна отметка в ведомости для достижения №{number}.";

        var requirements = string.Join(", ", tags.Select(DescribeTag));
        return achievement.Scope switch
        {
            AchievementCriteriaScope.AllLabs => $"Для каждой лабораторной работы требуется {requirements}.",
            AchievementCriteriaScope.AcrossCourse => $"За весь курс требуется {requirements}.",
            _ when achievement.HasLab => $"Для указанной лабораторной работы требуется {requirements}.",
            _ => $"Для одной работы требуется {requirements}."
        };
    }

    private static string DescribeTag(string tag)
    {
        if (TryParseTemplateAchievementNumber(tag, out var number))
            return $"отметка в ведомости для достижения №{number}";

        return tag switch
        {
            "passed" => "проходной балл",
            "intime" => "сдача в срок",
            "expired" => "сдача после срока",
            "maxscore" => "результат от 100 %",
            "highscore" => "результат от 90 % до 100 % (не включая 100 %)",
            "goodscore" => "результат от 80 % до 90 % (не включая 90 %)",
            "mediumscore" => "результат от 70 % до 80 % (не включая 80 %)",
            "lowscore" => "результат от 60 % до 70 % (не включая 70 %)",
            _ => $"отметка «{tag}»"
        };
    }

    private static Guid ResolveTemplateAchievementId(CourseAchievementGraphNode achievement)
    {
        if (TryParseTemplateAchievementNumber(achievement.CriteriaExpression, out var number))
        {
            return Guid.Parse(
                "00000000-0000-0000-0000-" +
                number.ToString("D12", CultureInfo.InvariantCulture));
        }

        return achievement.AchievementId;
    }

    private static bool TryParseTemplateAchievementNumber(
        string? criteriaExpression,
        out int number)
    {
        number = 0;

        var normalized = criteriaExpression?.Trim();
        if (string.IsNullOrWhiteSpace(normalized) ||
            !normalized.StartsWith(
                TemplateAchievementCriterionPrefix,
                StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return int.TryParse(
                normalized[TemplateAchievementCriterionPrefix.Length..],
                NumberStyles.None,
                CultureInfo.InvariantCulture,
                out number) &&
            number > 0;
    }

    private static AchievementGraphStatus ResolveStatus(
        Guid achievementId,
        IReadOnlySet<Guid> earnedIds,
        IReadOnlyDictionary<Guid, HashSet<Guid>> dependenciesByTarget)
    {
        if (earnedIds.Contains(achievementId))
            return AchievementGraphStatus.Earned;

        if (!dependenciesByTarget.TryGetValue(achievementId, out var dependencies) ||
            dependencies.Any(earnedIds.Contains))
        {
            return AchievementGraphStatus.Available;
        }

        return AchievementGraphStatus.Locked;
    }

    private sealed record CourseAchievementGraphNode(
        Guid AchievementId,
        string Title,
        string Description,
        AchievementRarity Rarity,
        bool HasLab,
        string? CriteriaExpression,
        bool CriteriaEnabled,
        AchievementCriteriaScope Scope);
}
