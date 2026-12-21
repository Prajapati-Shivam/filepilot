using System;
using System.IO;
using System.Text.RegularExpressions;

static class LockFixture {
    static int Main(string[] args) {
        if (args.Length != 1) return 2;
        string temp = Path.GetFullPath(Path.GetTempPath());
        string file = Path.GetFullPath(args[0]);
        if (!file.StartsWith(temp, StringComparison.OrdinalIgnoreCase) ||
            !Regex.IsMatch(file.Substring(temp.Length), @"^FilePilot-QA-[A-Za-z0-9]+\\selected\\locked\.txt$"))
            return 2;
        using (var locked = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.None)) {
            Console.WriteLine("locked");
            Console.ReadLine();
        }
        return 0;
    }
}
