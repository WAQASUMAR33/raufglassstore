using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ZainTradersPOS
{
    public class MainForm : Form
    {
        private const string DefaultServerUrl = "https://raufglassstore.vercel.app";
        private readonly string _configDir;
        private readonly string _configFile;

        private WebView2? _webView;
        private MenuStrip? _menuStrip;
        private Panel? _errorPanel;
        private Label? _errorLabel;
        private Button? _retryButton;

        private string _currentUrl = DefaultServerUrl;

        public MainForm()
        {
            _configDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ZainTradersPOS");
            _configFile = Path.Combine(_configDir, "config.json");

            LoadConfiguration();
            InitializeComponent();
        }

        private void LoadConfiguration()
        {
            try
            {
                if (File.Exists(_configFile))
                {
                    string json = File.ReadAllText(_configFile);
                    using var doc = JsonDocument.Parse(json);
                    if (doc.RootElement.TryGetProperty("serverUrl", out var prop))
                    {
                        string? url = prop.GetString();
                        if (!string.IsNullOrWhiteSpace(url))
                        {
                            _currentUrl = url.Trim();
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error loading config: {ex.Message}");
            }
        }

        private void SaveConfiguration(string url)
        {
            try
            {
                Directory.CreateDirectory(_configDir);
                string json = JsonSerializer.Serialize(new { serverUrl = url }, new JsonSerializerOptions { WriteIndented = true });
                File.WriteAllText(_configFile, json);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error saving config: {ex.Message}");
            }
        }

        private static Icon? LoadEmbeddedIcon()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using var stream = asm.GetManifestResourceStream("ZainTradersPOS.rapidtechpro.ico");
                if (stream != null)
                {
                    return new Icon(stream);
                }
            }
            catch { }

            string iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "rapidtechpro.ico");
            if (!File.Exists(iconPath))
            {
                iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "favicon.ico");
            }
            if (File.Exists(iconPath))
            {
                try { return new Icon(iconPath); } catch { }
            }

            try
            {
                return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            return null;
        }

        private static Image? LoadEmbeddedLogoImage()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using var stream = asm.GetManifestResourceStream("ZainTradersPOS.rapidtechpro-logo.png");
                if (stream != null)
                {
                    using var ms = new MemoryStream();
                    stream.CopyTo(ms);
                    ms.Position = 0;
                    return Image.FromStream(ms);
                }
            }
            catch { }

            string logoPngPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "rapidtechpro-logo.png");
            if (File.Exists(logoPngPath))
            {
                try { return Image.FromFile(logoPngPath); } catch { }
            }

            return null;
        }

        private void InitializeComponent()
        {
            Text = "Zain Traders - Rauf Glass Store POS";
            Size = new Size(1366, 768);
            MinimumSize = new Size(1024, 640);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;

            // Load RapidTechPro application icon (embedded resource -> disk -> exe icon)
            var appIcon = LoadEmbeddedIcon();
            if (appIcon != null)
            {
                Icon = appIcon;
            }

            // Create MenuStrip
            _menuStrip = CreateMainMenu();
            MainMenuStrip = _menuStrip;
            Controls.Add(_menuStrip);

            // Create Error/Offline Panel (hidden by default)
            _errorPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(15, 23, 42),
                Visible = false
            };

            var errorContainer = new Panel
            {
                Size = new Size(500, 290),
                BackColor = Color.FromArgb(30, 41, 59),
                Location = new Point((ClientSize.Width - 500) / 2, (ClientSize.Height - 290) / 2),
                Anchor = AnchorStyles.None
            };

            var embeddedLogo = LoadEmbeddedLogoImage();
            Control topBrandControl;
            if (embeddedLogo != null)
            {
                var logoBox = new PictureBox
                {
                    Image = embeddedLogo,
                    SizeMode = PictureBoxSizeMode.Zoom,
                    Dock = DockStyle.Top,
                    Height = 76,
                    Padding = new Padding(0, 12, 0, 4),
                    BackColor = Color.Transparent
                };
                topBrandControl = logoBox;
            }
            else
            {
                topBrandControl = new Label
                {
                    Text = "RapidTechPro",
                    Font = new Font("Segoe UI", 16, FontStyle.Bold),
                    ForeColor = Color.FromArgb(20, 184, 166),
                    TextAlign = ContentAlignment.MiddleCenter,
                    Dock = DockStyle.Top,
                    Height = 60
                };
            }

            _errorLabel = new Label
            {
                Text = "Unable to connect to POS Server.\nPlease check your internet connection.",
                Font = new Font("Segoe UI Semibold", 11, FontStyle.Bold),
                ForeColor = Color.White,
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Top,
                Height = 60
            };

            var currentUrlLabel = new Label
            {
                Text = _currentUrl,
                Font = new Font("Consolas", 9, FontStyle.Regular),
                ForeColor = Color.FromArgb(56, 189, 248),
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Top,
                Height = 35
            };

            _retryButton = new Button
            {
                Text = "↻ Retry Connection",
                Font = new Font("Segoe UI Semibold", 10, FontStyle.Bold),
                BackColor = Color.FromArgb(13, 148, 136),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Size = new Size(180, 40),
                Cursor = Cursors.Hand
            };
            _retryButton.FlatAppearance.BorderSize = 0;
            _retryButton.Location = new Point((500 - 180) / 2, 200);
            _retryButton.Click += (s, e) => NavigateToCurrentUrl();

            var poweredLabel = new Label
            {
                Text = "Powered by RapidTechPro • 0300-4657827",
                Font = new Font("Segoe UI", 8, FontStyle.Regular),
                ForeColor = Color.FromArgb(148, 163, 184),
                TextAlign = ContentAlignment.MiddleCenter,
                Dock = DockStyle.Bottom,
                Height = 28
            };

            errorContainer.Controls.Add(_retryButton);
            errorContainer.Controls.Add(poweredLabel);
            errorContainer.Controls.Add(currentUrlLabel);
            errorContainer.Controls.Add(_errorLabel);
            errorContainer.Controls.Add(topBrandControl);
            _errorPanel.Controls.Add(errorContainer);

            // Create WebView2 control
            _webView = new WebView2
            {
                Dock = DockStyle.Fill
            };

            Controls.Add(_errorPanel);
            Controls.Add(_webView);

            // Initialize WebView2
            InitializeWebViewAsync();
        }

        private MenuStrip CreateMainMenu()
        {
            var menu = new MenuStrip
            {
                BackColor = Color.FromArgb(248, 250, 252),
                Font = new Font("Segoe UI", 9)
            };

            // File Menu
            var fileMenu = new ToolStripMenuItem("File");

            var printItem = new ToolStripMenuItem("Print", null, (s, e) => PrintCurrentPage(), Keys.Control | Keys.P);
            var configureServerItem = new ToolStripMenuItem("Configure Server URL...", null, (s, e) => ShowServerConfigDialog());
            var exitItem = new ToolStripMenuItem("Exit", null, (s, e) => Close(), Keys.Alt | Keys.F4);

            fileMenu.DropDownItems.AddRange(new ToolStripItem[] {
                printItem,
                new ToolStripSeparator(),
                configureServerItem,
                new ToolStripSeparator(),
                exitItem
            });

            // View Menu
            var viewMenu = new ToolStripMenuItem("View");
            var reloadItem = new ToolStripMenuItem("Reload", null, (s, e) => ReloadPage(), Keys.F5);
            var forceReloadItem = new ToolStripMenuItem("Force Reload", null, (s, e) => ForceReloadPage(), Keys.Control | Keys.F5);
            var homeItem = new ToolStripMenuItem("Home Dashboard", null, (s, e) => NavigateToHome(), Keys.Control | Keys.H);
            var fullScreenItem = new ToolStripMenuItem("Toggle Fullscreen", null, (s, e) => ToggleFullScreen(), Keys.F11);

            viewMenu.DropDownItems.AddRange(new ToolStripItem[] {
                reloadItem,
                forceReloadItem,
                homeItem,
                new ToolStripSeparator(),
                fullScreenItem
            });

            // Tools Menu
            var toolsMenu = new ToolStripMenuItem("Tools");
            var devToolsItem = new ToolStripMenuItem("Developer Tools", null, (s, e) => OpenDevTools(), Keys.F12);
            toolsMenu.DropDownItems.Add(devToolsItem);

            // Help Menu
            var helpMenu = new ToolStripMenuItem("Help");
            var aboutItem = new ToolStripMenuItem("About Zain Traders POS", null, (s, e) =>
            {
                MessageBox.Show(
                    "Zain Traders - Mandi Bahauddin\nRauf Glass Store POS Desktop App\nVersion 1.1.0 (Native Windows Edition)\n\nSoftware Developed by RapidTechPro\nContact: 0300-4657827 | rapidtechpro.com\n\nConnected Server: " + _currentUrl,
                    "About Zain Traders POS",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            });
            helpMenu.DropDownItems.Add(aboutItem);

            menu.Items.AddRange(new ToolStripItem[] { fileMenu, viewMenu, toolsMenu, helpMenu });
            return menu;
        }

        private async void InitializeWebViewAsync()
        {
            try
            {
                string userDataFolder = Path.Combine(_configDir, "WebView2Data");
                var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                if (_webView != null)
                {
                    await _webView.EnsureCoreWebView2Async(env);

                    _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                    _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;

                    _webView.NavigationStarting += (s, e) =>
                    {
                        if (_errorPanel != null) _errorPanel.Visible = false;
                    };

                    _webView.NavigationCompleted += (s, e) =>
                    {
                        if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        {
                            if (_errorPanel != null) _errorPanel.Visible = true;
                        }
                        else
                        {
                            if (_errorPanel != null) _errorPanel.Visible = false;
                        }
                    };

                    NavigateToCurrentUrl();
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to initialize Edge WebView2 runtime: " + ex.Message + "\n\nPlease ensure Microsoft Edge WebView2 runtime is installed.",
                    "Initialization Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            }
        }

        private void NavigateToCurrentUrl()
        {
            if (_webView != null && _webView.CoreWebView2 != null)
            {
                _webView.CoreWebView2.Navigate(_currentUrl);
            }
        }

        private void NavigateToHome()
        {
            if (_webView != null && _webView.CoreWebView2 != null)
            {
                string homeUrl = _currentUrl.TrimEnd('/') + "/dashboard";
                _webView.CoreWebView2.Navigate(homeUrl);
            }
        }

        private void ReloadPage()
        {
            _webView?.CoreWebView2?.Reload();
        }

        private void ForceReloadPage()
        {
            if (_webView?.CoreWebView2 != null)
            {
                _webView.CoreWebView2.ExecuteScriptAsync("location.reload(true);");
            }
        }

        private void PrintCurrentPage()
        {
            if (_webView?.CoreWebView2 != null)
            {
                _webView.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);
            }
        }

        private void OpenDevTools()
        {
            _webView?.CoreWebView2?.OpenDevToolsWindow();
        }

        private bool _isFullScreen = false;
        private FormWindowState _prevWindowState;
        private FormBorderStyle _prevBorderStyle;

        private void ToggleFullScreen()
        {
            if (!_isFullScreen)
            {
                _prevWindowState = WindowState;
                _prevBorderStyle = FormBorderStyle;

                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Normal;
                WindowState = FormWindowState.Maximized;
                if (_menuStrip != null) _menuStrip.Visible = false;
                _isFullScreen = true;
            }
            else
            {
                FormBorderStyle = _prevBorderStyle;
                WindowState = _prevWindowState;
                if (_menuStrip != null) _menuStrip.Visible = true;
                _isFullScreen = false;
            }
        }

        private void ShowServerConfigDialog()
        {
            using var dlg = new Form
            {
                Text = "Configure POS Server URL",
                Size = new Size(500, 220),
                StartPosition = FormStartPosition.CenterParent,
                FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false
            };

            var lbl = new Label
            {
                Text = "Enter Store POS Server URL (Cloud or Local LAN):",
                Location = new Point(20, 20),
                Size = new Size(440, 25),
                Font = new Font("Segoe UI", 9)
            };

            var txtUrl = new TextBox
            {
                Text = _currentUrl,
                Location = new Point(20, 50),
                Size = new Size(440, 25),
                Font = new Font("Segoe UI", 10)
            };

            var btnCloud = new Button
            {
                Text = "Set Cloud URL",
                Location = new Point(20, 90),
                Size = new Size(130, 30)
            };
            btnCloud.Click += (s, e) => txtUrl.Text = DefaultServerUrl;

            var btnLocal = new Button
            {
                Text = "Set Localhost (3000)",
                Location = new Point(160, 90),
                Size = new Size(150, 30)
            };
            btnLocal.Click += (s, e) => txtUrl.Text = "http://localhost:3000";

            var btnSave = new Button
            {
                Text = "Save & Connect",
                Location = new Point(320, 130),
                Size = new Size(140, 35),
                BackColor = Color.FromArgb(37, 99, 235),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            btnSave.Click += (s, e) =>
            {
                string newUrl = txtUrl.Text.Trim();
                if (!string.IsNullOrEmpty(newUrl))
                {
                    _currentUrl = newUrl;
                    SaveConfiguration(_currentUrl);
                    NavigateToCurrentUrl();
                    dlg.DialogResult = DialogResult.OK;
                    dlg.Close();
                }
            };

            dlg.Controls.AddRange(new Control[] { lbl, txtUrl, btnCloud, btnLocal, btnSave });
            dlg.ShowDialog(this);
        }
    }
}
