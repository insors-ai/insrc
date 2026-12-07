/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Read-only Windows observation worker. The S1 bootstrap owner authenticates this
// image before launch. This worker cannot install, enroll or execute Linux code.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace Insrc.Wsl {
 public static class Observer {
  const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Lxss";
  const int MaximumWireBytes = 65536;
  static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);
  [DllImport("ole32.dll")] static extern int CoInitializeEx(IntPtr reserved, uint mode);
  [DllImport("ole32.dll")] static extern int CoInitializeSecurity(IntPtr sd, int count, IntPtr services, IntPtr reserved, uint authentication, uint impersonation, IntPtr list, uint capabilities, IntPtr reserved3);
  [DllImport("ole32.dll")] static extern void CoUninitialize();
  [DllImport("api-ms-win-wsl-api-l1-1-0.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
  static extern int WslGetDistributionConfiguration(string name, out uint version, out uint uid, out uint flags, out IntPtr environment, out uint count);
  [DllImport("kernel32.dll", EntryPoint="CreateFileW", CharSet=CharSet.Unicode, SetLastError=true, ExactSpelling=true)]
  static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int kind, IntPtr data, uint length);
  [DllImport("advapi32.dll", EntryPoint="RegQueryInfoKeyW", CharSet=CharSet.Unicode, ExactSpelling=true)]
  static extern int RegQueryInfoKey(SafeRegistryHandle key, IntPtr className, IntPtr classLength, IntPtr reserved, IntPtr subkeys, IntPtr maxSubkey, IntPtr maxClass, IntPtr values, IntPtr maxValueName, IntPtr maxValue, IntPtr securityLength, out long lastWrite);

  sealed class Observation : IDisposable {
   internal readonly List<SafeFileHandle> Handles = new List<SafeFileHandle>();
   internal RegistryKey Registration;
   internal readonly SortedDictionary<string,object> Data = new SortedDictionary<string,object>(StringComparer.Ordinal);
   public void Dispose() { foreach (SafeFileHandle handle in Handles) handle.Dispose(); Handles.Clear(); if (Registration != null) Registration.Dispose(); }
  }
  static string Json(object value) {
   JavaScriptSerializer serializer = new JavaScriptSerializer();
   serializer.MaxJsonLength = MaximumWireBytes; serializer.RecursionLimit = 16;
   string json = serializer.Serialize(value);
   if (Utf8.GetByteCount(json) > MaximumWireBytes) throw new InvalidDataException("output-limit");
   return json;
  }
  static void Emit(object value) { Console.WriteLine(Json(value)); Console.Out.Flush(); }
  static string Text(object value, int maximum) {
   string text = value as string;
   if (String.IsNullOrEmpty(text) || text.Length > maximum) throw new InvalidDataException("registration-layout");
   // Reject invalid Unicode as well as control characters before encoding/output.
   Utf8.GetByteCount(text);
   foreach (char c in text) if (Char.IsControl(c)) throw new InvalidDataException("registration-layout");
   return text;
  }
  static string Distribution(string encoded) {
   if (encoded.Length > 2048) throw new InvalidDataException("request-limit");
   byte[] bytes = Convert.FromBase64String(encoded);
   if (Convert.ToBase64String(bytes) != encoded) throw new InvalidDataException("request-encoding");
   return Text(Utf8.GetString(bytes), 256);
  }
  static uint UInt32Value(RegistryKey key, string name) {
   if (key.GetValueKind(name) != RegistryValueKind.DWord) throw new InvalidDataException("registration-layout");
   object value = key.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames);
   if (!(value is int)) throw new InvalidDataException("registration-layout");
   return unchecked((uint)(int)value);
  }
  static string StringValue(RegistryKey key, string name) {
   if (key.GetValueKind(name) != RegistryValueKind.String) throw new InvalidDataException("registration-layout");
   return Text(key.GetValue(name, null, RegistryValueOptions.DoNotExpandEnvironmentNames), 4096);
  }
  static byte[] Information(SafeFileHandle handle, int kind, int length) {
   IntPtr memory = Marshal.AllocHGlobal(length);
   try {
    if (!GetFileInformationByHandleEx(handle, kind, memory, (uint)length)) throw new Win32Exception(Marshal.GetLastWin32Error());
    byte[] bytes = new byte[length]; Marshal.Copy(memory, bytes, 0, length); return bytes;
   } finally { Marshal.FreeHGlobal(memory); }
  }
  static string Pin(Observation observation, string path, bool directory) {
   SafeFileHandle handle = CreateFile(path, 0, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero); // OPEN_EXISTING, OPEN_REPARSE_POINT, BACKUP_SEMANTICS
   if (handle.IsInvalid) { int error=Marshal.GetLastWin32Error(); handle.Dispose(); throw new Win32Exception(error); }
   observation.Handles.Add(handle);
   uint attributes = BitConverter.ToUInt32(Information(handle, 9, 8), 0);
   if ((attributes & 0x400) != 0 || ((attributes & 0x10) != 0) != directory) throw new InvalidDataException("backing-reparse-or-type");
   return BitConverter.ToString(Information(handle, 18, 24)).Replace("-", "").ToLowerInvariant();
  }
  static string[] Backing(Observation observation, string basePath, string filename) {
   // V1 admits local drive paths only. Device/UNC/relative/expanded and
   // unrecognised registration layouts remain explicitly unavailable.
   string path = basePath;
   if (path.StartsWith(@"\\?\", StringComparison.Ordinal)) path = path.Substring(4);
   if (path.Length < 3 || !Char.IsLetter(path[0]) || path[1] != ':' || path[2] != '\\'
    || path.IndexOfAny(new char[]{'/', ':', '*', '?', '"', '<', '>', '|' }, 2) >= 0
    || path.EndsWith("\\", StringComparison.Ordinal)) throw new InvalidDataException("registration-layout");
   string root = path.Substring(0, 3);
   if (new DriveInfo(root).DriveType != DriveType.Fixed) throw new InvalidDataException("backing-not-local");
   string[] parts = path.Substring(3).Split('\\');
   string current = root;
   List<string> identities = new List<string>();
   identities.Add(Pin(observation, current, true));
   foreach (string part in parts) {
    if (part.Length == 0 || part == "." || part == ".." || part.EndsWith(".", StringComparison.Ordinal) || part.EndsWith(" ", StringComparison.Ordinal)) throw new InvalidDataException("registration-layout");
    current = Path.Combine(current, part); identities.Add(Pin(observation, current, true));
   }
   if (filename != "ext4.vhdx") throw new InvalidDataException("registration-layout");
   observation.Data.Add("backingPath", current);
   observation.Data.Add("parentIdentities", identities.ToArray());
   return new string[]{identities[identities.Count-1], Pin(observation, Path.Combine(current, filename), false)};
  }
  static uint[] Configuration(string name) {
   uint version=0, uid=0, flags=0, count=0; IntPtr environment=IntPtr.Zero;
   int result = WslGetDistributionConfiguration(name, out version, out uid, out flags, out environment, out count);
   try {
    Marshal.ThrowExceptionForHR(result);
    if (version != 2) throw new InvalidDataException("distribution-mode");
    return new uint[]{version, uid, flags};
   } finally {
    // The documented API transfers every string and the pointer array to us.
    if (environment != IntPtr.Zero) {
     for (uint i=0; i<count; ++i) { IntPtr item=Marshal.ReadIntPtr(environment, checked((int)i*IntPtr.Size)); if (item != IntPtr.Zero) Marshal.FreeCoTaskMem(item); }
     Marshal.FreeCoTaskMem(environment);
    }
   }
  }
  static Observation Observe(string requestedName) {
   Observation observation = new Observation();
   try {
    string sid; using (WindowsIdentity identity=WindowsIdentity.GetCurrent()) sid=identity.User.Value;
    using (RegistryKey registrations = Registry.CurrentUser.OpenSubKey(RegistryPath, false)) {
     if (registrations == null) throw new InvalidDataException("registration-unavailable");
     string selected = null;
     string[] names = registrations.GetSubKeyNames();
     if (names.Length > 256) throw new InvalidDataException("registration-limit");
     foreach (string name in names) {
      using (RegistryKey key = registrations.OpenSubKey(name, false)) {
       if (key == null) throw new InvalidDataException("registration-changed");
       object value = key.GetValue("DistributionName", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
       if (value is string && String.Equals((string)value, requestedName, StringComparison.OrdinalIgnoreCase)) {
        if (selected != null || !String.Equals((string)value, requestedName, StringComparison.Ordinal)) throw new InvalidDataException("registration-ambiguous");
        selected = name;
       }
      }
     }
     Guid guid;
     if (selected == null || !Guid.TryParseExact(selected, "B", out guid)) throw new InvalidDataException("registration-unavailable");
     {
      RegistryKey key = registrations.OpenSubKey(selected, false); observation.Registration = key;
      if (key == null || StringValue(key, "DistributionName") != requestedName) throw new InvalidDataException("registration-changed");
      if (UInt32Value(key, "Version") != 2) throw new InvalidDataException("distribution-mode");
      uint defaultUid = UInt32Value(key, "DefaultUid");
      string[] backing = Backing(observation, StringValue(key, "BasePath"), StringValue(key, "VhdFileName"));
      long lastWrite; int error=RegQueryInfoKey(key.Handle, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out lastWrite);
      if (error != 0) throw new Win32Exception(error);
      uint[] configuration = Configuration(requestedName);
      if (configuration[1] != defaultUid) throw new InvalidDataException("registration-changed");
      observation.Data.Add("version", 1); observation.Data.Add("layout", "wsl-registration-vhd-v1");
      observation.Data.Add("windowsOwnerSid", sid); observation.Data.Add("distributionName", requestedName);
      observation.Data.Add("registrationKey", guid.ToString("D"));
      observation.Data.Add("registrationIdentity", "wsl-reg-v1:"+guid.ToString("D")+":"+backing[0]+":"+backing[1]);
      observation.Data.Add("distributionMode", configuration[0]); observation.Data.Add("defaultUid", defaultUid); observation.Data.Add("flags", configuration[2]);
      observation.Data.Add("backingDirectoryIdentity", backing[0]); observation.Data.Add("backingFileIdentity", backing[1]);
     }
    }
    return observation;
   } catch { observation.Dispose(); throw; }
  }
  // The fixed interop helper keeps the original registration/backing handles
  // across the explicit Linux challenge; JSON alone is not a continuity lease.
  public sealed class ContextLease : IDisposable {
   readonly string distribution; readonly Observation retained; readonly int initialized; bool disposed;
   public string Snapshot { get; private set; }
   internal ContextLease(string name) {
    distribution=name;initialized=CoInitializeEx(IntPtr.Zero,2);
    try {
     int security=CoInitializeSecurity(IntPtr.Zero,-1,IntPtr.Zero,IntPtr.Zero,0,3,IntPtr.Zero,32,IntPtr.Zero);
     if(security<0&&security!=unchecked((int)0x80010119))Marshal.ThrowExceptionForHR(security);
     retained=Observe(name);Snapshot=Json(retained.Data);
    } catch {if(retained!=null)retained.Dispose();if(initialized>=0)CoUninitialize();throw;}
   }
   public void Recheck() {
    if(disposed)throw new InvalidDataException("registration-closed");
    long write;int error=RegQueryInfoKey(retained.Registration.Handle,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,out write);
    if(error!=0)throw new InvalidDataException("registration-changed");
    using(Observation fresh=Observe(distribution))if(Json(fresh.Data)!=Snapshot)throw new InvalidDataException("registration-changed");
   }
   public void Dispose(){if(disposed)return;disposed=true;try{retained.Dispose();}finally{if(initialized>=0)CoUninitialize();}}
  }
  public static ContextLease RetainContext(string distribution){return new ContextLease(distribution);}
  // Used by the authenticated PowerShell owner without a host Node dependency.
  public static string QuoteArgument(string argument) {
   if (argument == null || argument.IndexOf('\0') >= 0) throw new InvalidDataException("request-encoding");
   Utf8.GetByteCount(argument);
   if (argument.Length > 0 && argument.IndexOfAny(new char[]{' ', '\t', '\r', '\n', '"'}) < 0) return argument;
   StringBuilder result = new StringBuilder("\""); int slashes=0;
   foreach (char c in argument) {
    if (c == '\\') { ++slashes; continue; }
    if (c == '"') result.Append('\\', slashes*2+1); else result.Append('\\', slashes);
    result.Append(c); slashes=0;
   }
   result.Append('\\', slashes*2); return result.Append('"').ToString();
  }
  public static Task<string> ReadBoundedLineAsync(Stream stream, int maximum) {
   if (maximum < 1 || maximum > MaximumWireBytes) throw new InvalidDataException("output-limit");
   return Task.Run(async () => {
    using (MemoryStream bytes = new MemoryStream()) {
     byte[] one = new byte[1];
     for (int i=0; i<=maximum+1; ++i) {
      int count=await stream.ReadAsync(one, 0, 1).ConfigureAwait(false);
      if (count == 0) throw new EndOfStreamException("probe-output-closed");
      if (one[0] == 10) {
       byte[] line=bytes.ToArray(); int length=line.Length;
       if (length > 0 && line[length-1] == 13) --length;
       if (length == 0 || length > maximum) throw new InvalidDataException("output-limit");
       return Utf8.GetString(line, 0, length);
      }
      bytes.WriteByte(one[0]);
     }
     throw new InvalidDataException("output-limit");
    }
   });
  }
  public static Task<string> ReadBoundedTextAsync(Stream stream, int maximum) {
   if (maximum < 1 || maximum > MaximumWireBytes) throw new InvalidDataException("output-limit");
   return Task.Run(async () => {
    using (MemoryStream bytes=new MemoryStream()) {
     byte[] buffer=new byte[1024]; int count;
     while ((count=await stream.ReadAsync(buffer,0,buffer.Length).ConfigureAwait(false)) != 0) {
      if (bytes.Length+count > maximum) throw new InvalidDataException("output-limit");
      bytes.Write(buffer,0,count);
     }
     return Utf8.GetString(bytes.ToArray());
    }
   });
  }
  [STAThread] public static int Main(string[] args) {
   Console.InputEncoding = Utf8; Console.OutputEncoding = Utf8;
   int initialized = CoInitializeEx(IntPtr.Zero, 2);
   try {
    Marshal.ThrowExceptionForHR(initialized);
    ushort processMachine, nativeMachine;
    if (IntPtr.Size != 8 || !IsWow64Process2(new IntPtr(-1), out processMachine, out nativeMachine) || nativeMachine != 0x8664) throw new InvalidDataException("host-architecture");
    // A general PowerShell host may already have selected identification-only
    // COM security. Do this in our own process, before the WSL API creates COM.
    Marshal.ThrowExceptionForHR(CoInitializeSecurity(IntPtr.Zero, -1, IntPtr.Zero, IntPtr.Zero, 0, 3, IntPtr.Zero, 32, IntPtr.Zero));
    if (args.Length != 2 || args[0] != "observe-v1") throw new InvalidDataException("request-operation");
    string distribution = Distribution(args[1]);
    using (Observation before = Observe(distribution)) {
     Emit(new SortedDictionary<string,object>{{"version",1},{"phase","before"},{"observation",before.Data}});
     // Only the selected owner sends this private fixed control, after its
     // authenticated Linux probe. No arbitrary commands or executable paths.
     Task<string> command = Task.Run(() => {
      StringBuilder line = new StringBuilder();
      for (int i=0; i<16; ++i) { int c=Console.In.Read(); if (c == 10) return line.ToString(); if (c < 32 || c > 126) throw new InvalidDataException("request-operation"); line.Append((char)c); }
      throw new InvalidDataException("request-limit");
     });
     if (!command.Wait(120000)) throw new TimeoutException("observation-owner-timeout");
     if (command.Result == "close-v1") return 0;
     if (command.Result != "recheck-v1") throw new InvalidDataException("request-operation");
     long retainedWrite; int retainedError=RegQueryInfoKey(before.Registration.Handle, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out retainedWrite);
     if (retainedError != 0) throw new InvalidDataException("registration-changed");
     using (Observation after = Observe(distribution)) {
      if (Json(before.Data) != Json(after.Data)) throw new InvalidDataException("registration-changed");
      Emit(new SortedDictionary<string,object>{{"version",1},{"phase","after"},{"observation",after.Data}});
     }
    }
    return 0;
   } catch (Exception error) {
    // Do not echo attacker-controlled names, environment or paths to stdout.
    if (error is AggregateException && ((AggregateException)error).InnerExceptions.Count == 1) error=((AggregateException)error).InnerException;
    bool malformed=error is InvalidDataException || error is FormatException || error is DecoderFallbackException;
    string reason = error is InvalidDataException ? error.Message : malformed ? "request-encoding" : error is TimeoutException ? "timeout" : "native-unavailable";
    Console.Error.WriteLine("insrc WSL observation: "+reason+" (0x"+error.HResult.ToString("x8")+")");
    Emit(new SortedDictionary<string,object>{{"version",1},{"phase",malformed ? "refused" : "unavailable"},{"reason",reason}}); return 2;
   } finally { if (initialized >= 0) CoUninitialize(); }
  }
 }
}
