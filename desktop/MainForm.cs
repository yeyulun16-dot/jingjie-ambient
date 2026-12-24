using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace JingjieDesktop;

internal sealed class MainForm : Form
{
    private const string VirtualHostName = "app.jingjie.local";
    private const int HotkeyTogglePlayId = 0x5A01;
    private const int HotkeyToggleMuteId = 0x5A02;
    private static readonly Color ObsidianBg = Color.FromArgb(11, 12, 14); // #0B0C0E

    private readonly bool _startInTray;
    private readonly string? _devUrl;
    private readonly string _dataDir;
    private readonly Icon _appIcon;
    private readonly WebView2 _webView;
    private readonly TrayManager _tray;

    private bool _mini;
    private bool _restoreMaximized;
    private Rectangle _normalBounds;
    private Point? _miniLocation;
    private bool _miniPinned = true;
    private bool _miniSnap = true;
    private bool _miniFade = true;
    private bool _locked;
    private bool _suspended;
    private bool _registeredSession;
    private long _lastInteraction;
    private readonly System.Windows.Forms.Timer _fadeTimer = new() { Interval = 150 };
    private bool _allowFirstShow;
    private bool _webViewInitStarted;
    private bool _webViewReady;
    private bool _webAppReady;
    private bool _hotkeysRegistered;
    private bool _isBackgroundHidden;
    private bool _isQuitting;
    private bool _lastReportedMaximized;
    private bool _wasMaximizedBeforeMinimize;

    public MainForm(bool startInTray, string? devUrl)
    {
        _startInTray = startInTray;
        _devUrl = devUrl;
        _dataDir = WindowStateStore.ResolveDataDirectory();
        _appIcon = LoadEmbeddedIcon();

        Text = "静界 · Lumina Ambient";
        Icon = _appIcon;
        BackColor = ObsidianBg;
        MinimumSize = WindowStateStore.GetScaledMinimumSize(this);
        DoubleBuffered = true;
        KeyPreview = false;

        WindowStateStore.ApplySavedBounds(this, _dataDir);
        _lastReportedMaximized = WindowState == FormWindowState.Maximized;
        _wasMaximizedBeforeMinimize = _lastReportedMaximized;
        UpdateClientTopGripPadding();

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = ObsidianBg,
            BackColor = ObsidianBg
        };
        Controls.Add(_webView);
        _fadeTimer.Tick += (_, _) => UpdateMiniOpacity();

        _tray = new TrayManager(_appIcon, AutoStartManager.IsEnabled());
        _tray.ShowOrHideRequested += ToggleWindowVisibilityFromTray;
        _tray.RestoreRequested += ShowAndActivate;
        _tray.TogglePlayRequested += () => SendHostCommand("togglePlay");
        _tray.ToggleMuteRequested += () => SendHostCommand("toggleMute");
        _tray.SelectPresetRequested += presetId => SendHostCommand("selectPreset", presetId);
        _tray.AutoStartToggled += HandleSetAutoStart;
        _tray.QuitRequested += QuitApplication;

