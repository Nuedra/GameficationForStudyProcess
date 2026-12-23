using System.Security.Claims;
using Microsoft.AspNetCore.Components.Authorization;
using Microsoft.AspNetCore.Components.Server;

namespace Platform.Application.Authentication;

public sealed class SessionAuthenticationStateProvider : RevalidatingServerAuthenticationStateProvider
{
    private readonly DatabaseAuthenticationTicketStore _tickets;
    private string? _ticketKey;

    public SessionAuthenticationStateProvider(ILoggerFactory loggerFactory, DatabaseAuthenticationTicketStore tickets)
        : base(loggerFactory)
    {
        _tickets = tickets;
        AuthenticationStateChanged += TrackTicket;
        _tickets.TicketRemoved += OnTicketRemoved;
    }

    private void TrackTicket(Task<AuthenticationState> state)
    {
        _ticketKey = state.IsCompletedSuccessfully
            ? state.Result.User.FindFirstValue(PlatformClaimTypes.TicketKey)
            : null;
    }

    private void OnTicketRemoved(string key)
    {
        if (_ticketKey == key)
            SetAuthenticationState(Task.FromResult(new AuthenticationState(new ClaimsPrincipal(new ClaimsIdentity()))));
    }

    // Also cover expiry and logout handled by a different server instance.
    protected override TimeSpan RevalidationInterval => TimeSpan.FromMinutes(1);

    protected override async Task<bool> ValidateAuthenticationStateAsync(
        AuthenticationState authenticationState, CancellationToken cancellationToken)
    {
        var user = authenticationState.User;
        var key = user.FindFirstValue(PlatformClaimTypes.TicketKey);
        if (key == null) return false;

        var ticket = await _tickets.RetrieveAsync(key);
        return ticket != null && user.FindFirstValue(PlatformClaimTypes.SessionId) ==
            ticket.Principal.FindFirstValue(PlatformClaimTypes.SessionId);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _tickets.TicketRemoved -= OnTicketRemoved;
            AuthenticationStateChanged -= TrackTicket;
        }
        base.Dispose(disposing);
    }
}
