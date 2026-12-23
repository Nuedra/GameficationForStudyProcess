namespace Platform.Application.Contracts;

public sealed record GuidLoginRequest(Guid Id, bool RememberMe = false);