        if (_startInTray)
        {
            _isBackgroundHidden = true;
            ShowInTaskbar = false;
            _tray.UpdateWindowVisibility(false);
        }
        else
        {
            _isBackgroundHidden = false;
            _allowFirstShow = true;
            _tray.UpdateWindowVisibility(true);
        }
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.Style |= NativeMethods.WS_CAPTION
                        | NativeMethods.WS_THICKFRAME
                        | NativeMethods.WS_MINIMIZEBOX
                        | NativeMethods.WS_MAXIMIZEBOX
                        | NativeMethods.WS_SYSMENU;
            return cp;
        }
    }

    protected override void SetVisibleCore(bool value)
    {
        if (!_allowFirstShow && _startInTray)
        {
            if (!IsHandleCreated)
            {
                CreateHandle();
            }
            base.SetVisibleCore(false);
            return;
        }
        base.SetVisibleCore(value);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);

        NativeMethods.ApplyWin11DarkChrome(Handle, WindowState != FormWindowState.Maximized);
        RegisterGlobalHotkeys();
        _registeredSession = NativeMethods.WTSRegisterSessionNotification(Handle, 0);

        if (!_webViewInitStarted)
        {
            _webViewInitStarted = true;
            _ = InitializeWebViewAsync();
        }
    }

    protected override void OnHandleDestroyed(EventArgs e)
    {
        if (_registeredSession) NativeMethods.WTSUnRegisterSessionNotification(Handle);
        UnregisterGlobalHotkeys();
        base.OnHandleDestroyed(e);
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        SyncVisibilityState(forceSend: true);
    }

    protected override void OnVisibleChanged(EventArgs e)
    {
        base.OnVisibleChanged(e);
        if (!IsHandleCreated) return;
        _tray.UpdateWindowVisibility(Visible && WindowState != FormWindowState.Minimized);
        SyncVisibilityState();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        if (!IsHandleCreated) return;

        bool isMaximized = WindowState == FormWindowState.Maximized;
        bool isMinimized = WindowState == FormWindowState.Minimized;

        if (!isMinimized)
        {
            _wasMaximizedBeforeMinimize = isMaximized;
        }

        if (isMaximized != _lastReportedMaximized)
        {
            _lastReportedMaximized = isMaximized;
            NativeMethods.UpdateCornerPreference(Handle, !isMaximized);
            UpdateClientTopGripPadding();
            SendHostMessage(new HostWindowStateMessage("host:windowState", isMaximized));
        }

        _tray.UpdateWindowVisibility(Visible && !isMinimized);
        SyncVisibilityState();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!_isQuitting && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            HideToTray();
            return;
        }

        if (!_mini) WindowStateStore.SaveBounds(this, _dataDir);
        base.OnFormClosing(e);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _fadeTimer.Dispose();
            UnregisterGlobalHotkeys();
            _tray.Dispose();
            _webView.Dispose();
            _appIcon.Dispose();
        }
        base.Dispose(disposing);
    }

    protected override void WndProc(ref Message m)
    {
        switch (m.Msg)
        {
            case NativeMethods.WM_WTSSESSION_CHANGE:
                // WTS_SESSION_LOCK / WTS_SESSION_UNLOCK for this session only.
                if (m.WParam.ToInt32() is 7 or 8)
                {
                    _locked = m.WParam.ToInt32() == 7;
                    ReportPresence();
                }
                break;
            case NativeMethods.WM_POWERBROADCAST:
                // Suspend, resume critical, resume from suspend, automatic resume.
                if (m.WParam.ToInt32() is 4 or 6 or 7 or 18)
                {
                    _suspended = m.WParam.ToInt32() == 4;
                    ReportPresence();
                }
                break;
            case NativeMethods.WM_EXITSIZEMOVE when _mini:
                FinishMiniMove();
                break;
            case NativeMethods.WM_NCCALCSIZE when m.WParam != IntPtr.Zero:
                HandleNcCalcSize(ref m);
                return;

            case 0x0112 when _mini && (m.WParam.ToInt64() & 0xfff0) == 0xf030: // SC_MAXIMIZE
                return;

            case NativeMethods.WM_NCHITTEST:
                base.WndProc(ref m);
                if (!_mini && m.Result == (IntPtr)NativeMethods.HTCLIENT && WindowState == FormWindowState.Normal)
                {
                    int hit = HitTestResizeBorder(m.LParam);
                    if (hit != NativeMethods.HTCLIENT)
                    {
                        m.Result = (IntPtr)hit;
                    }
                }
                return;

            case NativeMethods.WM_HOTKEY:
                int id = m.WParam.ToInt32();
                if (id == HotkeyTogglePlayId)
                {
                    SendHostCommand("togglePlay");
                    return;
                }
                if (id == HotkeyToggleMuteId)
                {
                    SendHostCommand("toggleMute");
                    return;
                }
                break;
        }

        base.WndProc(ref m);
    }

    private void HandleNcCalcSize(ref Message m)
    {
        var nccsp = Marshal.PtrToStructure<NativeMethods.NCCALCSIZE_PARAMS>(m.LParam);

        if (NativeMethods.IsZoomed(Handle))
        {
            var hMonitor = NativeMethods.MonitorFromWindow(Handle, NativeMethods.MONITOR_DEFAULTTONEAREST);
            var mi = new NativeMethods.MONITORINFO { cbSize = Marshal.SizeOf<NativeMethods.MONITORINFO>() };
            if (hMonitor != IntPtr.Zero && NativeMethods.GetMonitorInfo(hMonitor, ref mi))
            {
                nccsp.rgrc0 = mi.rcWork;
                // Keep 1px bottom escape if taskbar is set to auto-hide (rcWork == rcMonitor)
                if (mi.rcWork.Left == mi.rcMonitor.Left &&
                    mi.rcWork.Top == mi.rcMonitor.Top &&
                    mi.rcWork.Right == mi.rcMonitor.Right &&
                    mi.rcWork.Bottom == mi.rcMonitor.Bottom)
                {
                    nccsp.rgrc0.Bottom -= 1;
                }
            }
            else
            {
                var (fx, fy) = NativeMethods.GetResizeFrameThickness(Handle);
                nccsp.rgrc0.Left += fx;
                nccsp.rgrc0.Top += fy;
                nccsp.rgrc0.Right -= fx;
                nccsp.rgrc0.Bottom -= fy;
            }
        }
        else
        {
            // Preserve Win11 invisible exterior shadow resize border on Left/Right/Bottom
            // while eliminating the native white titlebar at Top.
            var (fx, fy) = NativeMethods.GetResizeFrameThickness(Handle);
            nccsp.rgrc0.Left += fx;
            nccsp.rgrc0.Right -= fx;
            nccsp.rgrc0.Bottom -= fy;
        }

        Marshal.StructureToPtr(nccsp, m.LParam, fDeleteOld: false);
        m.Result = IntPtr.Zero;
    }

    private int HitTestResizeBorder(IntPtr lParam)
    {
        int raw = unchecked((int)(long)lParam);
        int screenX = (short)(raw & 0xFFFF);
        int screenY = (short)((raw >> 16) & 0xFFFF);
        var pt = PointToClient(new Point(screenX, screenY));

        int grip = Math.Max(6, (int)Math.Round(6 * (DeviceDpi / 96.0)));
        int corner = grip * 2;
        int w = ClientSize.Width;
        int h = ClientSize.Height;

        bool top = pt.Y <= grip;
        bool bottom = pt.Y >= h - grip;
        bool left = pt.X <= grip;
        bool right = pt.X >= w - grip;

        if (top && pt.X <= corner) return NativeMethods.HTTOPLEFT;
        if (top && pt.X >= w - corner) return NativeMethods.HTTOPRIGHT;
        if (bottom && pt.X <= corner) return NativeMethods.HTBOTTOMLEFT;
        if (bottom && pt.X >= w - corner) return NativeMethods.HTBOTTOMRIGHT;
        if (top) return NativeMethods.HTTOP;
        if (left) return NativeMethods.HTLEFT;
        if (right) return NativeMethods.HTRIGHT;
        if (bottom) return NativeMethods.HTBOTTOM;

        return NativeMethods.HTCLIENT;
    }

    private void UpdateClientTopGripPadding()
    {
        if (_mini || WindowState == FormWindowState.Maximized)
        {
            Padding = Padding.Empty;
        }
        else
        {
            int topGrip = Math.Max(2, (int)Math.Round(3 * (DeviceDpi / 96.0)));
            Padding = new Padding(0, topGrip, 0, 0);
        }
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            var userDataDir = Path.Combine(_dataDir, "webview2");
            Directory.CreateDirectory(userDataDir);

            var options = new CoreWebView2EnvironmentOptions
            {
                AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-features=msSmartScreenProtection,Translate,MediaRouter"
            };

            var env = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: userDataDir,
                options: options
            );

            await _webView.EnsureCoreWebView2Async(env);
            var core = _webView.CoreWebView2;

            var settings = core.Settings;
            settings.AreDefaultContextMenusEnabled = false;
            settings.IsStatusBarEnabled = false;
            settings.IsZoomControlEnabled = false;
            settings.IsPinchZoomEnabled = false;
            settings.IsGeneralAutofillEnabled = false;
            settings.IsPasswordAutosaveEnabled = false;
            settings.IsSwipeNavigationEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.IsBuiltInErrorPageEnabled = true;
