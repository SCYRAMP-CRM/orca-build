// Which programs belong to which chat, what they add up to, and what a guard would have done.
// It decides and records only: nothing in this program ends, limits or changes another process.
// Kept free of Windows calls so numbers can be replayed through it. C# 5, for the .NET Framework compiler.
using System;
using System.Collections.Generic;

namespace OrcaAgentMemory
{
    public sealed class Proc
    {
        public int Pid;
        public int Parent;
        public long Start;
        public long Private;
        public string Path = "";
        public string Command = "";
    }

    public sealed class Options
    {
        public long PerChatBytes;
        public long AllBytes;
        public long FreeBytes;
    }

    public sealed class Member
    {
        public int Pid;
        public int Parent;
        public long Start;
        public long Private;
        public string Chat;
        public string Path = "";
        public string Command = "";
        /// Started by the server for this chat.
        public bool Root;
        /// The chat's own agent: the root, and what a launcher started in its place.
        public bool Own;
    }

    sealed class Ended
    {
        public long Start;
        /// When a look first found it gone, so it had ended by then.
        public long GoneBy;
        public string Chat;
    }

    sealed class Sums
    {
        public long Bytes;
        public long Peak;
        public long Written;
        public bool Warned;
        public bool Running;
    }

    public sealed class Guard
    {
        const long Gigabyte = 1L << 30;
        const long PeakStep = 256L << 20;
        /// A launcher (node, cmd) starts the agent it stands for within this long.
        const long LaunchWindowMs = 10000;

        public readonly Options Options;
        readonly Action<Proc> describe;
        readonly Dictionary<int, Member> members = new Dictionary<int, Member>();
        readonly Dictionary<int, Ended> ended = new Dictionary<int, Ended>();
        readonly Dictionary<string, Sums> chats = new Dictionary<string, Sums>();
        readonly Sums all = new Sums();
        readonly List<Member> waiting = new List<Member>();
        readonly HashSet<string> named = new HashSet<string>();
        long pcWritten;
        bool low;

        /// Root processes that are no longer running, for the server to forget.
        public readonly List<int> GoneRoots = new List<int>();

        public Guard(Options options, Action<Proc> describe)
        {
            Options = options;
            this.describe = describe;
        }

        public IEnumerable<Member> Members { get { return members.Values; } }

        /// A program of a chat, by process id and start time: root when the server started it.
        public void Track(string chat, int pid, long start, bool root)
        {
            waiting.Add(new Member { Chat = chat, Pid = pid, Start = start, Root = root });
        }

        public List<Dictionary<string, object>> Look(
            long now, IList<Proc> processes, long committed, long limit, ICollection<int> orcaPids)
        {
            var events = new List<Dictionary<string, object>>();
            var byPid = new Dictionary<int, Proc>(processes.Count);
            foreach (var process in processes) byPid[process.Pid] = process;

            Forget(byPid, now);
            Claim(byPid, now);
            Spread(processes, byPid);
            LeaveOrcaOut(orcaPids);
            MarkOwn();
            Add(now, events);
            Watch(now, committed, limit, events);
            return events;
        }

        void Forget(Dictionary<int, Proc> byPid, long now)
        {
            var gone = new List<Member>();
            foreach (var member in members.Values)
            {
                Proc process;
                if (byPid.TryGetValue(member.Pid, out process) && process.Start == member.Start)
                {
                    member.Private = process.Private;
                }
                else gone.Add(member);
            }
            foreach (var member in gone)
            {
                members.Remove(member.Pid);
                ended[member.Pid] = new Ended { Start = member.Start, GoneBy = now, Chat = member.Chat };
                if (member.Root) GoneRoots.Add(member.Pid);
            }
        }

