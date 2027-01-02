using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RaufGlassWhatsAppBridgeHost
{
    static class Program
    {
        private const string MutexName = "Local\\RaufGlassWhatsAppBridgeHost_v1";
        private const string RunValueName = "RaufGlassWhatsAppBridge";
        private const string ShortcutFileName = "RaufGlassWhatsAppBridge.lnk";

        [STAThread]
        static void Main(string[] args)
        {
            foreach (var arg in args)
            {
                if (string.Equals(arg, "--install-autostart", StringComparison.OrdinalIgnoreCase))
                {
                    InstallAutoStart();
                    return;
                }
                if (string.Equals(arg, "--uninstall-autostart", StringComparison.OrdinalIgnoreCase))
                {
                    UninstallAutoStart();
                    return;
                }
            }

            bool createdNew;
            using (var mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    // Already running in background
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new BridgeTrayContext());
            }
        }

        public static string InstallAutoStart()
        {
            string exePath = Process.GetCurrentProcess().MainModule.FileName;
            string workDir = Path.GetDirectoryName(exePath);

            // 1. Register HKCU\Software\Microsoft\Windows\CurrentVersion\Run
            using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
            {
                if (key != null)
                {
                    key.SetValue(RunValueName, "\"" + exePath + "\"");
                }
            }

            // 2. Create .lnk shortcut in %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup
            string startupDir = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
            string shortcutPath = Path.Combine(startupDir, ShortcutFileName);
            CreateShortcut(shortcutPath, exePath, workDir, "Rauf Glass Store - Local WhatsApp Bridge");

            return "Registered HKCU Run key and Startup folder shortcut: " + shortcutPath;
        }

        public static void UninstallAutoStart()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (key != null) key.DeleteValue(RunValueName, false);
                }
            }
            catch { }

            try
            {
                string startupDir = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                string shortcutPath = Path.Combine(startupDir, ShortcutFileName);
                if (File.Exists(shortcutPath)) File.Delete(shortcutPath);
            }
            catch { }
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workingDir, string description)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            try
            {
                object shortcut = shellType.InvokeMember(
                    "CreateShortcut",
                    System.Reflection.BindingFlags.InvokeMethod,
                    null,
                    shell,
                    new object[] { shortcutPath }
                );
                Type scType = shortcut.GetType();
                scType.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { targetPath });
                scType.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
                scType.InvokeMember("Description", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { description });
                scType.InvokeMember("WindowStyle", System.Reflection.BindingFlags.SetProperty, null, shortcut, new object[] { 7 }); // Minimized/hidden
                scType.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, shortcut, null);
                Marshal.FinalReleaseComObject(shortcut);
            }
            finally
            {
                Marshal.FinalReleaseComObject(shell);
            }
        }
    }

    class BridgeTrayContext : ApplicationContext
    {
        private readonly NotifyIcon trayIcon;
        private readonly ToolStripMenuItem statusItem;
        private readonly System.Windows.Forms.Timer pollTimer;
        private readonly Icon greenIcon;
        private readonly Icon yellowIcon;
        private readonly Icon redIcon;

        private readonly string bridgeDir;
        private readonly string port;
        private readonly string logFilePath;
        private Process nodeProc;
        private volatile bool stopping = false;
        private readonly object procLock = new object();
        private DateTime lastRestartAttempt = DateTime.MinValue;

        public BridgeTrayContext()
        {
            bridgeDir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
            port = Environment.GetEnvironmentVariable("WA_BRIDGE_PORT") ?? "3778";
            logFilePath = ResolveLogFilePath();
            AppendLog("Host starting in " + bridgeDir + " on port " + port);

            // Ensure permanent Windows auto-start is always registered once launched
            try { Program.InstallAutoStart(); } catch { }

            // Re-check / recover bridge automatically after Windows sleep or hibernate
            try
            {
                SystemEvents.PowerModeChanged += (s, e) =>
                {
                    if (e.Mode == PowerModes.Resume && !stopping)
                    {
                        ThreadPool.QueueUserWorkItem(_ =>
                        {
                            Thread.Sleep(2500);
                            if (nodeProc == null || nodeProc.HasExited)
                            {
                                StartNodeProcess();
                            }
                            PollBridgeStatus();
                        });
                    }
                };
            }
            catch { }

            greenIcon = CreateDotIcon(Color.FromArgb(22, 163, 74));   // Connected
            yellowIcon = CreateDotIcon(Color.FromArgb(234, 179, 8));  // Connecting / Waiting for QR
            redIcon = CreateDotIcon(Color.FromArgb(220, 38, 38));     // Stopped / Error

            statusItem = new ToolStripMenuItem("Status: Starting...");
            statusItem.Enabled = false;

            var menu = new ContextMenuStrip();
            menu.Items.Add(statusItem);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Restart WhatsApp Bridge", null, (s, e) => RestartNodeProcess());
            menu.Items.Add("Open Bridge Log", null, (s, e) =>
            {
                try
                {
                    if (!File.Exists(logFilePath)) File.WriteAllText(logFilePath, "No log entries yet.\r\n");
                    Process.Start("notepad.exe", "\"" + logFilePath + "\"");
                }
                catch { }
            });
            menu.Items.Add("Install Windows Auto-Start", null, (s, e) =>
            {
                try
                {
                    Program.InstallAutoStart();
                    trayIcon.ShowBalloonTip(3000, "WhatsApp Bridge", "Windows auto-start installed successfully!", ToolTipIcon.Info);
                }
                catch (Exception ex)
                {
                    trayIcon.ShowBalloonTip(4000, "WhatsApp Bridge", "Auto-start failed: " + ex.Message, ToolTipIcon.Error);
                }
            });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit", null, (s, e) => ShutdownAndExit());

            trayIcon = new NotifyIcon
            {
                Icon = yellowIcon,
                Text = "WhatsApp Bridge: Starting...",
                ContextMenuStrip = menu,
                Visible = true
            };

            StartNodeProcess();

            pollTimer = new System.Windows.Forms.Timer { Interval = 4000 };
            pollTimer.Tick += (s, e) => PollBridgeStatus();
            pollTimer.Start();
        }

        private string ResolveLogFilePath()
        {
            try
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "RaufGlassStore");
                Directory.CreateDirectory(dir);
                return Path.Combine(dir, "bridge-host.log");
            }
            catch
            {
                string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RaufGlassStore");
                try { Directory.CreateDirectory(dir); } catch { }
                return Path.Combine(dir, "bridge-host.log");
            }
        }

        private void AppendLog(string message)
        {
            try
            {
                File.AppendAllText(logFilePath, "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + Environment.NewLine);
            }
            catch { }
        }

        private string ResolveNodeExecutable()
        {
            string[] candidates = new[]
            {
                Path.Combine(bridgeDir, "runtime", "node.exe"),
                Path.Combine(bridgeDir, "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe"),
                "node.exe"
            };
            foreach (var c in candidates)
            {
                if (c == "node.exe" || File.Exists(c)) return c;
            }
            return "node.exe";
        }

        private void StartNodeProcess()
        {
            lock (procLock)
            {
                if (stopping) return;
                if (nodeProc != null && !nodeProc.HasExited) return;

                string serverJs = Path.Combine(bridgeDir, "server.js");
                if (!File.Exists(serverJs))
                {
                    SetTrayState(redIcon, "WhatsApp Bridge: server.js missing", "Status: Error (server.js not found)");
                    return;
                }

                try
                {
                    string nodeExe = ResolveNodeExecutable();
                    AppendLog("Launching node: " + nodeExe + " \"" + serverJs + "\"");
                    var psi = new ProcessStartInfo
                    {
                        FileName = nodeExe,
                        Arguments = "\"" + serverJs + "\"",
                        WorkingDirectory = bridgeDir,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        WindowStyle = ProcessWindowStyle.Hidden,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true
                    };
                    psi.EnvironmentVariables["NODE_SKIP_PLATFORM_CHECK"] = "1";
                    psi.EnvironmentVariables["WA_BRIDGE_PORT"] = port;

                    var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
                    p.OutputDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) AppendLog("[OUT] " + e.Data); };
                    p.ErrorDataReceived += (s, e) => { if (!string.IsNullOrEmpty(e.Data)) AppendLog("[ERR] " + e.Data); };
                    p.Exited += (s, e) =>
                    {
                        try { AppendLog("Node exited with code " + p.ExitCode); } catch { }
                        if (!stopping)
                        {
                            Thread.Sleep(3000);
                            StartNodeProcess();
                        }
                    };
                    p.Start();
                    p.BeginOutputReadLine();
                    p.BeginErrorReadLine();
                    nodeProc = p;
                    lastRestartAttempt = DateTime.UtcNow;
                }
                catch (Exception ex)
                {
                    AppendLog("Failed to start node: " + ex.Message);
                    SetTrayState(redIcon, "WhatsApp Bridge: Failed to start", "Status: Error (" + ex.Message + ")");
                }
            }
        }

        private void StopNodeProcess()
        {
            lock (procLock)
            {
                try
                {
                    if (nodeProc != null && !nodeProc.HasExited)
                    {
                        nodeProc.Kill();
                        nodeProc.WaitForExit(3000);
                    }
                }
                catch { }
                finally
                {
                    try { if (nodeProc != null) nodeProc.Dispose(); } catch { }
                    nodeProc = null;
                }
            }
        }

        private void RestartNodeProcess()
        {
            SetTrayState(yellowIcon, "WhatsApp Bridge: Restarting...", "Status: Restarting...");
            StopNodeProcess();
            StartNodeProcess();
        }

        private void PollBridgeStatus()
        {
            if (stopping) return;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/state");
                    req.Method = "GET";
                    req.Timeout = 2500;
                    req.ReadWriteTimeout = 2500;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    using (var reader = new StreamReader(resp.GetResponseStream()))
                    {
                        string json = reader.ReadToEnd();
                        var stateMatch = Regex.Match(json, "\"state\"\\s*:\\s*\"([^\"]+)\"");
                        var phoneMatch = Regex.Match(json, "\"phone\"\\s*:\\s*\"([^\"]+)\"");
                        string state = stateMatch.Success ? stateMatch.Groups[1].Value : "starting";
                        string phone = phoneMatch.Success ? phoneMatch.Groups[1].Value : "";

                        if (state == "authorized")
                        {
                            string label = string.IsNullOrEmpty(phone) ? "Connected" : ("Connected (+" + phone + ")");
                            SetTrayState(greenIcon, "WhatsApp Bridge: " + label, "Status: " + label);
                        }
                        else if (state == "notAuthorized")
                        {
                            SetTrayState(yellowIcon, "WhatsApp Bridge: Scan QR in Settings", "Status: Waiting for QR Scan");
                        }
                        else
                        {
                            SetTrayState(yellowIcon, "WhatsApp Bridge: Connecting...", "Status: Connecting...");
                        }
                    }
                }
                catch
                {
                    SetTrayState(redIcon, "WhatsApp Bridge: Offline / Reconnecting", "Status: Offline (restarting...)");
                    if ((DateTime.UtcNow - lastRestartAttempt).TotalSeconds > 10)
                    {
                        StartNodeProcess();
                    }
                }
            });
        }

        private void SetTrayState(Icon icon, string tooltip, string menuLabel)
        {
            try
            {
                string safeTip = tooltip.Length > 63 ? tooltip.Substring(0, 63) : tooltip;
                if (trayIcon != null)
                {
                    trayIcon.Icon = icon;
                    trayIcon.Text = safeTip;
                }
                if (statusItem != null)
                {
                    statusItem.Text = menuLabel;
                }
            }
            catch { }
        }

        private void ShutdownAndExit()
        {
            stopping = true;
            try { pollTimer.Stop(); } catch { }
            StopNodeProcess();
            try
            {
                trayIcon.Visible = false;
                trayIcon.Dispose();
                greenIcon.Dispose();
                yellowIcon.Dispose();
                redIcon.Dispose();
            }
            catch { }
            Application.Exit();
        }

        private static Icon CreateDotIcon(Color fill)
        {
            using (var bmp = new Bitmap(32, 32))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var bg = new SolidBrush(Color.White))
                {
                    g.FillEllipse(bg, 2, 2, 28, 28);
                }
                using (var dot = new SolidBrush(fill))
                {
                    g.FillEllipse(dot, 5, 5, 22, 22);
                }
                IntPtr hIcon = bmp.GetHicon();
                return (Icon)Icon.FromHandle(hIcon).Clone();
            }
        }
    }
}
