using Platform.Application.Contracts;

namespace Platform.Application.Services;

public interface IUserSessionService
{
    Task<AuthenticatedUserDto?> SignInAsync(
        HttpContext httpContext,
        Guid userId,
        bool rememberMe = false,
        CancellationToken cancellationToken = default);

    Task SignOutAsync(HttpContext httpContext);
}