        /// Takes up the programs named since the last look.
        void Claim(Dictionary<int, Proc> byPid, long now)
        {
            foreach (var wanted in waiting)
            {
                Proc process;
                if (byPid.TryGetValue(wanted.Pid, out process) && process.Start == wanted.Start)
                {
                    Member known;
                    if (members.TryGetValue(wanted.Pid, out known))
                    {
                        known.Root |= wanted.Root;
                        continue;
                    }
                    var member = Join(process, wanted.Chat);
                    member.Root = wanted.Root;
                }
                else
                {
                    // Already over: what it started is still the chat's.
                    ended[wanted.Pid] = new Ended { Start = wanted.Start, GoneBy = now, Chat = wanted.Chat };
                    if (wanted.Root) GoneRoots.Add(wanted.Pid);
                }
            }
            waiting.Clear();
        }

        Member Join(Proc process, string chat)
        {
            describe(process);
            var member = new Member
            {
                Pid = process.Pid,
                Parent = process.Parent,
                Start = process.Start,
                Private = process.Private,
                Path = process.Path,
                Command = process.Command,
                Chat = chat
            };
            members[member.Pid] = member;
            ended.Remove(member.Pid);
            return member;
        }

        /// A program belongs to the chat its parent belongs to, also when the parent has since ended.
        void Spread(IList<Proc> processes, Dictionary<int, Proc> byPid)
        {
            bool grew = true;
            while (grew)
            {
                grew = false;
                foreach (var process in processes)
                {
                    if (process.Pid == 0 || members.ContainsKey(process.Pid)) continue;
                    Member parent;
                    Ended old;
                    Proc running;
                    if (members.TryGetValue(process.Parent, out parent) && parent.Start <= process.Start)
                    {
                        Join(process, parent.Chat);
                        grew = true;
                    }
                    else if (ended.TryGetValue(process.Parent, out old)
                        && old.Start <= process.Start
                        && process.Start <= old.GoneBy
                        // A running holder of that number, older than this program, is its real parent.
                        && !(byPid.TryGetValue(process.Parent, out running) && running.Start <= process.Start))
                    {
                        Join(process, old.Chat);
                        grew = true;
                    }
                }
            }
        }

