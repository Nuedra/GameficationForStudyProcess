using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Platform.DataAccess.Postgress;

namespace Platform.Application.Authentication;

public sealed class DatabaseAuthenticationTicketStore(
    IServiceScopeFactory scopes,
    IDataProtectionProvider protection,
    TimeProvider clock) : ITicketStore
{
    internal event Action<string>? TicketRemoved;

    private readonly TicketDataFormat _format = new(
        protection.CreateProtector("Platform.Authentication.ServerTicket.v1"));

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AchievementDbContext>();
        var now = clock.GetUtcNow();
        if (db.Database.IsRelational())
            await db.AuthenticationTickets.Where(t => t.ExpiresUtc <= now).ExecuteDeleteAsync();

        var id = Guid.NewGuid();
        var key = id.ToString("N");
        db.AuthenticationTickets.Add(new AuthenticationTicketEntity
        {
            Id = id,
            ProtectedTicket = _format.Protect(ticket, key),
            ExpiresUtc = Expiration(ticket)
        });
        await db.SaveChangesAsync();
        return key;
    }

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        if (!Guid.TryParseExact(key, "N", out var id))
            return null;

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AchievementDbContext>();
        var now = clock.GetUtcNow();
        var data = await db.AuthenticationTickets
            .Where(t => t.Id == id && t.ExpiresUtc > now)
            .Select(t => t.ProtectedTicket)
            .SingleOrDefaultAsync();
        var ticket = data == null ? null : _format.Unprotect(data, key);
        if (ticket?.Properties.ExpiresUtc is not { } expiry || expiry <= now)
            return null;

        if (ticket.Principal.Identity is ClaimsIdentity identity && !identity.HasClaim(PlatformClaimTypes.TicketKey, key))
            identity.AddClaim(new Claim(PlatformClaimTypes.TicketKey, key));
        return ticket;
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket) => UpdateAsync(key, ticket);

    public async Task RemoveAsync(string key)
    {
        await UpdateAsync(key, null);
        TicketRemoved?.Invoke(key);
    }

    private async Task UpdateAsync(string key, AuthenticationTicket? ticket)
    {
        if (!Guid.TryParseExact(key, "N", out var id))
            return;

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AchievementDbContext>();
        var row = await db.AuthenticationTickets.FindAsync(id);
        if (row == null)
            return;

        if (ticket == null || row.ExpiresUtc <= clock.GetUtcNow())
        {
            db.AuthenticationTickets.Remove(row);
        }
        else
        {
            row.ProtectedTicket = _format.Protect(ticket, key);
            row.ExpiresUtc = Expiration(ticket);
        }

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            // A concurrent logout or expiry cleanup already removed the ticket.
        }
    }

    private static DateTimeOffset Expiration(AuthenticationTicket ticket) =>
        ticket.Properties.ExpiresUtc ?? throw new InvalidOperationException("Session expiration is required.");
}