#if DEBUG
            settings.AreDevToolsEnabled = true;
#else
            settings.AreDevToolsEnabled = !string.IsNullOrWhiteSpace(_devUrl);
#endif

            core.WebMessageReceived += OnWebMessageReceived;
            core.NewWindowRequested += (_, args) => args.Handled = true;

            _webViewReady = true;

            _isBackgroundHidden = IsHandleCreated ? ComputeIsBackgroundHidden() : _startInTray;
            core.MemoryUsageTargetLevel = _isBackgroundHidden
                ? CoreWebView2MemoryUsageTargetLevel.Low
                : CoreWebView2MemoryUsageTargetLevel.Normal;

            if (!string.IsNullOrWhiteSpace(_devUrl))
            {
                core.Navigate(_devUrl);
                return;
            }

            var distPath = ResolveDistDirectory();
            if (distPath != null)
            {
                core.SetVirtualHostNameToFolderMapping(
                    VirtualHostName,
                    distPath,
                    CoreWebView2HostResourceAccessKind.Allow
                );
                core.Navigate($"https://{VirtualHostName}/index.html");
            }
            else
            {
                core.NavigateToString(BuildMissingDistHtml());
            }
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(
                "未检测到 Microsoft Edge WebView2 Runtime，请安装后重新启动「静界」。",
                "静界",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning
            );
            QuitApplication();
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"初始化桌面视图失败：{ex.Message}",
                "静界",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error
            );
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        var msg = BridgeProtocol.ParseIncoming(e.WebMessageAsJson);
        if (msg == null || string.IsNullOrWhiteSpace(msg.Type)) return;

        switch (msg.Type)
        {
            case "app:ready":
                _webAppReady = true;
                SendHostMessage(new HostInitMessage(
                    Type: "host:init",
                    IsDesktop: true,
                    IsMaximized: WindowState == FormWindowState.Maximized,
                    AutoStart: AutoStartManager.IsEnabled(),
                    Hotkey: BridgeProtocol.PlayPauseHotkeyLabel,
                    AppVersion: BridgeProtocol.AppVersion
                ));
                ReportMiniState();
                ReportPresence();
                SyncVisibilityState(forceSend: true);
                break;

            case "win:mini":
                if (msg.Enabled.HasValue) SetMiniMode(msg.Enabled.Value);
                break;

            case "win:miniOptions":
                _miniSnap = msg.Snap ?? _miniSnap;
                _miniFade = msg.Fade ?? _miniFade;
                _miniPinned = msg.Pinned ?? _miniPinned;
                if (!_mini) _miniLocation = msg.X is int x && msg.Y is int y ? new Point(x, y) : null;
                if (_mini) TopMost = _miniPinned;
                ResetMiniOpacity();
                break;

            case "win:minimize":
                WindowState = FormWindowState.Minimized;
                break;

            case "win:toggleMaximize":
                ToggleMaximize();
                break;

            case "win:close":
                HideToTray();
                break;

            case "win:quit":
                QuitApplication();
                break;

            case "win:startDrag":
                BeginNativeDrag();
                break;

            case "app:setAutoStart":
                if (msg.Enabled.HasValue)
                {
                    HandleSetAutoStart(msg.Enabled.Value);
                }
                break;

            case "app:stateSync":
                var snapshot = new AppSyncSnapshot(
                    IsPlaying: msg.IsPlaying ?? false,
                    IsMuted: msg.IsMuted ?? false,
                    SceneName: msg.SceneName ?? string.Empty,
                    ActivePresetId: msg.ActivePresetId
                );
                _tray.UpdatePlaybackState(snapshot);
                break;
        }
    }

    private void ReportPresence() => SendHostMessage(new {
        type = "host:presence", away = _locked || _suspended, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
    });

    private void FinishMiniMove()
    {
        if (WindowState != FormWindowState.Normal) return;
        var area = Screen.FromRectangle(Bounds).WorkingArea;
        var point = KeepOnScreen(Location, Size, area);
        if (_miniSnap)
        {
            int distance = (int)Math.Round(20 * WindowStateStore.GetDpiScale(this));
            if (point.X - area.Left <= distance) point.X = area.Left;
            else if (area.Right - Width - point.X <= distance) point.X = area.Right - Width;
            if (point.Y - area.Top <= distance) point.Y = area.Top;
            else if (area.Bottom - Height - point.Y <= distance) point.Y = area.Bottom - Height;
        }
        Location = point;
        _miniLocation = point;
        SendHostMessage(new { type = "host:position", x = point.X, y = point.Y });
        ResetMiniOpacity();
    }

    private void ResetMiniOpacity()
    {
        _lastInteraction = Environment.TickCount64;
        _fadeTimer.Enabled = _mini && _miniFade && !_isBackgroundHidden;
        if (_mini) Opacity = .96;
    }

    private void UpdateMiniOpacity()
    {
        if (!_mini) return;
        var nearby = Rectangle.Inflate(Bounds, 14, 14);
        long now = Environment.TickCount64;
        if (nearby.Contains(Cursor.Position)) _lastInteraction = now;
        double target = now - _lastInteraction < 3000 ? .96 : .56;
        if (Math.Abs(Opacity - target) > .005)
            Opacity = Math.Max(target, Opacity - .10);
    }

    private void ReportMiniState() =>
        SendHostMessage(new HostMiniMessage("host:mini", _mini, _miniPinned));

    private void SetMiniMode(bool enabled)
    {
        if (enabled == _mini) return;
        if (enabled)
        {
            WindowStateStore.SaveBounds(this, _dataDir);
            _restoreMaximized = WindowState == FormWindowState.Maximized;
            _normalBounds = _restoreMaximized ? RestoreBounds : Bounds;
            var area = Screen.FromControl(this).WorkingArea;
            double scale = WindowStateStore.GetDpiScale(this);
            _mini = true;
            WindowState = FormWindowState.Normal;
            MinimumSize = Size.Empty;
            var size = new Size((int)Math.Round(372 * scale), (int)Math.Round(148 * scale));
            var position = _miniLocation ?? new Point(area.Right - size.Width - 24, area.Bottom - size.Height - 24);
            area = Screen.FromRectangle(new Rectangle(position, size)).WorkingArea;
            Bounds = new Rectangle(KeepOnScreen(position, size, area), size);
            MaximumSize = MinimumSize = size;
            TopMost = _miniPinned;
            UpdateClientTopGripPadding();
            NativeMethods.UpdateCornerPreference(Handle, WindowState != FormWindowState.Maximized);
            ResetMiniOpacity();
        }
        else
        {
            _miniLocation = Location;
            _mini = false;
            _fadeTimer.Stop();
            TopMost = false;
            Opacity = 1;
            MaximumSize = Size.Empty;
            MinimumSize = WindowStateStore.GetScaledMinimumSize(this);
            var work = Screen.FromRectangle(_normalBounds).WorkingArea;
            _normalBounds.Location = KeepOnScreen(_normalBounds.Location, _normalBounds.Size, work);
            Bounds = _normalBounds;
            if (_restoreMaximized) WindowState = FormWindowState.Maximized;
            UpdateClientTopGripPadding();
            NativeMethods.UpdateCornerPreference(Handle, WindowState != FormWindowState.Maximized);
        }
        ReportMiniState();
    }

    private static Point KeepOnScreen(Point point, Size size, Rectangle area) => new(
        Math.Clamp(point.X, area.Left, Math.Max(area.Left, area.Right - size.Width)),
        Math.Clamp(point.Y, area.Top, Math.Max(area.Top, area.Bottom - size.Height)));

    private void ToggleMaximize()
    {
        if (_mini) return;
        WindowState = WindowState == FormWindowState.Maximized
            ? FormWindowState.Normal
            : FormWindowState.Maximized;
    }

    private void BeginNativeDrag()
    {
        if ((Control.MouseButtons & MouseButtons.Left) == 0)
        {
            return;
        }
        NativeMethods.ReleaseCapture();
        NativeMethods.SendMessage(
            Handle,
            NativeMethods.WM_NCLBUTTONDOWN,
            (IntPtr)NativeMethods.HTCAPTION,
            IntPtr.Zero
        );
    }

    private void HandleSetAutoStart(bool enabled)
    {
        bool actual = AutoStartManager.SetEnabled(enabled);
        _tray.UpdateAutoStart(actual);
        SendHostMessage(new HostAutoStartChangedMessage("host:autoStartChanged", actual));
    }

    private void ToggleWindowVisibilityFromTray()
    {
        if (Visible && WindowState != FormWindowState.Minimized)
        {
            HideToTray();
        }
        else
        {
            ShowAndActivate();
        }
    }

    public void HideToTray()
    {
        if (!_mini) WindowStateStore.SaveBounds(this, _dataDir);
        ShowInTaskbar = false;
        Hide();
        _tray.UpdateWindowVisibility(false);
        SetBackgroundHidden(true);
        _tray.ShowMinimizeHintOnce();
        NativeMethods.TrimWorkingSet();
    }

    public void ShowAndActivate()
    {
        _allowFirstShow = true;
        ShowInTaskbar = true;

        if (!Visible)
        {
            Show();
        }

        if (WindowState == FormWindowState.Minimized)
        {
            WindowState = _wasMaximizedBeforeMinimize
                ? FormWindowState.Maximized
                : FormWindowState.Normal;
        }

        NativeMethods.ApplyWin11DarkChrome(Handle, WindowState != FormWindowState.Maximized);
        UpdateClientTopGripPadding();
        _tray.UpdateWindowVisibility(true);
        SyncVisibilityState(forceSend: true);

        BringToFront();
        Activate();
        if (Form.ActiveForm != this)
        {
            bool prevTopMost = TopMost;
            TopMost = true;
            TopMost = prevTopMost;
            Activate();
        }
    }

    public void QuitApplication()
    {
        if (_isQuitting) return;
        _isQuitting = true;
        if (!_mini) WindowStateStore.SaveBounds(this, _dataDir);
        UnregisterGlobalHotkeys();
        _tray.Dispose();
        Close();
        Application.Exit();
    }

    private bool ComputeIsBackgroundHidden() =>
        !Visible || WindowState == FormWindowState.Minimized;

    private void SyncVisibilityState(bool forceSend = false)
    {
        if (!IsHandleCreated) return;
        bool shouldBeHidden = ComputeIsBackgroundHidden();
        if (forceSend || shouldBeHidden != _isBackgroundHidden)
        {
            SetBackgroundHidden(shouldBeHidden);
        }
    }

    private void SetBackgroundHidden(bool hidden)
    {
        _isBackgroundHidden = hidden;
        if (_mini) ResetMiniOpacity();

        if (_webViewReady && _webView.CoreWebView2 != null)
        {
            try
            {
                // Lower WebView2 memory target without TrySuspendAsync so Web Audio continues seamlessly
                _webView.CoreWebView2.MemoryUsageTargetLevel = hidden
                    ? CoreWebView2MemoryUsageTargetLevel.Low
                    : CoreWebView2MemoryUsageTargetLevel.Normal;
            }
            catch
            {
                // Ignore transient WebView2 state errors
            }
        }

        SendHostMessage(new HostVisibilityMessage("host:visibility", hidden));
    }

    private void SendHostCommand(string command, string? presetId = null)
    {
        SendHostMessage(new HostCommandMessage("host:command", command, presetId));
    }

    private void SendHostMessage<T>(T payload)
    {
        if (!_webViewReady || !_webAppReady || _webView.CoreWebView2 == null) return;
        try
        {
            var json = BridgeProtocol.Serialize(payload);
            _webView.CoreWebView2.PostWebMessageAsJson(json);
        }
        catch
        {
            // Ignore if WebView2 is tearing down
        }
    }

    private void RegisterGlobalHotkeys()
    {
        if (_hotkeysRegistered || !IsHandleCreated) return;
        uint mods = NativeMethods.MOD_CONTROL | NativeMethods.MOD_ALT | NativeMethods.MOD_NOREPEAT;
        NativeMethods.RegisterHotKey(Handle, HotkeyTogglePlayId, mods, NativeMethods.VK_SPACE);
        NativeMethods.RegisterHotKey(Handle, HotkeyToggleMuteId, mods, NativeMethods.VK_M);
        _hotkeysRegistered = true;
    }

    private void UnregisterGlobalHotkeys()
    {
        if (!_hotkeysRegistered || !IsHandleCreated) return;
        NativeMethods.UnregisterHotKey(Handle, HotkeyTogglePlayId);
        NativeMethods.UnregisterHotKey(Handle, HotkeyToggleMuteId);
        _hotkeysRegistered = false;
    }

    private static string? ResolveDistDirectory()
    {
        var baseDir = AppContext.BaseDirectory;
        var adjacent = Path.Combine(baseDir, "dist");
        if (File.Exists(Path.Combine(adjacent, "index.html")))
        {
            return adjacent;
        }

        // Walk up parent directories for dev runs from desktop\bin\...
        var dir = new DirectoryInfo(baseDir);
        for (int depth = 0; depth < 6 && dir != null; depth++)
        {
            var candidate = Path.Combine(dir.FullName, "dist");
            if (File.Exists(Path.Combine(candidate, "index.html")))
            {
                return candidate;
            }
            dir = dir.Parent;
        }

        return null;
    }

    private static Icon LoadEmbeddedIcon()
    {
        try
        {
            var asm = Assembly.GetExecutingAssembly();
            using var stream = asm.GetManifestResourceStream("JingjieDesktop.Assets.app.ico");
            if (stream != null)
            {
                return new Icon(stream);
            }
        }
        catch
        {
            // Fall back below
        }

        try
        {
            var exePath = Environment.ProcessPath;
            if (!string.IsNullOrWhiteSpace(exePath))
            {
                var extracted = Icon.ExtractAssociatedIcon(exePath);
                if (extracted != null) return extracted;
            }
        }
        catch
        {
            // Fall back below
        }

        return (Icon)SystemIcons.Application.Clone();
    }

    private static string BuildMissingDistHtml()
    {
        return """
        <!doctype html>
        <html lang="zh-CN">
        <head><meta charset="utf-8"><title>静界</title>
        <style>
          body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
               background:#0B0C0E;color:#E6E2D8;font-family:"Microsoft YaHei UI",sans-serif;text-align:center;}
          .box{max-width:440px;padding:32px;border:1px solid #23262E;border-radius:12px;background:#131518;}
          h1{margin:0 0 12px;font-size:20px;font-weight:500;color:#DFBE8F;letter-spacing:0.12em;}
          p{margin:0;font-size:13px;line-height:1.7;color:#9CA0AA;}
          code{color:#E6E2D8;background:#1B1E24;padding:2px 6px;border-radius:4px;}
        </style></head>
        <body><div class="box">
          <h1>静 界</h1>
          <p>未找到前端构建资源目录 <code>dist/index.html</code>。<br>请先运行 <code>scripts\build-desktop.ps1</code> 构建便携版。</p>
        </div></body></html>
        """;
    }
}
