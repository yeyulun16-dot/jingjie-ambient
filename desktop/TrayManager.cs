using System.Drawing.Drawing2D;

namespace JingjieDesktop;

internal sealed class TrayManager : IDisposable
{
    private static readonly (string Id, string Label)[] CuratedScenes =
    {
        ("rainy-study", "深夜雨窗"),
        ("fireside-night", "炉火冬夜"),
        ("ocean-breeze", "海边放空"),
        ("cozy-cafe", "深夜咖啡馆"),
        ("deep-focus", "深度心流"),
        ("night-train", "夜行列车"),
        ("starry-sleep", "星空入眠"),
        ("morning-forest", "晨雾林语"),
        ("summer-courtyard", "夏夜庭院"),
        ("midnight-flight", "万米巡航")
    };

    private readonly NotifyIcon _notifyIcon;
    private readonly ContextMenuStrip _menu;
    private readonly ToolStripMenuItem _toggleWindowItem;
    private readonly ToolStripMenuItem _playPauseItem;
    private readonly ToolStripMenuItem _muteItem;
    private readonly ToolStripMenuItem _scenesMenuItem;
    private readonly Dictionary<string, ToolStripMenuItem> _sceneItems = new(StringComparer.Ordinal);
    private readonly ToolStripMenuItem _autoStartItem;
    private readonly Icon _trayIcon;
    private readonly Font _menuFont;
    private readonly Font _menuBoldFont;
    private bool _balloonShown;
    private bool _disposed;

    public event Action? ShowOrHideRequested;
    public event Action? RestoreRequested;
    public event Action? TogglePlayRequested;
    public event Action? ToggleMuteRequested;
    public event Action<string>? SelectPresetRequested;
    public event Action<bool>? AutoStartToggled;
    public event Action? QuitRequested;

    public TrayManager(Icon sharedIcon, bool initialAutoStart)
    {
        _trayIcon = (Icon)sharedIcon.Clone();
        _menuFont = new Font("Microsoft YaHei UI", 9.25f, FontStyle.Regular, GraphicsUnit.Point);
        _menuBoldFont = new Font("Microsoft YaHei UI", 9.25f, FontStyle.Bold, GraphicsUnit.Point);

        _menu = new ContextMenuStrip
        {
            ShowImageMargin = true,
            ShowCheckMargin = false,
            AutoSize = true,
            BackColor = DarkObsidianColorTable.MenuBackground,
            ForeColor = DarkObsidianColorTable.TextPrimary,
            Font = _menuFont,
            Padding = new Padding(2, 4, 2, 4),
            Renderer = new DarkObsidianMenuRenderer()
        };

        _toggleWindowItem = CreateMenuItem("显示 静界", isPrimary: true);
        _toggleWindowItem.Click += (_, _) => ShowOrHideRequested?.Invoke();

        _playPauseItem = CreateMenuItem("播放 / 暂停  (Ctrl+Alt+Space)");
        _playPauseItem.Click += (_, _) => TogglePlayRequested?.Invoke();

        _muteItem = CreateMenuItem("静音 / 取消静音  (Ctrl+Alt+M)");
        _muteItem.Click += (_, _) => ToggleMuteRequested?.Invoke();

        _scenesMenuItem = CreateMenuItem("快速切换场景");
        if (_scenesMenuItem.DropDown is ToolStripDropDownMenu dropDown)
        {
            dropDown.ShowImageMargin = true;
            dropDown.ShowCheckMargin = false;
            dropDown.BackColor = DarkObsidianColorTable.MenuBackground;
            dropDown.ForeColor = DarkObsidianColorTable.TextPrimary;
            dropDown.Padding = new Padding(2, 4, 2, 4);
            dropDown.Renderer = _menu.Renderer;
        }

        foreach (var (id, label) in CuratedScenes)
        {
            var sceneItem = CreateMenuItem(label);
            sceneItem.Tag = id;
            sceneItem.Click += (_, _) => SelectPresetRequested?.Invoke(id);
            _scenesMenuItem.DropDownItems.Add(sceneItem);
            _sceneItems[id] = sceneItem;
        }

        _autoStartItem = CreateMenuItem("开机自动启动");
        _autoStartItem.Checked = initialAutoStart;
        _autoStartItem.Click += (_, _) => AutoStartToggled?.Invoke(!_autoStartItem.Checked);

        var quitItem = CreateMenuItem("退出静界");
        quitItem.Click += (_, _) => QuitRequested?.Invoke();

        _menu.Items.AddRange(new ToolStripItem[]
        {
            _toggleWindowItem,
            new ToolStripSeparator(),
            _playPauseItem,
            _muteItem,
            _scenesMenuItem,
            new ToolStripSeparator(),
            _autoStartItem,
            quitItem
        });

        _notifyIcon = new NotifyIcon
        {
            Icon = _trayIcon,
            Text = "静界 · 环境音调音台",
            ContextMenuStrip = _menu,
            Visible = true
        };

        _notifyIcon.MouseClick += (_, e) =>
        {
            if (e.Button == MouseButtons.Left)
            {
                RestoreRequested?.Invoke();
            }
        };

        _notifyIcon.DoubleClick += (_, _) => RestoreRequested?.Invoke();
    }

    private ToolStripMenuItem CreateMenuItem(string text, bool isPrimary = false)
    {
        return new ToolStripMenuItem(text)
        {
            ForeColor = isPrimary ? DarkObsidianColorTable.TextHighlight : DarkObsidianColorTable.TextPrimary,
            Font = isPrimary ? _menuBoldFont : _menuFont,
            Padding = new Padding(4, 4, 8, 4)
        };
    }

    public void UpdateWindowVisibility(bool windowVisible)
    {
        if (_disposed) return;
        _toggleWindowItem.Text = windowVisible ? "隐藏至托盘" : "显示 静界";
    }

