/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Fixed read-only interop challenge. Compile with observer.cs, selecting this
// entrypoint. No host Node/PowerShell, command string, default distro, or stores.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;
namespace Insrc.Wsl {
 public static class ContextProbe {
  const string SystemWslHash="__INSRC_WSL_SYSTEM_IMAGE_SHA256__";
  const string ConfigHash="__INSRC_WSL_CONFIG_SHA256_OR_ABSENT__";
  const string KernelHash="__INSRC_WSL_KERNEL_IMAGE_SHA256__";
  const string ServiceHash="__INSRC_WSL_SERVICE_IMAGE_SHA256__";
  const string LinuxCode="import os,pwd,json,sys; p=pwd.getpwuid(os.geteuid()); s=os.stat('/'); print(json.dumps(dict(nonce=sys.argv[1],uid=os.getuid(),euid=os.geteuid(),gid=os.getgid(),egid=os.getegid(),user=p.pw_name,home=p.pw_dir,device=str(s.st_dev),inode=str(s.st_ino),mountNamespace=os.readlink('/proc/self/ns/mnt'),bootId=open('/proc/sys/kernel/random/boot_id').read().strip())))";
  static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
  [StructLayout(LayoutKind.Sequential)]struct Basic {public long ProcessTime,JobTime;public uint Flags;public UIntPtr Minimum,Maximum;public uint Limit;public UIntPtr Affinity;public uint Priority,Scheduling;}
  [StructLayout(LayoutKind.Sequential)]struct Io {public ulong A,B,C,D,E,F;}
  [StructLayout(LayoutKind.Sequential)]struct Limits {public Basic Basic;public Io Io;public UIntPtr A,B,C,D;}
  [StructLayout(LayoutKind.Sequential)]struct Accounting {public long A,B,C,D;public uint Faults,Total,Active,Terminated;}
  [DllImport("kernel32.dll",SetLastError=true)]static extern IntPtr CreateJobObject(IntPtr security,string name);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool SetInformationJobObject(IntPtr job,int kind,ref Limits data,uint size);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool TerminateJobObject(IntPtr job,uint code);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool QueryInformationJobObject(IntPtr job,int kind,out Accounting data,uint size,IntPtr returned);
  [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]static extern SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandleEx(SafeFileHandle handle,int kind,IntPtr data,uint size);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool IsWow64Process2(IntPtr process,out ushort machine,out ushort native);
  static readonly List<object> Unclosed=new List<object>();
  static string Hash(Stream f){f.Position=0;using(SHA256 sha=SHA256.Create()){string hash=BitConverter.ToString(sha.ComputeHash(f)).Replace("-","").ToLowerInvariant();f.Position=0;return hash;}}
  static FileStream Pin(string path,string expected,List<SafeFileHandle> pins){
   if(expected.Length!=64)throw new InvalidDataException("interop-image-unqualified");
   string current=Path.GetPathRoot(path);List<string> names=new List<string>();names.Add(current);
   foreach(string part in path.Substring(current.Length).Split('\\')){if(part.Length==0||part=="."||part=="..")throw new InvalidDataException("interop-path");current=Path.Combine(current,part);names.Add(current);}
   for(int i=0;i<names.Count;i++){SafeFileHandle h=CreateFile(names[i],0,i==names.Count-1?1u:3u,IntPtr.Zero,3,0x02200000,IntPtr.Zero);if(h.IsInvalid){h.Dispose();throw new InvalidDataException("interop-image-unavailable");}pins.Add(h);IntPtr p=Marshal.AllocHGlobal(8);try{if(!GetFileInformationByHandleEx(h,9,p,8))throw new InvalidDataException("interop-image-unavailable");uint a=unchecked((uint)Marshal.ReadInt32(p));if((a&0x400)!=0||((a&0x10)!=0)!=(i!=names.Count-1))throw new InvalidDataException("interop-reparse");}finally{Marshal.FreeHGlobal(p);}}
   FileStream stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);try{if(stream.Length<=0||stream.Length>536870912||Hash(stream)!=expected)throw new InvalidDataException("interop-image-drift");return stream;}catch{stream.Dispose();throw;}
  }
  static string Decode(string s){byte[] b=Convert.FromBase64String(s);string v=Utf8.GetString(b);if(Convert.ToBase64String(b)!=s||v.Length<1||v.Length>256)throw new InvalidDataException("interop-request");foreach(char c in v)if(Char.IsControl(c))throw new InvalidDataException("interop-request");return v;}
  static string Json(object value){JavaScriptSerializer j=new JavaScriptSerializer();j.MaxJsonLength=16384;j.RecursionLimit=16;string s=j.Serialize(value);if(Utf8.GetByteCount(s)>16384)throw new InvalidDataException("interop-output");return s;}
  static void Fail(){Console.WriteLine("{\"version\":1,\"phase\":\"unavailable\",\"reason\":\"interop-context\"}");}
  public static int Main(string[] args){
   Console.InputEncoding=Utf8;Console.OutputEncoding=Utf8;
   if(args.Length==6&&args[0]=="--context-worker-v1"){
    try{StringBuilder gate=new StringBuilder();bool end=false;for(int i=0;i<20;++i){int c=Console.In.Read();if(c==10){end=true;break;}if(c==13){if(Console.In.Read()!=10)throw new InvalidDataException("interop-owner");end=true;break;}if(c<32||c>126)throw new InvalidDataException("interop-owner");gate.Append((char)c);}if(!end||gate.ToString()!="context-start-v1")throw new InvalidDataException("interop-owner");string[] inner=new string[5];Array.Copy(args,1,inner,0,5);return Worker(inner);}catch{Fail();return 2;}
   }
   if(args.Length!=5||args[0]!="context-v1"){Fail();return 2;}
   Process child=new Process();IntPtr job=IntPtr.Zero;bool started=false,closed=false;string wire=null;Stopwatch clock=Stopwatch.StartNew();int budget=15000;
   try{
    using(Process self=Process.GetCurrentProcess()){double startup=Math.Ceiling((DateTime.UtcNow-self.StartTime.ToUniversalTime()).TotalMilliseconds);if(startup<0||startup>=budget)throw new InvalidDataException("interop-timeout");budget-=(int)startup;}
    job=CreateJobObject(IntPtr.Zero,null);Limits limits=new Limits();limits.Basic.Flags=0x2000;if(job==IntPtr.Zero||!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(limits)))throw new InvalidDataException("interop-owner");
    child.StartInfo.FileName=System.Reflection.Assembly.GetExecutingAssembly().Location;List<string> command=new List<string>();command.Add("--context-worker-v1");command.AddRange(args);child.StartInfo.Arguments=String.Join(" ",command.ConvertAll(Observer.QuoteArgument));child.StartInfo.UseShellExecute=false;child.StartInfo.CreateNoWindow=true;child.StartInfo.RedirectStandardInput=true;child.StartInfo.RedirectStandardOutput=true;child.StartInfo.RedirectStandardError=true;child.StartInfo.EnvironmentVariables.Clear();string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);child.StartInfo.EnvironmentVariables["SystemRoot"]=windows;child.StartInfo.EnvironmentVariables["WINDIR"]=windows;child.StartInfo.WorkingDirectory=Environment.GetFolderPath(Environment.SpecialFolder.System);
    started=child.Start();if(!AssignProcessToJobObject(job,child.Handle))throw new InvalidDataException("interop-owner");var stdout=Observer.ReadBoundedTextAsync(child.StandardOutput.BaseStream,16384);var stderr=Observer.ReadBoundedTextAsync(child.StandardError.BaseStream,4096);child.StandardInput.WriteLine("context-start-v1");child.StandardInput.Close();
    if(!child.WaitForExit(Math.Max(0,budget-3000-(int)clock.ElapsedMilliseconds))||!stdout.Wait(Math.Max(0,budget-3000-(int)clock.ElapsedMilliseconds))||!stderr.Wait(Math.Max(0,budget-3000-(int)clock.ElapsedMilliseconds)))throw new InvalidDataException("interop-probe");if(child.ExitCode!=0){Console.Error.Write(stderr.GetAwaiter().GetResult());throw new InvalidDataException("interop-probe");}wire=stdout.GetAwaiter().GetResult();
   }catch{wire=null;}
   finally{
    try{if(job!=IntPtr.Zero){if(!TerminateJobObject(job,2))throw new InvalidDataException("interop-closure");Accounting a;do{if(!QueryInformationJobObject(job,1,out a,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero))throw new InvalidDataException("interop-closure");if(a.Active==0)break;Thread.Sleep(5);}while(clock.ElapsedMilliseconds<budget);closed=a.Active==0&&(!started||child.WaitForExit(Math.Max(0,budget-(int)clock.ElapsedMilliseconds)));}else closed=!started;}catch{closed=false;}
    if(closed){child.Dispose();if(job!=IntPtr.Zero)CloseHandle(job);}else{lock(Unclosed)Unclosed.Add(new object[]{child,job});wire=null;}
   }
   if(wire==null||!closed){Fail();return 2;}Console.Write(wire);return 0;
  }
  static int Worker(string[] args){
   Console.InputEncoding=Utf8;Console.OutputEncoding=Utf8;
   if(args.Length!=5||args[0]!="context-v1"){Fail();return 2;}
   Stopwatch clock=Stopwatch.StartNew();List<SafeFileHandle> pins=new List<SafeFileHandle>();Observer.ContextLease context=null;FileStream wsl=null,service=null,kernel=null,configuration=null;Process child=new Process();IntPtr job=IntPtr.Zero;bool started=false,closed=false;string result=null;
   try{
    ushort machine,native;using(Process self=Process.GetCurrentProcess()){if(!IsWow64Process2(self.Handle,out machine,out native)||machine!=0||native!=0x8664||DateTime.UtcNow-self.StartTime.ToUniversalTime()>TimeSpan.FromSeconds(2))throw new InvalidDataException("interop-architecture");}
    string distribution=Decode(args[1]),user=Decode(args[2]);uint uid;
    if(distribution.StartsWith("-",StringComparison.Ordinal)||user.StartsWith("-",StringComparison.Ordinal)||!UInt32.TryParse(args[3],NumberStyles.None,CultureInfo.InvariantCulture,out uid)||uid==0||uid.ToString(CultureInfo.InvariantCulture)!=args[3]||user=="root"||args[4].Length!=64)throw new InvalidDataException("interop-request");
    foreach(char c in user)if(Char.IsWhiteSpace(c)||c=='/'||c=='\\'||c==':')throw new InvalidDataException("interop-request");foreach(char c in args[4])if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))throw new InvalidDataException("interop-request");
    string system=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"wsl.exe");wsl=Pin(system,SystemWslHash,pins);
    // V1 supports the exact observed MSI service layout; unknown servicing is
    // unavailable rather than substituting the Windows inbox shim's version.
    string servicePath=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"WSL\wslservice.exe");
    using(RegistryKey key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\WslService",false)){object value=key==null?null:key.GetValue("ImagePath",null,RegistryValueOptions.DoNotExpandEnvironmentNames);string image=value as string;if(image!=servicePath&&image!="\""+servicePath+"\"")throw new InvalidDataException("interop-service-layout");}
    service=Pin(servicePath,ServiceHash,pins);
    kernel=Pin(Path.Combine(Path.GetDirectoryName(servicePath),@"tools\kernel"),KernelHash,pins);
    string config=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".wslconfig");
    if(File.Exists(config)){
     if(ConfigHash=="absent")throw new InvalidDataException("interop-config-drift");configuration=Pin(config,ConfigHash,pins);
     FileInfo info=new FileInfo(config);if((info.Attributes&FileAttributes.ReparsePoint)!=0||info.Length>16384)throw new InvalidDataException("interop-kernel-config");
     foreach(string line in File.ReadAllLines(config,Utf8)){
      if(line.IndexOf('\0')>=0)throw new InvalidDataException("interop-kernel-config");string key=line.Split('=')[0].Trim().ToLowerInvariant();if(key=="kernel"||key=="kernelmodules"||key=="kernelcommandline")throw new InvalidDataException("interop-custom-kernel");
     }
    }
    else if(ConfigHash!="absent")throw new InvalidDataException("interop-config-drift");
    string build;using(RegistryKey key=Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion",false)){string number=key==null?null:key.GetValue("CurrentBuildNumber") as string;object ubr=key==null?null:key.GetValue("UBR");uint n;if(!UInt32.TryParse(number,out n)||!(ubr is int)||(int)ubr<0)throw new InvalidDataException("interop-host-version");build=number+"."+((int)ubr).ToString(CultureInfo.InvariantCulture);}
    string version=FileVersionInfo.GetVersionInfo(servicePath).ProductVersion,shimVersion=FileVersionInfo.GetVersionInfo(system).FileVersion;
    if(String.IsNullOrEmpty(version)||String.IsNullOrEmpty(shimVersion))throw new InvalidDataException("interop-host-version");
    // Fresh, retained native registration/backing observation, independent of
    // the outer caller's JSON and Linux environment hints.
    context=Observer.RetainContext(distribution);string host=context.Snapshot;
    job=CreateJobObject(IntPtr.Zero,null);if(job==IntPtr.Zero)throw new InvalidDataException("interop-job");Limits limits=new Limits();limits.Basic.Flags=0x2000;if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(limits)))throw new InvalidDataException("interop-job");
    string[] command={"--distribution",distribution,"--user",user,"--exec","/usr/bin/python3","-I","-S","-B","-c",LinuxCode,args[4]};
    child.StartInfo.FileName=system;child.StartInfo.Arguments=String.Join(" ",Array.ConvertAll(command,Observer.QuoteArgument));child.StartInfo.UseShellExecute=false;child.StartInfo.CreateNoWindow=true;child.StartInfo.RedirectStandardInput=true;child.StartInfo.RedirectStandardOutput=true;child.StartInfo.RedirectStandardError=true;child.StartInfo.EnvironmentVariables.Clear();string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);child.StartInfo.EnvironmentVariables["SystemRoot"]=windows;child.StartInfo.EnvironmentVariables["WINDIR"]=windows;child.StartInfo.WorkingDirectory=Environment.GetFolderPath(Environment.SpecialFolder.System);
    started=child.Start();if(!AssignProcessToJobObject(job,child.Handle))throw new InvalidDataException("interop-job");child.StandardInput.Close();var stdout=Observer.ReadBoundedTextAsync(child.StandardOutput.BaseStream,8192);var stderr=Observer.ReadBoundedTextAsync(child.StandardError.BaseStream,4096);int left=Math.Max(0,10000-(int)clock.ElapsedMilliseconds);
    if(!child.WaitForExit(left)||!stdout.Wait(Math.Max(0,10000-(int)clock.ElapsedMilliseconds))||!stderr.Wait(Math.Max(0,10000-(int)clock.ElapsedMilliseconds))||child.ExitCode!=0)throw new InvalidDataException("interop-probe");
    context.Recheck();if(host!=context.Snapshot||Hash(wsl)!=SystemWslHash||Hash(service)!=ServiceHash||Hash(kernel)!=KernelHash||(configuration!=null?Hash(configuration)!=ConfigHash:File.Exists(config)))throw new InvalidDataException("interop-changed");
    result=Json(new SortedDictionary<string,object>{{"version",1},{"phase","context"},{"hostBuild",build},{"hostArch","x64"},{"wslVersion",version},{"wslExecutableVersion",shimVersion},{"windowsBase64",Convert.ToBase64String(Utf8.GetBytes(host))},{"linuxBase64",Convert.ToBase64String(Utf8.GetBytes(stdout.GetAwaiter().GetResult()))}});
   }catch(Exception e){Console.Error.WriteLine("insrc WSL context: "+(e is InvalidDataException?e.Message:e.GetType().Name));}
   finally{
    try{if(job!=IntPtr.Zero){if(!TerminateJobObject(job,2))throw new InvalidDataException("interop-closure");Accounting a;do{if(!QueryInformationJobObject(job,1,out a,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero))throw new InvalidDataException("interop-closure");if(a.Active==0)break;Thread.Sleep(5);}while(clock.ElapsedMilliseconds<12000);closed=a.Active==0&&(!started||child.WaitForExit(Math.Max(0,12000-(int)clock.ElapsedMilliseconds)));}else closed=!started;}catch{closed=false;}
    if(closed){child.Dispose();if(job!=IntPtr.Zero)CloseHandle(job);if(context!=null)context.Dispose();if(wsl!=null)wsl.Dispose();if(service!=null)service.Dispose();if(kernel!=null)kernel.Dispose();if(configuration!=null)configuration.Dispose();foreach(SafeFileHandle h in pins)h.Dispose();}else{lock(Unclosed)Unclosed.Add(new object[]{child,job,wsl,service,pins,context});result=null;}
   }
   if(result==null||!closed){Fail();return 2;}Console.WriteLine(result);return 0;
  }
 }
}
