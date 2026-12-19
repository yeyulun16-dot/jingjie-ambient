using System.IO.Pipes;
using System.Text;

namespace JingjieDesktop;

internal static class Program
{
    private const string SingleInstanceMutexName = @"Local\JingjieAmbientMixer_SingleInstance_v1";
    private const string WakePipeName = "JingjieAmbientMixer_WakePipe_v1";

    [STAThread]
    private static void Main(string[] args)
    {
        bool startInTray = false;
        string? devUrl = null;

        for (int i = 0; i < args.Length; i++)
        {
            var arg = args[i];
            if (string.Equals(arg, "--tray", StringComparison.OrdinalIgnoreCase))
            {
                startInTray = true;
            }
            else if (string.Equals(arg, "--dev", StringComparison.OrdinalIgnoreCase))
            {
                if (i + 1 < args.Length && !args[i + 1].StartsWith("--", StringComparison.Ordinal))
                {
                    devUrl = args[++i];
                }
                else
                {
                    devUrl = "http://localhost:5173";
                }
            }
        }

        using var mutex = new Mutex(initiallyOwned: true, SingleInstanceMutexName, out bool isFirstInstance);
        if (!isFirstInstance)
        {
            SignalExistingInstance();
            return;
        }

        ApplicationConfiguration.Initialize();

        using var cts = new CancellationTokenSource();
        using var mainForm = new MainForm(startInTray, devUrl);

        var pipeTask = Task.Run(() => ListenForWakeSignalsAsync(mainForm, cts.Token));

        try
        {
            Application.Run(mainForm);
        }
        finally
        {
            cts.Cancel();
            try
            {
                pipeTask.Wait(TimeSpan.FromMilliseconds(400));
            }
            catch
            {
                // Ignore shutdown cancellation errors
            }
        }
    }

    private static void SignalExistingInstance()
    {
        try
        {
            using var client = new NamedPipeClientStream(".", WakePipeName, PipeDirection.Out);
            client.Connect(timeout: 1200);
            var bytes = Encoding.UTF8.GetBytes("SHOW\n");
            client.Write(bytes, 0, bytes.Length);
            client.Flush();
        }
        catch
        {
            // Ignore if previous instance is shutting down
        }
    }

    private static async Task ListenForWakeSignalsAsync(MainForm mainForm, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                using var server = new NamedPipeServerStream(
                    WakePipeName,
                    PipeDirection.In,
                    maxNumberOfServerInstances: 4,
                    PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous
                );

                await server.WaitForConnectionAsync(ct).ConfigureAwait(false);

                using var reader = new StreamReader(server, Encoding.UTF8);
                var line = await reader.ReadLineAsync(ct).ConfigureAwait(false);
                if (string.Equals(line?.Trim(), "SHOW", StringComparison.OrdinalIgnoreCase))
                {
                    if (!mainForm.IsDisposed && mainForm.IsHandleCreated)
                    {
                        mainForm.BeginInvoke(mainForm.ShowAndActivate);
                    }
                }
            }
            catch (OperationCanceledException)
            {
                break;
            }
            catch
            {
                try
                {
                    await Task.Delay(250, ct).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
    }
}
