namespace Platform.DataAccess.Postgress;

public sealed class AuthenticationTicketEntity
{
    public Guid Id { get; set; }
    public required string ProtectedTicket { get; set; }
    public DateTimeOffset ExpiresUtc { get; set; }
}
