using Microsoft.EntityFrameworkCore;
using Platform.DataAccess.Postgress;

namespace Platform.Application.Services;

public sealed record AchievementNotification(
    Guid AwardId, string Title, AchievementRarity Rarity, Guid CourseId,
    int Year, string CourseTitle, DateTime AwardedAt, bool IsRead);

public sealed class StudentNotificationService(IServiceScopeFactory scopeFactory)
{
    // Only the student ID crosses Blazor circuits. Each bell loads its own data.
    public event Action<Guid>? Changed;

    public void NotifyChanged(Guid studentId) => Changed?.Invoke(studentId);

    public async Task<IReadOnlyList<AchievementNotification>> GetAsync(Guid studentId)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var courses = await scope.ServiceProvider.GetRequiredService<IStudentCourseService>()
            .GetCoursesAsync(studentId);
        if (courses.Count == 0) return [];

        var titles = courses.ToDictionary(c => (c.Id, c.Year), c => c.Title);
        var ids = courses.Select(c => c.Id).Distinct().ToArray();
        var db = scope.ServiceProvider.GetRequiredService<AchievementDbContext>();
        var awards = await db.StudentAchievements.AsNoTracking()
            .Where(a => a.StudentID == studentId && ids.Contains(a.Achievement.CourseID))
            .OrderBy(a => a.IsNotificationSeen)
            .ThenByDescending(a => a.AchievementFoundDate)
            .ThenByDescending(a => a.Id)
            .Select(a => new
            {
                a.Id, a.Achievement.Title, a.Achievement.Rarity, a.Achievement.CourseID,
                a.Achievement.Year, a.AchievementGotDate, a.IsNotificationSeen
            })
            .ToListAsync();

        return awards.Where(a => titles.ContainsKey((a.CourseID, a.Year)))
            .Select(a => new AchievementNotification(
                a.Id, a.Title, a.Rarity, a.CourseID, a.Year, titles[(a.CourseID, a.Year)],
                a.AchievementGotDate, a.IsNotificationSeen))
            .ToList();
    }

    public async Task<bool> MarkReadAsync(Guid studentId, Guid awardId)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AchievementDbContext>();
        var award = await db.StudentAchievements.Include(a => a.Achievement)
            .SingleOrDefaultAsync(a => a.Id == awardId && a.StudentID == studentId);
        if (award is null) return false;

        var courses = await scope.ServiceProvider.GetRequiredService<IStudentCourseService>()
            .GetCoursesAsync(studentId);
        if (!courses.Any(c => c.Id == award.Achievement.CourseID && c.Year == award.Achievement.Year))
            return false;

        if (!award.IsNotificationSeen)
        {
            award.IsNotificationSeen = true;
            await db.SaveChangesAsync();
            NotifyChanged(studentId);
        }
        return true;
    }
}