    public void UpdateAutoStart(bool enabled)
    {
        if (_disposed) return;
        _autoStartItem.Checked = enabled;
    }

    public void UpdatePlaybackState(AppSyncSnapshot state)
    {
        if (_disposed) return;

        _playPauseItem.Text = state.IsPlaying
            ? "暂停  (Ctrl+Alt+Space)"
            : "播放  (Ctrl+Alt+Space)";

        _muteItem.Text = state.IsMuted
            ? "取消静音  (Ctrl+Alt+M)"
            : "静音  (Ctrl+Alt+M)";

        foreach (var kv in _sceneItems)
        {
            kv.Value.Checked = string.Equals(kv.Key, state.ActivePresetId, StringComparison.Ordinal);
        }

        string status = state.IsMuted
            ? "已静音"
            : state.IsPlaying ? "播放中" : "已暂停";

        string scene = string.IsNullOrWhiteSpace(state.SceneName) ? "自定义声景" : state.SceneName.Trim();
        string tooltip = $"静界 · {scene} ({status})";
        if (tooltip.Length > 63)
        {
            tooltip = tooltip[..62] + "…";
        }
        _notifyIcon.Text = tooltip;
    }

    public void ShowMinimizeHintOnce()
    {
        if (_disposed || _balloonShown) return;
        _balloonShown = true;
        _notifyIcon.ShowBalloonTip(
            2600,
            "静界 已最小化到托盘",
            "环境音继续播放，画面渲染已暂停以节省功耗。按 Ctrl+Alt+Space 可随时播放/暂停。",
            ToolTipIcon.None
        );
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
        _menu.Dispose();
        _trayIcon.Dispose();
        _menuFont.Dispose();
        _menuBoldFont.Dispose();
    }

    private sealed class DarkObsidianColorTable : ProfessionalColorTable
    {
        public static readonly Color MenuBackground = Color.FromArgb(19, 21, 24);      // #131518
        public static readonly Color MenuBorderColor = Color.FromArgb(42, 46, 54);     // #2A2E36
        public static readonly Color HoverFill = Color.FromArgb(32, 35, 42);           // #20232A
        public static readonly Color BrassAccent = Color.FromArgb(223, 190, 143);      // #DFBE8F
        public static readonly Color SeparatorColor = Color.FromArgb(37, 40, 48);      // #252830
        public static readonly Color TextPrimary = Color.FromArgb(218, 215, 209);      // #DAD7D1
        public static readonly Color TextHighlight = Color.FromArgb(244, 241, 234);    // #F4F1EA

        public override Color ToolStripDropDownBackground => MenuBackground;
        public override Color ImageMarginGradientBegin => MenuBackground;
        public override Color ImageMarginGradientMiddle => MenuBackground;
        public override Color ImageMarginGradientEnd => MenuBackground;
        public override Color MenuBorder => MenuBorderColor;
        public override Color MenuItemBorder => Color.Transparent;
        public override Color MenuItemSelected => HoverFill;
        public override Color MenuItemSelectedGradientBegin => HoverFill;
        public override Color MenuItemSelectedGradientEnd => HoverFill;
        public override Color MenuItemPressedGradientBegin => HoverFill;
        public override Color MenuItemPressedGradientEnd => HoverFill;
        public override Color SeparatorDark => SeparatorColor;
        public override Color SeparatorLight => SeparatorColor;
    }

    private sealed class DarkObsidianMenuRenderer : ToolStripProfessionalRenderer
    {
        public DarkObsidianMenuRenderer() : base(new DarkObsidianColorTable())
        {
            RoundedEdges = false;
        }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using var bg = new SolidBrush(DarkObsidianColorTable.MenuBackground);
            e.Graphics.FillRectangle(bg, e.AffectedBounds);
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            var rect = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
            using var pen = new Pen(DarkObsidianColorTable.MenuBorderColor, 1f);
            e.Graphics.DrawRectangle(pen, rect);
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            var rect = new Rectangle(4, 1, e.Item.Width - 8, e.Item.Height - 2);
            if (e.Item.Selected && e.Item.Enabled)
            {
                using var fill = new SolidBrush(DarkObsidianColorTable.HoverFill);
                e.Graphics.FillRectangle(fill, rect);

                using var accent = new SolidBrush(DarkObsidianColorTable.BrassAccent);
                e.Graphics.FillRectangle(accent, new Rectangle(rect.Left, rect.Top + 4, 2, Math.Max(4, rect.Height - 8)));
            }
            else
            {
                using var bg = new SolidBrush(DarkObsidianColorTable.MenuBackground);
                e.Graphics.FillRectangle(bg, new Rectangle(Point.Empty, e.Item.Size));
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            e.TextColor = e.Item.Selected
                ? DarkObsidianColorTable.TextHighlight
                : e.Item.ForeColor;
            base.OnRenderItemText(e);
        }

        protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var r = e.ImageRectangle;
            int dotSize = 6;
            int cx = r.Left + (r.Width - dotSize) / 2;
            int cy = r.Top + (r.Height - dotSize) / 2;
            using var brush = new SolidBrush(DarkObsidianColorTable.BrassAccent);
            e.Graphics.FillEllipse(brush, cx, cy, dotSize, dotSize);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            using var pen = new Pen(DarkObsidianColorTable.SeparatorColor, 1f);
            e.Graphics.DrawLine(pen, 12, y, e.Item.Width - 12, y);
        }

        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e)
        {
            e.ArrowColor = e.Item?.Selected == true
                ? DarkObsidianColorTable.BrassAccent
                : DarkObsidianColorTable.TextPrimary;
            base.OnRenderArrow(e);
        }
    }
}
