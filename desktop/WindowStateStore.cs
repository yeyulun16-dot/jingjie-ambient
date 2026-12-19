using System.Text.Json;

namespace JingjieDesktop;

internal sealed class WindowStateData
{
    public int X { get; set; }
    public int Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public bool IsMaximized { get; set; }
}

internal static class WindowStateStore
{
    private const int DefaultLogicalWidth = 1380;
    private const int DefaultLogicalHeight = 860;
    private const int MinLogicalWidth = 920;
    private const int MinLogicalHeight = 620;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true
    };

    public static double GetDpiScale(Form form)
    {
        uint dpi = 0;
        if (form.IsHandleCreated)
        {
            dpi = NativeMethods.GetDpiForWindow(form.Handle);
        }
        if (dpi == 0 && form.DeviceDpi > 0)
        {
            dpi = (uint)form.DeviceDpi;
        }
        if (dpi == 0)
        {
            try
            {
                dpi = NativeMethods.GetDpiForSystem();
            }
            catch
            {
                dpi = 96;
            }
        }
        return Math.Max(1.0, dpi / 96.0);
    }

    public static Size GetScaledMinimumSize(Form form)
    {
        double scale = GetDpiScale(form);
        var work = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1440, 900);
        int minW = Math.Min((int)Math.Round(MinLogicalWidth * scale), Math.Max(640, work.Width - 32));
        int minH = Math.Min((int)Math.Round(MinLogicalHeight * scale), Math.Max(480, work.Height - 32));
        return new Size(minW, minH);
    }

    public static string ResolveDataDirectory()
    {
        var portableData = Path.Combine(AppContext.BaseDirectory, "data");
        if (CanWriteDirectory(portableData))
        {
            return portableData;
        }

        var localData = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Jingjie"
        );
        Directory.CreateDirectory(localData);
        return localData;
    }

    private static bool CanWriteDirectory(string path)
    {
        try
        {
            Directory.CreateDirectory(path);
            var probe = Path.Combine(path, ".write_test");
            File.WriteAllText(probe, "ok");
            File.Delete(probe);
            return true;
        }
        catch
        {
            return false;
        }
    }

    public static void ApplySavedBounds(Form form, string dataDir)
    {
        var filePath = Path.Combine(dataDir, "window-state.json");
        WindowStateData? saved = null;

        try
        {
            if (File.Exists(filePath))
            {
                saved = JsonSerializer.Deserialize<WindowStateData>(File.ReadAllText(filePath));
            }
        }
        catch
        {
            saved = null;
        }

        double scale = GetDpiScale(form);
        var primaryWork = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1440, 900);
        int minW = (int)Math.Round(MinLogicalWidth * scale);
        int minH = (int)Math.Round(MinLogicalHeight * scale);

        if (saved != null && saved.Width >= minW && saved.Height >= minH)
        {
            var candidate = new Rectangle(saved.X, saved.Y, saved.Width, saved.Height);
            var visibleOnAnyScreen = Screen.AllScreens.Any(s =>
            {
                var inter = Rectangle.Intersect(s.WorkingArea, candidate);
                return inter.Width >= 240 && inter.Height >= 160;
            });

            if (visibleOnAnyScreen)
            {
                form.StartPosition = FormStartPosition.Manual;
                form.Bounds = candidate;
                if (saved.IsMaximized)
                {
                    form.WindowState = FormWindowState.Maximized;
                }
                return;
            }
        }

        int margin = (int)Math.Round(48 * scale);
        int targetW = (int)Math.Round(DefaultLogicalWidth * scale);
        int targetH = (int)Math.Round(DefaultLogicalHeight * scale);
        int w = Math.Min(targetW, Math.Max(minW, primaryWork.Width - margin));
        int h = Math.Min(targetH, Math.Max(minH, primaryWork.Height - margin));
        int x = primaryWork.Left + Math.Max(0, (primaryWork.Width - w) / 2);
        int y = primaryWork.Top + Math.Max(0, (primaryWork.Height - h) / 2);

        form.StartPosition = FormStartPosition.Manual;
        form.Bounds = new Rectangle(x, y, w, h);
    }

    public static void SaveBounds(Form form, string dataDir)
    {
        try
        {
            var rect = form.WindowState == FormWindowState.Normal ? form.Bounds : form.RestoreBounds;
            if (rect.Width < 400 || rect.Height < 300)
            {
                return;
            }

            var data = new WindowStateData
            {
                X = rect.X,
                Y = rect.Y,
                Width = rect.Width,
                Height = rect.Height,
                IsMaximized = form.WindowState == FormWindowState.Maximized
            };

            Directory.CreateDirectory(dataDir);
            var filePath = Path.Combine(dataDir, "window-state.json");
            File.WriteAllText(filePath, JsonSerializer.Serialize(data, JsonOptions));
        }
        catch
        {
            // Ignore persistence errors on shutdown
        }
    }
}
