using System.Text.Json;
using System.Text.Json.Serialization;

namespace JingjieDesktop;

internal static class BridgeProtocol
{
    public const string AppVersion = "1.0.0";
    public const string PlayPauseHotkeyLabel = "Ctrl+Alt+Space";

    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static IncomingBridgeMessage? ParseIncoming(string rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson)) return null;
        try
        {
            return JsonSerializer.Deserialize<IncomingBridgeMessage>(rawJson, JsonOptions);
        }
        catch
        {
            return null;
        }
    }

    public static string Serialize<T>(T payload) => JsonSerializer.Serialize(payload, JsonOptions);
}

internal sealed class IncomingBridgeMessage
{
    public string Type { get; set; } = string.Empty;
    public bool? IsPlaying { get; set; }
    public bool? IsMuted { get; set; }
    public string? SceneName { get; set; }
    public string? ActivePresetId { get; set; }
    public bool? Enabled { get; set; }
    public bool? Snap { get; set; }
    public bool? Pinned { get; set; }
    public bool? Fade { get; set; }
    public int? X { get; set; }
    public int? Y { get; set; }
}

internal sealed record HostInitMessage(
    string Type,
    bool IsDesktop,
    bool IsMaximized,
    bool AutoStart,
    string Hotkey,
    string AppVersion
);

internal sealed record HostWindowStateMessage(
    string Type,
    bool IsMaximized
);

internal sealed record HostVisibilityMessage(
    string Type,
    bool Hidden
);

internal sealed record HostCommandMessage(
    string Type,
    string Command,
    string? PresetId = null
);

internal sealed record HostAutoStartChangedMessage(
    string Type,
    bool Enabled
);

internal sealed record AppSyncSnapshot(
    bool IsPlaying,
    bool IsMuted,
    string SceneName,
    string? ActivePresetId
);

internal sealed record HostMiniMessage(string Type, bool Enabled, bool Pinned);
