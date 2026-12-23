using Platform.Application.Contracts;

namespace Platform.Application.Models;

public sealed record LeaderboardStandings(
    string? CurrentGroup,
    IReadOnlyList<(int Rank, LeaderboardEntryDto Student)> Rows,
    int? CurrentRank)
{
    public static LeaderboardStandings Create(
        IReadOnlyList<LeaderboardEntryDto> courseEntries,
        Guid studentId,
        bool groupOnly)
    {
        var group = courseEntries.FirstOrDefault(entry => entry.StudentId == studentId)?.Group;
        if (string.IsNullOrWhiteSpace(group))
            group = null;

        var rows = new List<(int Rank, LeaderboardEntryDto Student)>();
        int? currentRank = null;
        var rank = 0;
        // The course service already sorts by achievement count, then by name.
        foreach (var entry in courseEntries)
        {
            if (groupOnly && (group == null || entry.Group != group))
                continue;

            if (rows.Count == 0 || rows[^1].Student.AchievementCount != entry.AchievementCount)
                rank = rows.Count + 1;

            rows.Add((rank, entry));
            if (entry.StudentId == studentId)
                currentRank = rank;
        }

        return new LeaderboardStandings(group, rows, currentRank);
    }
}