        static bool IsOrcaItself(Member member)
        {
            string command = member.Command;
            return command.IndexOf("orcad-server.js", StringComparison.OrdinalIgnoreCase) >= 0
                || command.IndexOf("daemon-entry.js", StringComparison.OrdinalIgnoreCase) >= 0
                || command.IndexOf("daemon-relay-entry.js", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        /// The server, the terminal daemon and everything under them are not a chat's, even when a chat started them.
        void LeaveOrcaOut(ICollection<int> orcaPids)
        {
            var out_ = new List<int>();
            foreach (var member in members.Values)
            {
                var at = member;
                for (int depth = 0; depth < 64; depth++)
                {
                    if (orcaPids.Contains(at.Pid) || IsOrcaItself(at))
                    {
                        out_.Add(member.Pid);
                        break;
                    }
                    Member up;
                    // A program the server started for a chat is that chat's, whatever started the server.
                    if (at.Root || !members.TryGetValue(at.Parent, out up) || up.Start > at.Start) break;
                    at = up;
                }
            }
            foreach (var pid in out_) members.Remove(pid);
        }

        static string FileName(string path)
        {
            int slash = path.LastIndexOf('\\');
            return (slash < 0 ? path : path.Substring(slash + 1)).ToLowerInvariant();
        }

        void MarkOwn()
        {
            var order = new List<Member>(members.Values);
            order.Sort(delegate(Member a, Member b) { return a.Start != b.Start ? a.Start.CompareTo(b.Start) : a.Pid.CompareTo(b.Pid); });
            var first = new HashSet<int>();
            foreach (var member in order)
            {
                if (member.Root) member.Own = true;
                Member parent;
                if (!members.TryGetValue(member.Parent, out parent) || parent.Start > member.Start) continue;
                bool earliest = first.Add(parent.Pid);
                if (!parent.Own) continue;
                string above = FileName(parent.Path);
                bool launcher = above == "node.exe" || above == "cmd.exe";
                if ((above.Length > 0 && above == FileName(member.Path) && !launcher)
                    || (launcher && earliest && member.Start - parent.Start <= LaunchWindowMs))
                {
                    member.Own = true;
                }
            }
        }

        void Add(long now, List<Dictionary<string, object>> events)
        {
            foreach (var sums in chats.Values) sums.Bytes = 0;
            long total = 0;
            var live = new HashSet<string>();
            foreach (var member in members.Values)
            {
                Sums sums;
                if (!chats.TryGetValue(member.Chat, out sums)) chats[member.Chat] = sums = new Sums();
                sums.Bytes += member.Private;
                total += member.Private;
                live.Add(member.Chat);
            }
            foreach (var chat in chats)
            {
                var sums = chat.Value;
                if (live.Contains(chat.Key))
                {
                    sums.Running = true;
                    Measure(chat.Key, sums, Options.PerChatBytes, events);
                }
                else if (sums.Running)
                {
                    sums.Running = false;
                    sums.Warned = false;
                    events.Add(Event("ended", "chat", chat.Key, "peakBytes", sums.Peak));
                }
            }
            all.Bytes = total;
            Measure(null, all, Options.AllBytes, events);
        }

        /// chat null is all chats together.
        void Measure(string chat, Sums sums, long warnAt, List<Dictionary<string, object>> events)
        {
            if (sums.Bytes > sums.Peak) sums.Peak = sums.Bytes;
            if (sums.Peak >= sums.Written + PeakStep)
            {
                sums.Written = sums.Peak;
                events.Add(Event(chat == null ? "all-peak" : "chat-peak", "chat", chat, "peakBytes", sums.Peak));
            }
            if (sums.Bytes > warnAt)
            {
                if (!sums.Warned)
                {
                    sums.Warned = true;
                    events.Add(Event("would-warn", "chat", chat, "bytes", sums.Bytes, "warnAtBytes", warnAt));
                }
            }
            else if (sums.Bytes < warnAt - warnAt / 10) sums.Warned = false;
        }

        void Watch(long now, long committed, long limit, List<Dictionary<string, object>> events)
        {
            if (committed >= pcWritten + Gigabyte)
            {
                pcWritten = committed;
                events.Add(Event("pc-peak", "committedBytes", committed, "limitBytes", limit));
            }
            long free = limit - committed;
            if (free >= Options.FreeBytes)
            {
                if (free >= Options.FreeBytes + 2 * Gigabyte)
                {
                    low = false;
                    named.Clear();
                }
                return;
            }
            if (!low)
            {
                low = true;
                events.Add(Event("low-memory", "freeBytes", free, "limitBytes", limit));
            }
            var choice = Choose();
            if (choice != null && named.Add(choice.Pid + ":" + choice.Start))
            {
                events.Add(Event("would-end", "chat", choice.Chat, "pid", choice.Pid, "path", choice.Path,
                    "bytes", choice.Private, "agentItself", choice.Own, "freeBytes", free));
            }
        }

        /// The largest program a chat started; a chat's own agent only when there is nothing else.
        public Member Choose()
        {
            Member other = null, own = null;
            foreach (var member in members.Values)
            {
                if (member.Private <= 0) continue;
                if (member.Own) own = Larger(own, member);
                else other = Larger(other, member);
            }
            return other ?? own;
        }

        static Member Larger(Member a, Member b)
        {
            if (a == null) return b;
            return b.Private > a.Private || (b.Private == a.Private && b.Pid < a.Pid) ? b : a;
        }

        static Dictionary<string, object> Event(string name, params object[] pairs)
        {
            var entry = new Dictionary<string, object>();
            entry["event"] = name;
            for (int i = 0; i + 1 < pairs.Length; i += 2) entry[(string)pairs[i]] = pairs[i + 1];
            return entry;
        }
    }
}
