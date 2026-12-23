using Platform.Application.Contracts;
using Platform.Application.Models;

namespace Platform.Application.Tests;

public class LeaderboardStandingsTests
{
    [Fact]
    public void GroupFilter_RecalculatesPlacesAndKeepsTiesAndZeroScores()
    {
        var studentId = Guid.NewGuid();
        LeaderboardEntryDto[] entries =
        [
            new(Guid.NewGuid(), "А", "ИВТ-102", 6),
            new(Guid.NewGuid(), "Б", "ИВТ-101", 5),
            new(Guid.NewGuid(), "В", null, 4),
            new(Guid.NewGuid(), "Г", "ИВТ-101", 3),
            new(studentId, "Д", "ИВТ-101", 3),
            new(Guid.NewGuid(), "Е", "ИВТ-101", 0)
        ];

        var group = LeaderboardStandings.Create(entries, studentId, groupOnly: true);
        Assert.Equal(2, group.CurrentRank);
        Assert.Equal(new[] { 1, 2, 2, 4 }, group.Rows.Select(row => row.Rank));
        Assert.All(group.Rows, row => Assert.Equal("ИВТ-101", row.Student.Group));

        var course = LeaderboardStandings.Create(entries, studentId, groupOnly: false);
        Assert.Equal(4, course.CurrentRank);
        Assert.Equal(entries, course.Rows.Select(row => row.Student));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("  ")]
    public void MissingGroup_DoesNotCombineStudentsWithoutAGroup(string? group)
    {
        var studentId = Guid.NewGuid();
        LeaderboardEntryDto[] entries =
        [
            new(studentId, "А", group, 1),
            new(Guid.NewGuid(), "Б", group, 0)
        ];

        var standings = LeaderboardStandings.Create(entries, studentId, groupOnly: true);
        Assert.Null(standings.CurrentGroup);
        Assert.Empty(standings.Rows);
        Assert.Null(standings.CurrentRank);
    }
}
