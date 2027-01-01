// orca-agent-memory.exe: the record-only memory guard, started by one Orca server and ending with it.
//   --server <pid> --data <dir> --per-chat-gb <n> --all-gb <n> [--free-gb <n>] [--every-ms <n>] [--pretend-pc <file>]
//   --replay <file>   reads one look per line and prints what the guard would record
// Input: "chat\t<id>\t<pid>\t<told at, ms>", "sizes\t<per chat GB>\t<all GB>". It ends when the input closes.
// It opens no port, asks for no rights and never writes to another process.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace OrcaAgentMemory
{
    static class Windows
    {
        const uint QueryLimited = 0x1000;
        const uint Synchronize = 0x00100000;

        [StructLayout(LayoutKind.Sequential)]
        struct SystemProcess
        {
            public uint NextEntryOffset;
            public uint NumberOfThreads;
            public long WorkingSetPrivateSize;
            public uint HardFaultCount;
            public uint NumberOfThreadsHighWatermark;
            public ulong CycleTime;
            public long CreateTime;
            public long UserTime;
            public long KernelTime;
            public ushort NameLength;
            public ushort NameMaximumLength;
            public IntPtr NameBuffer;
            public int BasePriority;
            public IntPtr ProcessId;
            public IntPtr ParentProcessId;
            public uint HandleCount;
            public uint SessionId;
            public UIntPtr ProcessKey;
            public UIntPtr PeakVirtualSize;
            public UIntPtr VirtualSize;
            public uint PageFaultCount;
            public UIntPtr PeakWorkingSetSize;
            public UIntPtr WorkingSetSize;
            public UIntPtr QuotaPeakPagedPoolUsage;
            public UIntPtr QuotaPagedPoolUsage;
            public UIntPtr QuotaPeakNonPagedPoolUsage;
            public UIntPtr QuotaNonPagedPoolUsage;
            public UIntPtr PagefileUsage;
            public UIntPtr PeakPagefileUsage;
            public UIntPtr PrivatePageCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct Performance
        {
            public uint Size;
            public UIntPtr CommitTotal, CommitLimit, CommitPeak, PhysicalTotal, PhysicalAvailable, SystemCache;
            public UIntPtr KernelTotal, KernelPaged, KernelNonpaged, PageSize;
            public uint HandleCount, ProcessCount, ThreadCount;
        }

        [DllImport("ntdll")] static extern int NtQuerySystemInformation(int kind, IntPtr buffer, int size, out int needed);
        [DllImport("ntdll")] static extern int NtQueryInformationProcess(IntPtr process, int kind, IntPtr buffer, int size, out int needed);
        [DllImport("psapi", SetLastError = true)] static extern bool GetPerformanceInfo(out Performance info, uint size);
        [DllImport("kernel32", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
        [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32")] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
        [DllImport("kernel32")] static extern bool GetProcessTimes(IntPtr process, out long created, out long exited, out long kernel, out long user);
        [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(IntPtr process, int flags, StringBuilder path, ref int length);
        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool MoveFileExW(string from, string to, int flags);

        // Taken once at the start, so a look needs no new memory when the PC has none to give.
        static int size = 4 << 20;
        static IntPtr buffer = Marshal.AllocHGlobal(size);
        static readonly List<Proc> pool = new List<Proc>(2048);

        static long UnixMs(long fileTime) { return (fileTime - 116444736000000000L) / 10000; }

        public static List<Proc> Processes()
        {
            int needed;
            int status;
            while ((status = NtQuerySystemInformation(5, buffer, size, out needed)) == unchecked((int)0xC0000004))
            {
                int next = Math.Max(needed + (256 << 10), size * 2);
                buffer = Marshal.ReAllocHGlobal(buffer, (IntPtr)next);
                size = next;
            }
            if (status != 0) throw new InvalidOperationException("process list failed with status " + status.ToString("x8"));
            int count = 0;
            long at = buffer.ToInt64();
            while (true)
            {
                var entry = (SystemProcess)Marshal.PtrToStructure((IntPtr)at, typeof(SystemProcess));
                if (count == pool.Count) pool.Add(new Proc());
                var process = pool[count++];
                process.Pid = (int)entry.ProcessId.ToInt64();
                process.Parent = (int)entry.ParentProcessId.ToInt64();
                process.Start = entry.CreateTime == 0 ? 0 : UnixMs(entry.CreateTime);
                process.Private = (long)entry.PrivatePageCount.ToUInt64();
                process.Path = "";
                process.Command = "";
                if (entry.NextEntryOffset == 0) break;
                at += entry.NextEntryOffset;
            }
            return pool.GetRange(0, count);
        }

        public static void Memory(out long committed, out long limit)
        {
            Performance info;
            if (!GetPerformanceInfo(out info, (uint)Marshal.SizeOf(typeof(Performance)))) throw new Win32Exception();
            long page = (long)info.PageSize.ToUInt64();
            committed = (long)info.CommitTotal.ToUInt64() * page;
            limit = (long)info.CommitLimit.ToUInt64() * page;
        }

        /// 0 when there is no such process or it may not be asked.
        public static long StartOf(int pid)
        {
            IntPtr process = OpenProcess(QueryLimited, false, pid);
            if (process == IntPtr.Zero) return 0;
            long created, exited, kernel, user;
            bool read = GetProcessTimes(process, out created, out exited, out kernel, out user);
            CloseHandle(process);
            return read ? UnixMs(created) : 0;
        }

        /// The program's file, and its command line, which is only looked at and never written.
        public static void Describe(Proc target)
        {
            IntPtr process = OpenProcess(QueryLimited, false, target.Pid);
            if (process == IntPtr.Zero) return;
            try
            {
                var path = new StringBuilder(32768);
                int length = path.Capacity;
                if (QueryFullProcessImageNameW(process, 0, path, ref length)) target.Path = path.ToString();
                int needed;
                NtQueryInformationProcess(process, 60, IntPtr.Zero, 0, out needed);
                if (needed <= 0 || needed > (1 << 20)) return;
                IntPtr text = Marshal.AllocHGlobal(needed);
                try
                {
                    if (NtQueryInformationProcess(process, 60, text, needed, out needed) != 0) return;
                    int bytes = (ushort)Marshal.ReadInt16(text);
                    IntPtr characters = Marshal.ReadIntPtr(text, IntPtr.Size);
                    if (bytes > 0) target.Command = Marshal.PtrToStringUni(characters, bytes / 2);
                }
                finally { Marshal.FreeHGlobal(text); }
            }
            finally { CloseHandle(process); }
        }

        public static void EndWith(int server)
        {
            IntPtr process = OpenProcess(Synchronize, false, server);
            if (process == IntPtr.Zero) Environment.Exit(0);
            var watch = new Thread(delegate()
            {
                WaitForSingleObject(process, 0xFFFFFFFF);
                Environment.Exit(0);
            });
            watch.IsBackground = true;
            watch.Start();
        }

        public static bool Replace(string from, string to) { return MoveFileExW(from, to, 1); }
    }

    static class Program
    {
        const long MaximumHistoryBytes = 10L << 20;
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 64 << 20 };
        static readonly Encoding Utf8 = new UTF8Encoding(false);
        static readonly Dictionary<string, string> Arguments = new Dictionary<string, string>();
        static TextWriter output;
        static string written;
        static bool tracked;

        static double Number(string name, double otherwise)
        {
            string value;
            return Arguments.TryGetValue(name, out value) ? double.Parse(value, CultureInfo.InvariantCulture) : otherwise;
        }

        static long Gigabytes(double value) { return (long)(value * (1L << 30)); }

        static int Main(string[] args)
        {
            for (int i = 0; i + 1 < args.Length; i += 2) Arguments[args[i]] = args[i + 1];
            output = new StreamWriter(Console.OpenStandardOutput(), Utf8) { AutoFlush = true, NewLine = "\n" };
            var options = new Options
            {
                PerChatBytes = Gigabytes(Number("--per-chat-gb", 12)),
                AllBytes = Gigabytes(Number("--all-gb", 32)),
                FreeBytes = Gigabytes(Number("--free-gb", 10))
            };
            try
            {
                if (Arguments.ContainsKey("--replay")) return Replay(options, Arguments["--replay"]);
                return Run(options);
            }
            catch (Exception error)
            {
                output.WriteLine("error\t" + error.Message.Replace('\n', ' '));
                return 1;
            }
        }

        static string Iso(long unixMs)
        {
            return new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(unixMs)
                .ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
        }

        static long Now() { return (DateTime.UtcNow.Ticks - 621355968000000000L) / 10000; }

        static HashSet<int> OrcaPids(string data, int server)
        {
            var pids = new HashSet<int> { server, System.Diagnostics.Process.GetCurrentProcess().Id };
            var records = new List<string> { Path.Combine(data, "orca-runtime.json"), Path.Combine(data, "orcad.lock") };
            try
            {
                string daemon = Path.Combine(data, "daemon");
                if (Directory.Exists(daemon)) records.AddRange(Directory.GetFiles(daemon, "*.pid"));
            }
            catch (IOException) { }
            foreach (var record in records)
            {
                try
                {
                    if (!File.Exists(record)) continue;
                    var match = Regex.Match(File.ReadAllText(record), "\"pid\"\\s*:\\s*(\\d+)");
                    if (match.Success) pids.Add(int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture));
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            return pids;
        }

        static int Run(Options options)
        {
            int server = (int)Number("--server", 0);
            string data = Arguments["--data"];
            string pretend;
            Arguments.TryGetValue("--pretend-pc", out pretend);
            long every = (long)Number("--every-ms", 2000);
            Windows.EndWith(server);
            var guard = new Guard(options, Windows.Describe);
            var history = Path.Combine(data, "agent-jobs", "memory.jsonl");
            var list = Path.Combine(data, "watchdog", "job-processes.json");
            Resume(guard, list);

            var lines = new BlockingCollection<string>();
            var reader = new Thread(delegate()
            {
                var input = new StreamReader(Console.OpenStandardInput(), Utf8);
                string line;
                while ((line = input.ReadLine()) != null) lines.Add(line);
                lines.Add(null);
            });
            reader.IsBackground = true;
            reader.Start();

            string lastError = null;
            long next = Now();
            while (true)
            {
                string line;
                if (lines.TryTake(out line, (int)Math.Max(0, Math.Min(every, next - Now()))))
                {
                    if (line == null) return 0;
                    Read(guard, line);
                    continue;
                }
                if (Now() < next) continue;
                next = Now() + every;
                try
                {
                    Look(guard, server, data, pretend, history, list);
                }
                catch (Exception error)
                {
                    if (error.Message != lastError)
                    {
                        lastError = error.Message;
                        output.WriteLine("error\t" + lastError.Replace('\n', ' '));
                    }
                }
            }
        }

        static void Read(Guard guard, string line)
        {
            var parts = line.Split('\t');
            int pid;
            long told;
            double perChat, all;
            if (parts.Length == 4 && parts[0] == "chat" && int.TryParse(parts[2], out pid) && long.TryParse(parts[3], out told))
            {
                long start = Windows.StartOf(pid);
                // A number given out again since the server named it is another program.
                if (start > 0 && start <= told + 2000) guard.Track(parts[1], pid, start, true);
            }
            else if (parts.Length == 3 && parts[0] == "sizes"
                && double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out perChat)
                && double.TryParse(parts[2], NumberStyles.Float, CultureInfo.InvariantCulture, out all))
            {
                guard.Options.PerChatBytes = Gigabytes(perChat);
                guard.Options.AllBytes = Gigabytes(all);
            }
        }

        static void Look(Guard guard, int server, string data, string pretend, string history, string list)
        {
            long committed, limit;
            Windows.Memory(out committed, out limit);
            if (pretend != null)
            {
                // Tests only: "<committed bytes> <limit bytes>".
                var numbers = File.ReadAllText(pretend).Split(new[] { ' ', '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                committed = long.Parse(numbers[0], CultureInfo.InvariantCulture);
                limit = long.Parse(numbers[1], CultureInfo.InvariantCulture);
            }
            long now = Now();
            var events = guard.Look(now, Windows.Processes(), committed, limit, OrcaPids(data, server));
            if (events.Count > 0) Append(history, now, events);
            WriteList(guard, server, now, list);
            foreach (var pid in guard.GoneRoots) output.WriteLine("gone\t" + pid);
            guard.GoneRoots.Clear();
            output.WriteLine("alive");
        }

        static string Line(long now, Dictionary<string, object> entry)
        {
            var ordered = new Dictionary<string, object>();
            ordered["at"] = Iso(now);
            foreach (var pair in entry) ordered[pair.Key] = pair.Value;
            return Json.Serialize(ordered);
        }

        static void Append(string history, long now, List<Dictionary<string, object>> events)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(history));
            var info = new FileInfo(history);
            if (info.Exists && info.Length >= MaximumHistoryBytes)
            {
                Windows.Replace(history, Path.Combine(Path.GetDirectoryName(history), "memory.1.jsonl"));
            }
            var text = new StringBuilder();
            foreach (var entry in events) text.Append(Line(now, entry)).Append('\n');
            File.AppendAllText(history, text.ToString(), Utf8);
        }

        /// What each chat is running, for whoever tidies up after a crash. Rewritten when it changes or is missing.
        static void WriteList(Guard guard, int server, long now, string list)
        {
            var members = new List<Member>(guard.Members);
            members.Sort(delegate(Member a, Member b) { return a.Pid.CompareTo(b.Pid); });
            // The last server's list stays until this one has a program of its own to name.
            if (!tracked && members.Count == 0) return;
            tracked = true;
            var processes = new List<object>();
            foreach (var member in members)
            {
                var entry = new Dictionary<string, object>();
                entry["pid"] = member.Pid;
                entry["startedAtMs"] = member.Start;
                entry["path"] = member.Path;
                entry["job"] = member.Chat;
                processes.Add(entry);
            }
            string next = Json.Serialize(processes);
            if (next == written && File.Exists(list)) return;
            var record = new Dictionary<string, object>();
            record["serverPid"] = server;
            record["recordedAt"] = now;
            record["processes"] = processes;
            Directory.CreateDirectory(Path.GetDirectoryName(list));
            string temporary = list + "." + System.Diagnostics.Process.GetCurrentProcess().Id + ".tmp";
            File.WriteAllText(temporary, Json.Serialize(record), Utf8);
            if (!Windows.Replace(temporary, list)) throw new Win32Exception();
            written = next;
        }

        /// A new helper keeps the programs the last one had with their chats, those whose parents have ended too.
        static void Resume(Guard guard, string list)
        {
            try
            {
                var record = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(list));
                foreach (Dictionary<string, object> entry in (System.Collections.IEnumerable)record["processes"])
                {
                    guard.Track(Convert.ToString(entry["job"]), Convert.ToInt32(entry["pid"]), Convert.ToInt64(entry["startedAtMs"]), false);
                }
            }
            catch (Exception)
            {
                // No list, or one that can't be read: start with nothing.
            }
        }

        static int Replay(Options options, string file)
        {
            var frames = File.ReadAllLines(file);
            var described = new Dictionary<int, string[]>();
            var guard = new Guard(options, delegate(Proc process)
            {
                string[] known;
                if (described.TryGetValue(process.Pid, out known))
                {
                    process.Path = known[0];
                    process.Command = known[1];
                }
            });
            foreach (var text in frames)
            {
                if (text.Trim().Length == 0) continue;
                var frame = Json.Deserialize<Dictionary<string, object>>(text);
                var processes = new List<Proc>();
                foreach (Dictionary<string, object> entry in (System.Collections.IEnumerable)frame["processes"])
                {
                    int pid = Convert.ToInt32(entry["pid"]);
                    described[pid] = new[] { Text(entry, "path"), Text(entry, "command") };
                    processes.Add(new Proc
                    {
                        Pid = pid,
                        Parent = Convert.ToInt32(entry["parent"]),
                        Start = Convert.ToInt64(entry["start"]),
                        Private = Convert.ToInt64(entry["bytes"])
                    });
                }
                object roots;
                if (frame.TryGetValue("roots", out roots))
                {
                    foreach (Dictionary<string, object> entry in (System.Collections.IEnumerable)roots)
                    {
                        guard.Track(Convert.ToString(entry["chat"]), Convert.ToInt32(entry["pid"]), Convert.ToInt64(entry["start"]), true);
                    }
                }
                var orca = new HashSet<int>();
                object pids;
                if (frame.TryGetValue("orcaPids", out pids))
                {
                    foreach (var pid in (System.Collections.IEnumerable)pids) orca.Add(Convert.ToInt32(pid));
                }
                long now = Convert.ToInt64(frame["at"]);
                foreach (var entry in guard.Look(now, processes, Convert.ToInt64(frame["committed"]), Convert.ToInt64(frame["limit"]), orca))
                {
                    var line = new Dictionary<string, object>();
                    line["at"] = now;
                    foreach (var pair in entry) line[pair.Key] = pair.Value;
                    output.WriteLine(Json.Serialize(line));
                }
            }
            var chosen = new Dictionary<string, object>();
            var members = new List<object>();
            foreach (var member in guard.Members)
            {
                members.Add(new Dictionary<string, object> { { "pid", member.Pid }, { "job", member.Chat }, { "agentItself", member.Own } });
            }
            chosen["event"] = "members";
            chosen["members"] = members;
            output.WriteLine(Json.Serialize(chosen));
            return 0;
        }

        static string Text(Dictionary<string, object> entry, string key)
        {
            object value;
            return entry.TryGetValue(key, out value) ? Convert.ToString(value) : "";
        }
    }
}
