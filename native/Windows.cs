using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

static class WindowsFiles {
    const uint Attributes = 0x80, List = 1, Read = 0x80000000, Delete = 0x10000;
    const uint ShareRead = 1, ShareWrite = 2, DirectoryFlag = 0x02000000, ReparseFlag = 0x00200000;
    const uint Unsafe = 0x4 | 0x2 | 0x100 | 0x400 | 0x1000 | 0x40000 | 0x400000;
    const uint DirectoryAttribute = 0x10;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16000000 };
    static readonly List<SafeFileHandle> Pins = new List<SafeFileHandle>();

    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        public uint Flags, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh,
            Volume, SizeHigh, SizeLow, Links, IdHigh, IdLow;
        public string Id { get { return Volume.ToString("x8") + ":" + IdHigh.ToString("x8") + IdLow.ToString("x8"); } }
        public long Size { get { return ((long)SizeHigh << 32) | SizeLow; } }
        public long Created { get { return ((long)CreationHigh << 32) | CreationLow; } }
        public long Written { get { return ((long)WriteHigh << 32) | WriteLow; } }
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Unicode {
        public ushort Length, MaximumLength;
        public IntPtr Buffer;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ObjectAttributes {
        public int Length;
        public IntPtr RootDirectory, ObjectName;
        public uint Attributes;
        public IntPtr SecurityDescriptor, SecurityQualityOfService;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IoStatus { public IntPtr Status, Information; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string name, uint access, uint sharing, IntPtr security,
        uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle handle, int cls, out uint info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetFileInformationByHandleEx(SafeFileHandle handle, int cls, IntPtr info, uint length);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern uint GetDriveType(string root);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern uint QueryDosDevice(string name, StringBuilder target, int capacity);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern uint GetFinalPathNameByHandle(SafeFileHandle handle, StringBuilder path, int length, uint flags);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle handle, uint code, byte[] input, int inputLength,
        byte[] output, int outputLength, out int returned, IntPtr overlapped);
    [DllImport("ntdll.dll")]
    static extern int NtCreateFile(out SafeFileHandle handle, uint access, ref ObjectAttributes attr,
        out IoStatus status, IntPtr size, uint fileAttributes, uint share, uint disposition,
        uint options, IntPtr ea, uint eaLength);
    [DllImport("ntdll.dll")]
    static extern int NtSetInformationFile(SafeFileHandle file, out IoStatus status, IntPtr info, uint size, int cls);
    [DllImport("ntdll.dll")]
    static extern uint RtlNtStatusToDosError(int value);

    static Info Stat(SafeFileHandle handle) {
        Info result;
        if (!GetFileInformationByHandle(handle, out result)) throw new Win32Exception();
        return result;
    }
    static void Check(Info info, bool directory) {
        if ((info.Flags & Unsafe) != 0 || ((info.Flags & DirectoryAttribute) != 0) != directory ||
            (!directory && info.Links != 1)) throw new InvalidOperationException("UNSAFE_ENTRY");
    }
    static void CheckDirectory(SafeFileHandle handle, bool ancestor = false) {
        var info = Stat(handle);
        if (ancestor) info.Flags &= ~6u;
        Check(info, true);
        uint flags;
        // FileCaseSensitiveInfo. Unknown capability is treated as unsupported.
        if (!GetFileInformationByHandleEx(handle, 23, out flags, 4) || flags != 0)
            throw new InvalidOperationException("UNSUPPORTED_DIRECTORY");
    }
    static string FinalPath(SafeFileHandle handle) {
        var path = new StringBuilder(32768);
        uint length = GetFinalPathNameByHandle(handle, path, path.Capacity, 0);
        if (length == 0 || length >= path.Capacity) throw new InvalidOperationException("UNVERIFIED_PATH");
        return path.ToString();
    }
    static SafeFileHandle Open(string name, uint access, uint share) {
        var handle = CreateFile(name, access, share, IntPtr.Zero, 3, DirectoryFlag | ReparseFlag, IntPtr.Zero);
        if (handle.IsInvalid) { int code = Marshal.GetLastWin32Error(); handle.Dispose(); throw new Win32Exception(code); }
        return handle;
    }
    static void Leaf(string name) {
        if (String.IsNullOrEmpty(name) || name.Length > 255 || name.EndsWith(".") || name.EndsWith(" ") ||
            name.Any(c => c < 32 || c == 127 || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            System.Text.RegularExpressions.Regex.IsMatch(name,
                @"^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³]) *(?:\.|$)",
                System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant))
            throw new InvalidOperationException("UNSAFE_NAME");
    }
    static SafeFileHandle Root(string path) {
        string volume = Path.GetPathRoot(path);
        if (volume == null || volume.Length != 3 || volume[1] != ':' || path.Length <= 3 ||
            Path.GetFullPath(path) != path || GetDriveType(volume) != 3 ||
            !String.Equals(new DriveInfo(volume).DriveFormat, "NTFS", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("UNSUPPORTED_VOLUME");
        var device = new StringBuilder(1024);
        if (QueryDosDevice(volume.Substring(0, 2), device, device.Capacity) == 0 ||
            !device.ToString().StartsWith(@"\Device\HarddiskVolume", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("UNSUPPORTED_VOLUME");
        using (var disk = Open(@"\\.\" + volume.Substring(0, 2), 0, ShareRead | ShareWrite)) {
            var output = new byte[1024];
            int returned;
            if (!DeviceIoControl(disk, 0x2d1400, new byte[12], 12, output, output.Length, out returned, IntPtr.Zero) ||
                returned < 36 || output[10] != 0 || !new uint[] { 3, 8, 10, 11, 17, 18, 19 }.Contains(BitConverter.ToUInt32(output, 28)))
                throw new InvalidOperationException("UNVERIFIED_DEVICE");
            var hotplug = new byte[8];
            if (!DeviceIoControl(disk, 0x2d0c14, null, 0, hotplug, hotplug.Length, out returned, IntPtr.Zero) ||
                returned < 8 || hotplug[4] != 0 || hotplug[5] != 0 || hotplug[6] != 0)
                throw new InvalidOperationException("UNVERIFIED_DEVICE");
        }
        string current = volume;
        var pinned = Open(volume, List | Attributes, ShareRead | ShareWrite);
        Pins.Add(pinned);
        CheckDirectory(pinned, true);
        foreach (string component in path.Substring(3).Split('\\')) {
            current = Path.Combine(current, component);
            pinned = Relative(pinned, component, List | Attributes, ShareRead | ShareWrite, true, false);
            Pins.Add(pinned);
            CheckDirectory(pinned, current != path);
        }
        if (!String.Equals(FinalPath(pinned).Substring(4), path, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("UNVERIFIED_PATH");
        return pinned;
    }
    static SafeFileHandle Relative(SafeFileHandle parent, string leaf, uint access, uint share, bool directory, bool create) {
        Leaf(leaf);
        var name = Marshal.StringToHGlobalUni(leaf);
        var descriptor = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Unicode)));
        try {
            Marshal.StructureToPtr(new Unicode { Length = (ushort)(leaf.Length * 2),
                MaximumLength = (ushort)((leaf.Length + 1) * 2), Buffer = name }, descriptor, false);
            var attr = new ObjectAttributes { Length = Marshal.SizeOf(typeof(ObjectAttributes)),
                RootDirectory = parent.DangerousGetHandle(), ObjectName = descriptor, Attributes = 0x40 };
            IoStatus io;
            SafeFileHandle handle;
            int result = NtCreateFile(out handle, access | 0x100000, ref attr, out io, IntPtr.Zero, 0, share,
                create ? 2u : 1u, 0x20u | ReparseFlag | (directory ? 1u : 0x40u), IntPtr.Zero, 0);
            if (result < 0) { if (handle != null) handle.Dispose(); throw new Win32Exception((int)RtlNtStatusToDosError(result)); }
            return handle;
        } finally { Marshal.FreeHGlobal(descriptor); Marshal.FreeHGlobal(name); }
    }
    static object Record(Info info, string hash) {
        return new { id = info.Id, bytes = info.Size.ToString(), created = info.Created.ToString(),
            modified = info.Written.ToString(), flags = info.Flags, hash = hash };
    }
    static string Digest(SafeFileHandle handle) {
        using (var duplicate = new SafeFileHandle(handle.DangerousGetHandle(), false))
        using (var stream = new FileStream(duplicate, FileAccess.Read, 1024 * 1024, false))
        using (var sha = SHA256.Create()) {
            return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
        }
    }
    static bool Same(Info a, Info b) {
        return a.Id == b.Id && a.Created == b.Created && a.Written == b.Written &&
            a.Size == b.Size && a.Flags == b.Flags && a.Links == b.Links;
    }
    static void Rename(SafeFileHandle source, SafeFileHandle targetDir, string name) {
        Leaf(name);
        // FILE_RENAME_INFORMATION, x64. ReplaceIfExists and padding remain zero.
        byte[] buffer = new byte[20 + name.Length * 2 + 2];
        Buffer.BlockCopy(BitConverter.GetBytes(targetDir.DangerousGetHandle().ToInt64()), 0, buffer, 8, 8);
        Buffer.BlockCopy(BitConverter.GetBytes(name.Length * 2), 0, buffer, 16, 4);
        Buffer.BlockCopy(Encoding.Unicode.GetBytes(name), 0, buffer, 20, name.Length * 2);
        var memory = Marshal.AllocHGlobal(buffer.Length);
        try {
            Marshal.Copy(buffer, 0, memory, buffer.Length);
            IoStatus io;
            int status = NtSetInformationFile(source, out io, memory, (uint)buffer.Length, 10);
            if (status < 0) throw new Win32Exception((int)RtlNtStatusToDosError(status));
        } finally { Marshal.FreeHGlobal(memory); }
    }
    static SafeFileHandle Child(SafeFileHandle root, string name, bool create) {
        var handle = Relative(root, name, List | Attributes, ShareRead | ShareWrite, true, create);
        try {
            CheckDirectory(handle);
            if (!String.Equals(Path.GetFileName(FinalPath(handle)), name, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("UNVERIFIED_PATH");
            return handle;
        } catch { handle.Dispose(); throw; }
    }
    static bool Missing(Win32Exception e) { return e.NativeErrorCode == 2 || e.NativeErrorCode == 3; }
    static void Reply(object data) { Console.WriteLine(Json.Serialize(data)); Console.Out.Flush(); }
    static bool Absent(SafeFileHandle directory, string name) {
        try { using (var handle = Relative(directory, name, Attributes, ShareRead | ShareWrite | 4, false, false)) return false; }
        catch (Win32Exception e) { if (Missing(e)) return true; if (e.NativeErrorCode == 267) return false; throw; }
    }
    static IEnumerable<Tuple<string, uint>> Enumerate(SafeFileHandle root) {
        const int capacity = 65536;
        const int header = 68;
        var memory = Marshal.AllocHGlobal(capacity);
        try {
            for (;;) {
                if (!GetFileInformationByHandleEx(root, 14, memory, capacity)) {
                    int error = Marshal.GetLastWin32Error();
                    if (error == 18) yield break;
                    throw new Win32Exception(error);
                }
                int offset = 0;
                for (;;) {
                    int next = Marshal.ReadInt32(memory, offset);
                    uint flags = unchecked((uint)Marshal.ReadInt32(memory, offset + 56));
                    int length = Marshal.ReadInt32(memory, offset + 60);
                    if (length <= 0 || length % 2 != 0 || length > capacity - offset - header)
                        throw new InvalidOperationException("UNVERIFIED_DIRECTORY_ENTRY");
                    string name = Marshal.PtrToStringUni(IntPtr.Add(memory, offset + header), length / 2);
                    if (name != "." && name != "..") yield return Tuple.Create(name, flags);
                    if (next == 0) break;
                    if (next < header + length || next > capacity - offset - header)
                        throw new InvalidOperationException("UNVERIFIED_DIRECTORY_ENTRY");
                    offset += next;
                }
            }
        } finally { Marshal.FreeHGlobal(memory); }
    }
    static void DemoFile(SafeFileHandle parent, string name, string text) {
        // FILE_CREATE is exclusive. The fixture never opens an existing leaf for writing.
        using (var file = Relative(parent, name, 0x40000000u | Attributes, 0, false, true)) {
            Check(Stat(file), false);
            using (var stream = new FileStream(file, FileAccess.Write)) {
                byte[] bytes = Encoding.ASCII.GetBytes(text);
                stream.Write(bytes, 0, bytes.Length);
            }
        }
    }
    static void CreateDemo(string path, string name) {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var temp = Path.Combine(local, "Temp");
        if (String.IsNullOrEmpty(local) ||
            !(String.Equals(path, temp, StringComparison.OrdinalIgnoreCase) ||
              path.StartsWith(temp + "\\", StringComparison.OrdinalIgnoreCase)) ||
            !System.Text.RegularExpressions.Regex.IsMatch(name, @"^FilePilot-demo-[a-f0-9]{32}$"))
            throw new InvalidOperationException("UNVERIFIED_TEMP");
        // Root checks the volume, resolves each component without following links and
        // holds the chain without delete sharing until the entire fixture is complete.
        var parent = Root(path);
        using (var folder = Child(parent, name, true))
        using (var docs = Child(folder, "Documents", true))
        using (var nested = Child(folder, "Nested", true)) {
            DemoFile(folder, "alpha.pdf", "AAAA");
            DemoFile(folder, "copy.PDF", "AAAA");
            DemoFile(folder, "photo.png", "BBBB");
            DemoFile(folder, "clip.mp4", "CCCCCCCC");
            DemoFile(folder, "song.mp3", "DDD");
            DemoFile(folder, "bundle.zip", "EEEEEE");
            DemoFile(folder, "setup.exe", "FFFFFFF");
            DemoFile(folder, "notes.txt", "GGGGG");
            DemoFile(folder, "mystery.zzz", "HH");
            DemoFile(folder, "private.txt", "III");
            DemoFile(folder, "partial.crdownload", "JJ");
            DemoFile(docs, "ALPHA.PDF", "K");
            DemoFile(nested, "untouched.txt", "L");
            Reply(new { id = Stat(folder).Id });
        }
    }
    static void Run(string[] args) {
        string action = args[0], path = args[1];
        if (action == "demo") { CreateDemo(path, args[2]); return; }
        var root = Root(path);
        var identity = Stat(root).Id;
        if (action == "root") { Reply(new { id = identity }); return; }
        if (identity != args[2]) throw new InvalidOperationException("STALE_ROOT");
        if (action == "scan") {
            var rows = new List<object>();
            int visited = 0;
            foreach (var entry in Enumerate(root).Take(10001)) {
                if (++visited > 10000) break;
                string name = entry.Item1;
                try {
                    if ((entry.Item2 & Unsafe) != 0) throw new InvalidOperationException("UNSAFE_ENTRY");
                    if ((entry.Item2 & DirectoryAttribute) != 0) continue;
                    using (var handle = Relative(root, name, Attributes, ShareRead | ShareWrite, false, false)) {
                        var info = Stat(handle);
                        Check(info, false);
                        rows.Add(new { name = name, file = Record(info, null) });
                    }
                } catch (Exception e) {
                    if (!(e is IOException || e is UnauthorizedAccessException ||
                        e is Win32Exception || e is InvalidOperationException || e is ArgumentException)) throw;
                    rows.Add(new { name = name, error = e is Win32Exception ? Error(e) : "UNSAFE_OR_UNREADABLE" });
                }
            }
            Reply(new { rows = rows, complete = visited <= 10000 });
            return;
        }
        string child = args[3], leaf = args[4];
        Leaf(leaf);
        if (action == "original") { Reply(new { occupied = !Absent(root, leaf) }); return; }
        if (action == "probe") {
            SafeFileHandle directory;
            try { directory = Child(root, child, false); }
            catch (Win32Exception e) { if (!Missing(e)) throw; Reply(new { parent = "", occupied = false }); return; }
            using (directory) Reply(new { parent = Stat(directory).Id, occupied = !Absent(directory, leaf) });
            return;
        }
        if (action == "create") {
            using (var directory = Child(root, child, true)) Reply(new { id = Stat(directory).Id });
            return;
        }
        bool reverse = action == "undo";
        using (var directory = child == "" ? null : Child(root, child, false)) {
            if (directory != null && Stat(directory).Id != args[5]) throw new InvalidOperationException("STALE_DIRECTORY");
            var from = reverse || (action == "hash" && directory != null) ? directory : root;
            var to = reverse ? root : directory;
            bool mutation = action == "move" || reverse;
            var source = Relative(from, leaf, Read | Attributes | (mutation ? Delete : 0), ShareRead, false, false);
            Info before;
            string hash;
            using (source) {
                before = Stat(source); Check(before, false);
                if (!String.Equals(Path.GetFileName(FinalPath(source)), leaf, StringComparison.Ordinal))
                    throw new InvalidOperationException("STALE_FILE");
                hash = Digest(source);
                if (!Same(before, Stat(source))) throw new InvalidOperationException("CHANGED_FILE");
                if (!mutation) { Reply(Record(before, hash)); return; }
                if (before.Id != args[6] || before.Created.ToString() != args[7] ||
                    before.Written.ToString() != args[8] || before.Size.ToString() != args[9] ||
                    hash != args[10] || before.Flags.ToString() != args[11]) throw new InvalidOperationException("STALE_FILE");
                if (!Absent(to, leaf)) throw new InvalidOperationException("COLLISION");
                for (int i = 0; i < Pins.Count; i++) CheckDirectory(Pins[i], i + 1 < Pins.Count);
                CheckDirectory(directory);
                Rename(source, to, leaf);
                // Keep the renamed object pinned. NTFS may carry forward creation time from a prior name.
                try {
                    if (!Absent(from, leaf)) throw new InvalidOperationException("OLD_NAME_PRESENT");
                    using (var result = Relative(to, leaf, Read | Attributes, ShareRead | 4, false, false)) {
                        var after = Stat(result);
                        Check(after, false);
                        if (before.Id != after.Id || before.Size != after.Size)
                            throw new InvalidOperationException("VERIFY_IDENTITY");
                        if (Digest(result) != hash || !Same(after, Stat(result)))
                            throw new InvalidOperationException("VERIFY_BYTES");
                        Reply(new { file = Record(after, hash) });
                    }
                } catch (Exception error) { throw new InvalidOperationException("RECOVERY_REQUIRED_" + Error(error)); }
            }
        }
    }
    static string Error(Exception error) {
        var win = error as Win32Exception;
        if (win != null) return "WINDOWS_" + win.NativeErrorCode;
        if (error is InvalidOperationException) return error.Message;
        return "IO_FAILURE";
    }
    static int Main(string[] args) {
        Console.OutputEncoding = new UTF8Encoding(false);
        try { Run(args); return 0; }
        catch (Exception error) { Reply(new { error = Error(error) }); return 1; }
        finally { foreach (var handle in Enumerable.Reverse(Pins)) handle.Dispose(); }
    }
}
