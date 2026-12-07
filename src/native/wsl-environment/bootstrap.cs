/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Independently trusted Windows bootstrap root. Packaging substitutes only the
// public modulus and lane; no request or environment can supply a trust key.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

namespace Insrc.Wsl {
 internal static class BootstrapTrust {
  internal const string Modulus = "__INSRC_WSL_INSTALLER_RSA_MODULUS__";
  internal const string Lane = "__INSRC_WSL_INSTALLER_LANE__";
  internal const long MinimumSequence = 1;
  internal const string InventorySha256 = "__INSRC_WSL_INVENTORY_SHA256__";
 }
 internal static class BootstrapWire {
  internal static readonly UTF8Encoding Utf8 = new UTF8Encoding(false,true);
  internal static string Quote(string value) {
   Utf8.GetByteCount(value); if(value.IndexOf('\0')>=0)throw new InvalidDataException("request");
   if(value.Length>0 && value.IndexOfAny(new char[]{' ','\t','\r','\n','"'})<0)return value;
   StringBuilder b=new StringBuilder("\"");int n=0;
   foreach(char c in value){if(c=='\\'){++n;continue;}b.Append('\\',c=='"'?n*2+1:n);b.Append(c);n=0;}
   b.Append('\\',n*2);return b.Append('"').ToString();
  }
  internal static string Decode(string value,int maximum) {
   if(value.Length>maximum*4)throw new InvalidDataException("request");byte[] b=Convert.FromBase64String(value);
   if(Convert.ToBase64String(b)!=value)throw new InvalidDataException("request");string s=Utf8.GetString(b);
   if(s.Length==0||s.Length>maximum)throw new InvalidDataException("request");foreach(char c in s)if(Char.IsControl(c))throw new InvalidDataException("request");return s;
  }
  internal static string Json(object value){JavaScriptSerializer j=new JavaScriptSerializer();j.MaxJsonLength=65532;j.RecursionLimit=16;string s=j.Serialize(value);if(Utf8.GetByteCount(s)>65532)throw new InvalidDataException("output-limit");return s;}
  internal static string Failure(string reason){return Json(new SortedDictionary<string,object>{{"version",1},{"phase","unavailable"},{"reason",reason}});}
  internal static Task<string> ReadAll(Stream stream,int maximum){return Task.Run(async()=>{using(MemoryStream b=new MemoryStream()){byte[] chunk=new byte[1024];int n;while((n=await stream.ReadAsync(chunk,0,chunk.Length).ConfigureAwait(false))>0){if(b.Length+n>maximum)throw new InvalidDataException("output-limit");b.Write(chunk,0,n);}return Utf8.GetString(b.ToArray());}});}
 }
 internal sealed class BootstrapJob : IDisposable {
  [StructLayout(LayoutKind.Sequential)]struct BasicLimit {public long ProcessTime,JobTime;public uint Flags;public UIntPtr MinimumWorkingSet,MaximumWorkingSet;public uint ActiveProcessLimit;public UIntPtr Affinity;public uint Priority,Scheduling;}
  [StructLayout(LayoutKind.Sequential)]struct IoCounters {public ulong ReadOperations,WriteOperations,OtherOperations,ReadBytes,WriteBytes,OtherBytes;}
  [StructLayout(LayoutKind.Sequential)]struct ExtendedLimit {public BasicLimit Basic;public IoCounters Io;public UIntPtr ProcessMemory,JobMemory,PeakProcessMemory,PeakJobMemory;}
  [StructLayout(LayoutKind.Sequential)]struct Accounting {public long User,Kernel,PeriodUser,PeriodKernel;public uint PageFaults,Total,Active,Terminated;}
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern IntPtr CreateJobObject(IntPtr security,string name);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool SetInformationJobObject(IntPtr job,int kind,ref ExtendedLimit information,uint size);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool QueryInformationJobObject(IntPtr job,int kind,IntPtr information,uint size,IntPtr returned);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool TerminateJobObject(IntPtr job,uint code);
  [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
  IntPtr handle;
  internal BootstrapJob(){handle=CreateJobObject(IntPtr.Zero,null);if(handle==IntPtr.Zero)throw new Win32Exception(Marshal.GetLastWin32Error());ExtendedLimit limits=new ExtendedLimit();limits.Basic.Flags=0x2000; if(!SetInformationJobObject(handle,9,ref limits,(uint)Marshal.SizeOf(limits))){Dispose();throw new InvalidDataException("job-unavailable");}}
  internal void Assign(Process process){if(!AssignProcessToJobObject(handle,process.Handle))throw new InvalidDataException("job-unavailable");}
  internal void Terminate(){if(!TerminateJobObject(handle,2))throw new InvalidDataException("closure-unavailable");}
  internal bool Empty(){IntPtr p=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Accounting)));try{if(!QueryInformationJobObject(handle,1,p,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero))throw new InvalidDataException("closure-unavailable");return ((Accounting)Marshal.PtrToStructure(p,typeof(Accounting))).Active==0;}finally{Marshal.FreeHGlobal(p);}}
  internal static void RequireCurrent(){IntPtr p=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(ExtendedLimit)));try{if(!QueryInformationJobObject(IntPtr.Zero,9,p,(uint)Marshal.SizeOf(typeof(ExtendedLimit)),IntPtr.Zero)||(((ExtendedLimit)Marshal.PtrToStructure(p,typeof(ExtendedLimit))).Basic.Flags&0x2000)==0)throw new InvalidDataException("worker-owner");}finally{Marshal.FreeHGlobal(p);}}
  public void Dispose(){if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;}}
 }

 // Sealed, privately constructed, retained assets after actual signature and
 // inventory verification. A JSON object or digest cannot construct this owner.
 public sealed class SignedBootstrapAssetsV1 : IDisposable {
  sealed class Asset {internal FileStream Stream;internal string Hash;internal long Length;}
  readonly Dictionary<string,Asset> assets=new Dictionary<string,Asset>(StringComparer.Ordinal);
  readonly List<SafeFileHandle> directories=new List<SafeFileHandle>();
  readonly string sid;readonly string root;
  bool disposed;
  static readonly string[] Names={"observer.exe","context-probe.exe","wsl-environment.ps1","wsl-environment-entry.ps1","wsl-environment-probe.sh","system-wsl.exe"};
  [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]static extern SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
  [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandleEx(SafeFileHandle handle,int kind,IntPtr information,uint size);
  static string Hash(byte[] bytes){using(SHA256 sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();}
  static string Sid(){using(WindowsIdentity id=WindowsIdentity.GetCurrent())return id.User.Value;}
  static byte[] Read(FileStream stream,int maximum){if(!stream.CanRead||stream.Length<=0||stream.Length>maximum)throw new InvalidDataException("inventory-size");stream.Position=0;byte[] bytes=new byte[(int)stream.Length];int offset=0;while(offset<bytes.Length){int n=stream.Read(bytes,offset,bytes.Length-offset);if(n==0)throw new InvalidDataException("inventory-short-read");offset+=n;}stream.Position=0;return bytes;}
  static long Integer(string value){long n;if(!Int64.TryParse(value,NumberStyles.None,CultureInfo.InvariantCulture,out n)||n<1||n.ToString(CultureInfo.InvariantCulture)!=value)throw new InvalidDataException("inventory-number");return n;}
  static void Attributes(SafeFileHandle handle,bool directory){IntPtr p=Marshal.AllocHGlobal(8);try{if(!GetFileInformationByHandleEx(handle,9,p,8))throw new InvalidDataException("asset-unavailable");uint a=unchecked((uint)Marshal.ReadInt32(p));if((a&0x400)!=0||((a&0x10)!=0)!=directory)throw new InvalidDataException("asset-reparse");}finally{Marshal.FreeHGlobal(p);}}
  void PinDirectories(string path){string full=Path.GetFullPath(path);if(full.Length<3||full[1]!=':'||full[2]!='\\'||full.StartsWith(@"\\",StringComparison.Ordinal))throw new InvalidDataException("asset-path");string current=full.Substring(0,3);string[] parts=full.Substring(3).Split('\\');PinDirectory(current);foreach(string part in parts){if(part.Length==0||part=="."||part==".."||part.EndsWith(".",StringComparison.Ordinal)||part.EndsWith(" ",StringComparison.Ordinal))throw new InvalidDataException("asset-path");current=Path.Combine(current,part);PinDirectory(current);}}
  void PinDirectory(string path){SafeFileHandle h=CreateFile(path,0,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);if(h.IsInvalid){h.Dispose();throw new InvalidDataException("asset-directory");}directories.Add(h);Attributes(h,true);}
  FileStream Open(string path){SafeFileHandle h=CreateFile(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);if(h.IsInvalid){h.Dispose();throw new InvalidDataException("asset-open");}try{Attributes(h,false);FileStream stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read);try{Attributes(stream.SafeFileHandle,false);return stream;}catch{stream.Dispose();throw;}}finally{h.Dispose();}}
  SignedBootstrapAssetsV1(string directory){root=directory;sid=Sid();try{
   // TEST_FIXTURE_AUTHENTICATION_BOUNDARY (test builds may inject a blocking
   // operation here; no runtime delay/bypass switch exists in product code).
   PinDirectories(root);
   byte[] body,signature;using(FileStream f=Open(Path.Combine(root,"bootstrap.inventory.v1")))body=Read(f,16384);
   using(FileStream f=Open(Path.Combine(root,"bootstrap.inventory.v1.sig")))signature=Read(f,1024);
   if(Hash(body)!=BootstrapTrust.InventorySha256)throw new InvalidDataException("inventory-subject");
   byte[] modulus=Convert.FromBase64String(BootstrapTrust.Modulus);
   if(modulus.Length<384||modulus.Length>512||signature.Length!=modulus.Length||!(BootstrapTrust.Lane=="source"||BootstrapTrust.Lane=="managed"))throw new InvalidDataException("bootstrap-trust");
   byte[] prefix=BootstrapWire.Utf8.GetBytes("insrc.wsl.bootstrap-inventory.v1\0");byte[] frame=new byte[prefix.Length+body.Length];Buffer.BlockCopy(prefix,0,frame,0,prefix.Length);Buffer.BlockCopy(body,0,frame,prefix.Length,body.Length);
   // RSACng imports this public key before any key operation; no key generation
   // or signing occurs in product code. This is independent host asset trust,
   // not a replacement for the Linux Ed25519 admission roles/floors.
   using(RSACng rsa=new RSACng()){rsa.ImportParameters(new RSAParameters{Modulus=modulus,Exponent=new byte[]{1,0,1}});if(!rsa.VerifyData(frame,signature,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1))throw new InvalidDataException("bootstrap-signature");}
   foreach(byte b in body)if(b<10||b>126||b==13)throw new InvalidDataException("inventory-encoding");
   string[] lines=Encoding.ASCII.GetString(body).Split('\n');
   if(lines.Length!=Names.Length+6||lines[Names.Length+5]!=""||lines[0]!="insrc-wsl-bootstrap-inventory-v1"||lines[1]!="lane="+BootstrapTrust.Lane||lines[2]!="role=installer"||lines[3]!="operation=s1-fixed-v1")throw new InvalidDataException("inventory-domain");
   if(!lines[4].StartsWith("sequence=",StringComparison.Ordinal)||Integer(lines[4].Substring(9))<BootstrapTrust.MinimumSequence)throw new InvalidDataException("inventory-policy");
   for(int i=0;i<Names.Length;++i){string[] fields=lines[5+i].Split(' ');if(fields.Length!=3||fields[0]!=Names[i]||fields[2].Length!=64)throw new InvalidDataException("inventory-record");foreach(char c in fields[2])if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))throw new InvalidDataException("inventory-record");long length=Integer(fields[1]);if(length>16777216)throw new InvalidDataException("inventory-size");string path=Names[i]=="system-wsl.exe"?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"wsl.exe"):Path.Combine(root,Names[i]);if(Names[i]=="system-wsl.exe")PinDirectories(Path.GetDirectoryName(path));FileStream stream=Open(path);try{byte[] actual=Read(stream,16777216);if(actual.Length!=length||Hash(actual)!=fields[2])throw new InvalidDataException("asset-digest");assets.Add(Names[i],new Asset{Stream=stream,Hash=fields[2],Length=length});}catch{stream.Dispose();throw;}}
  }catch{Dispose();throw;}}
  internal static SignedBootstrapAssetsV1 Verify(string root){return new SignedBootstrapAssetsV1(root);}
  public void Recheck(string distribution,string user,uint uid){if(disposed||Sid()!=sid||distribution.Length==0||distribution.Length>256||user.Length==0||user.Length>256||uid==0||user=="root"||user.StartsWith("-",StringComparison.Ordinal)||distribution.StartsWith("-",StringComparison.Ordinal))throw new InvalidDataException("bootstrap-context");foreach(Asset a in assets.Values){byte[] bytes=Read(a.Stream,16777216);if(bytes.Length!=a.Length||Hash(bytes)!=a.Hash)throw new InvalidDataException("asset-digest");}}
  public FileStream Observer(){if(disposed)throw new InvalidDataException("bootstrap-closed");return assets["observer.exe"].Stream;}
  public Stream LinuxProbe(){if(disposed)throw new InvalidDataException("bootstrap-closed");return assets["wsl-environment-probe.sh"].Stream;}
  internal byte[] ProbeBytes(){if(disposed)throw new InvalidDataException("bootstrap-closed");byte[] bytes=Read(assets["wsl-environment-probe.sh"].Stream,262144);BootstrapWire.Utf8.GetString(bytes);return bytes;}
  internal string ContextProbePath{get{return assets["context-probe.exe"].Stream.Name;}}
  internal string SystemWslPath{get{return assets["system-wsl.exe"].Stream.Name;}}
  public void Dispose(){if(disposed)return;disposed=true;Exception error=null;foreach(Asset a in assets.Values)try{a.Stream.Dispose();}catch(Exception e){error=e;}foreach(SafeFileHandle h in directories)try{h.Dispose();}catch(Exception e){error=e;}if(error!=null)throw new InvalidDataException("asset-closure",error);}
 }

 public static class BootstrapHost {
  static readonly List<object> Unclosed=new List<object>();
  static string[] Request(string[] args){if(args.Length==2&&args[0]=="profile-v1"&&(args[1]=="warm"||args[1]=="cold"))return new string[]{"profile-v1","","",args[1],""};if((args.Length!=5&&args.Length!=6)||args[0]!="observe-v1"||!(args[4]=="warm"||args[4]=="cold"))throw new InvalidDataException("request");string distribution=BootstrapWire.Decode(args[1],256),user=BootstrapWire.Decode(args[2],256);uint uid;if(!UInt32.TryParse(args[3],NumberStyles.None,CultureInfo.InvariantCulture,out uid)||uid==0||uid.ToString(CultureInfo.InvariantCulture)!=args[3]||user=="root"||user.StartsWith("-",StringComparison.Ordinal)||distribution.StartsWith("-",StringComparison.Ordinal))throw new InvalidDataException("request");foreach(char c in user)if(Char.IsWhiteSpace(c)||c=='/'||c=='\\'||c==':')throw new InvalidDataException("request");string proposal="";if(args.Length==6){proposal=args[5];if(proposal.Length==0||proposal.Length>32768)throw new InvalidDataException("request-limit");byte[] bytes=Convert.FromBase64String(proposal);if(bytes.Length>24576||Convert.ToBase64String(bytes)!=proposal)throw new InvalidDataException("request");BootstrapWire.Utf8.GetString(bytes);}return new string[]{distribution,user,args[3],args[4],proposal};}
  static T AwaitProbe<T>(Task<T> task,Stopwatch clock,int budget){int left=budget-2000-(int)clock.ElapsedMilliseconds;if(left<=0||!task.Wait(left))throw new TimeoutException("probe-timeout");return task.GetAwaiter().GetResult();}
  static void AwaitProbe(Task task,Stopwatch clock,int budget){int left=budget-2000-(int)clock.ElapsedMilliseconds;if(left<=0||!task.Wait(left))throw new TimeoutException("probe-timeout");task.GetAwaiter().GetResult();}
  static Task<string> ReadLine(Stream stream,int maximum){return Task.Run(async()=>{using(MemoryStream bytes=new MemoryStream()){byte[] one=new byte[1];for(int i=0;i<=maximum+1;++i){int n=await stream.ReadAsync(one,0,1).ConfigureAwait(false);if(n==0)throw new EndOfStreamException("probe-output-closed");if(one[0]==10){byte[] value=bytes.ToArray();int length=value.Length;if(length>0&&value[length-1]==13)--length;if(length==0||length>maximum)throw new InvalidDataException("output-limit");return BootstrapWire.Utf8.GetString(value,0,length);}bytes.WriteByte(one[0]);}throw new InvalidDataException("output-limit");}});}
  static string InteropPath(string path){
   if(path.Length<4||!((path[0]>='A'&&path[0]<='Z')||(path[0]>='a'&&path[0]<='z'))||path[1]!=':'||path[2]!='\\'||path.IndexOf('/')>=0)throw new InvalidDataException("interop-layout");
   foreach(char c in path)if(Char.IsControl(c))throw new InvalidDataException("interop-layout");
   return "/mnt/"+Char.ToLowerInvariant(path[0])+path.Substring(2).Replace('\\','/');
  }
  static Process Probe(string image,string[] args){
   Process p=new Process();p.StartInfo.FileName=image;p.StartInfo.Arguments=String.Join(" ",Array.ConvertAll(args,BootstrapWire.Quote));
   if(p.StartInfo.Arguments.Length+image.Length+3>32767){p.Dispose();throw new InvalidDataException("request-limit");}
   p.StartInfo.UseShellExecute=false;p.StartInfo.CreateNoWindow=true;p.StartInfo.RedirectStandardInput=true;p.StartInfo.RedirectStandardOutput=true;p.StartInfo.RedirectStandardError=true;p.StartInfo.EnvironmentVariables.Clear();string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);p.StartInfo.EnvironmentVariables["SystemRoot"]=windows;p.StartInfo.EnvironmentVariables["WINDIR"]=windows;p.StartInfo.WorkingDirectory=Environment.GetFolderPath(Environment.SpecialFolder.System);return p;
  }
  // Compiled fixed orchestration. No PowerShell runtime, script evaluation or
  // execution-policy changes. Initial image trust belongs to the installer;
  // all external probe bytes remain authenticated and retained by assets.
  static string Observe(SignedBootstrapAssetsV1 assets,string[] request){
   int budget=request[3]=="cold"?120000:15000;Stopwatch clock=Stopwatch.StartNew();uint uid=UInt32.Parse(request[2],CultureInfo.InvariantCulture);
   Process observer=null,linux=null;List<Process> started=new List<Process>();string result=null;
   try{
    assets.Recheck(request[0],request[1],uid);
    byte[] script=assets.ProbeBytes();
    observer=Probe(assets.Observer().Name,new string[]{"observe-v1",Convert.ToBase64String(BootstrapWire.Utf8.GetBytes(request[0]))});
    if(clock.ElapsedMilliseconds>=budget-2000)throw new TimeoutException("probe-timeout");
    if(!observer.Start())throw new InvalidDataException("observer-unavailable");started.Add(observer);
    Task<string> observerErrors=BootstrapWire.ReadAll(observer.StandardError.BaseStream,4096);
    string before=AwaitProbe(ReadLine(observer.StandardOutput.BaseStream,65536),clock,budget);
    const string suffix=",\"phase\":\"before\",\"version\":1}";
    if(!before.StartsWith("{\"observation\":",StringComparison.Ordinal)||!before.EndsWith(suffix,StringComparison.Ordinal))throw new InvalidDataException("host-observation-unavailable");
    assets.Recheck(request[0],request[1],uid);
    linux=Probe(assets.SystemWslPath,new string[]{"--distribution",request[0],"--user",request[1],"--exec","/bin/sh","-s","--","observe-v1",request[2],Convert.ToBase64String(BootstrapWire.Utf8.GetBytes(before)),request[4],InteropPath(assets.ContextProbePath)});
    if(clock.ElapsedMilliseconds>=budget-2000)throw new TimeoutException("probe-timeout");
    if(!linux.Start())throw new InvalidDataException("linux-probe-unavailable");started.Add(linux);
    Task<string> stdout=BootstrapWire.ReadAll(linux.StandardOutput.BaseStream,32768),stderr=BootstrapWire.ReadAll(linux.StandardError.BaseStream,4096);
    AwaitProbe(linux.StandardInput.BaseStream.WriteAsync(script,0,script.Length),clock,budget);linux.StandardInput.Close();
    string frame=AwaitProbe(stdout,clock,budget);int left=budget-2000-(int)clock.ElapsedMilliseconds;
    if(left<=0||!linux.WaitForExit(left))throw new TimeoutException("probe-timeout");
    string diagnostic=AwaitProbe(stderr,clock,budget);if(diagnostic.Length>0){byte[] bytes=BootstrapWire.Utf8.GetBytes(diagnostic);Console.Error.WriteLine("insrc Linux diagnostic-base64 "+Convert.ToBase64String(bytes,0,Math.Min(1024,bytes.Length)));}
    if(linux.ExitCode!=0)throw new InvalidDataException("linux-probe-unavailable");
    assets.Recheck(request[0],request[1],uid);
    byte[] control=Encoding.ASCII.GetBytes("recheck-v1\n");AwaitProbe(observer.StandardInput.BaseStream.WriteAsync(control,0,control.Length),clock,budget);observer.StandardInput.Close();
    string after=AwaitProbe(ReadLine(observer.StandardOutput.BaseStream,65536),clock,budget);left=budget-2000-(int)clock.ElapsedMilliseconds;
    if(left<=0||!observer.WaitForExit(left)||observer.ExitCode!=0||after!=before.Substring(0,before.Length-suffix.Length)+",\"phase\":\"after\",\"version\":1}")throw new InvalidDataException("host-context-changed");
    AwaitProbe(observerErrors,clock,budget);assets.Recheck(request[0],request[1],uid);
    result=BootstrapWire.Json(new SortedDictionary<string,object>{{"version",1},{"hostBeforeBase64",Convert.ToBase64String(BootstrapWire.Utf8.GetBytes(before))},{"hostAfterBase64",Convert.ToBase64String(BootstrapWire.Utf8.GetBytes(after))},{"linuxBase64",Convert.ToBase64String(BootstrapWire.Utf8.GetBytes(frame))}});
   }finally{
    List<object> unclosed=new List<object>();foreach(Process p in new Process[]{linux,observer})if(p!=null){try{if(started.Contains(p)&&!p.HasExited){p.Kill();if(!p.WaitForExit(Math.Max(0,budget-(int)clock.ElapsedMilliseconds)))throw new InvalidDataException("probe-closure-unavailable");}p.Dispose();}catch{unclosed.Add(p);}}
    if(unclosed.Count>0){lock(Unclosed)Unclosed.Add(new object[]{unclosed,assets});throw new InvalidDataException("probe-closure-unavailable");}
   }
   return result;
  }
  static int Worker(string[] args){
   // The parent assigns the exact worker to its kill-on-close job before any
   // authentication, asset I/O or probe launch. Requests cannot select code.
   Stream workerInput=Console.OpenStandardInput();StringBuilder control=new StringBuilder();bool ended=false;
   for(int i=0;i<16;++i){int c=workerInput.ReadByte();if(c==10){ended=true;break;}if(c==13){if(workerInput.ReadByte()!=10)throw new InvalidDataException("worker-owner");ended=true;break;}if(c<32||c>126)throw new InvalidDataException("worker-owner");control.Append((char)c);}
   if(!ended||control.ToString()!="start-v1")throw new InvalidDataException("worker-owner");
   BootstrapJob.RequireCurrent();string[] request=Request(args);if(args[0]=="profile-v1")request[4]=BootstrapWire.ReadAll(workerInput,65536).GetAwaiter().GetResult();string result;
   using(SignedBootstrapAssetsV1 assets=SignedBootstrapAssetsV1.Verify(Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location))){if(args[0]=="profile-v1"){assets.Recheck("profile-metadata","profile-metadata",1);result=ProfileJson.Json(new WindowsProfileStore(WindowsProfileStore.FixedRoot(),null).Execute(request[4]));assets.Recheck("profile-metadata","profile-metadata",1);}else result=Observe(assets,request);}
   // Output follows probe/asset closure; the parent also confirms its job empty.
   Console.WriteLine(result);return 0;
  }
  static int Parent(string[] args){
   string[] request=Request(args);int declaredBudget=request[3]=="cold"?120000:15000;
   // Account for managed runtime startup too. This is our own current process,
   // not a PID lookup/recovery guess. A backwards or exhausted startup clock
   // refuses before any child starts; subsequent work uses monotonic time.
   double startup;using(Process self=Process.GetCurrentProcess())startup=Math.Ceiling((DateTime.UtcNow-self.StartTime.ToUniversalTime()).TotalMilliseconds);
   if(startup<0||startup>=declaredBudget){Console.WriteLine(BootstrapWire.Failure("timeout"));return 2;}
   int budget=declaredBudget-(int)startup;Stopwatch clock=Stopwatch.StartNew();Process child=new Process();BootstrapJob job=new BootstrapJob();bool started=false,closed=false;string result=null,reason=null;Task<string> stdout=null,stderr=null;int operationExit=2;
   try{
    child.StartInfo.FileName=Assembly.GetExecutingAssembly().Location;List<string> command=new List<string>();command.Add("--worker-v1");foreach(string arg in args)command.Add(arg);child.StartInfo.Arguments=String.Join(" ",command.ConvertAll(BootstrapWire.Quote));if(child.StartInfo.Arguments.Length+child.StartInfo.FileName.Length+3>32767)throw new InvalidDataException("request-limit");child.StartInfo.UseShellExecute=false;child.StartInfo.CreateNoWindow=true;child.StartInfo.RedirectStandardInput=true;child.StartInfo.RedirectStandardOutput=true;child.StartInfo.RedirectStandardError=true;child.StartInfo.EnvironmentVariables.Clear();string windows=Environment.GetFolderPath(Environment.SpecialFolder.Windows);child.StartInfo.EnvironmentVariables["SystemRoot"]=windows;child.StartInfo.EnvironmentVariables["WINDIR"]=windows;
    child.StartInfo.WorkingDirectory=Environment.GetFolderPath(Environment.SpecialFolder.System);
    started=child.Start();job.Assign(child);
    stdout=BootstrapWire.ReadAll(child.StandardOutput.BaseStream,65536);stderr=BootstrapWire.ReadAll(child.StandardError.BaseStream,4096);
    if(args[0]=="profile-v1"){string body=AwaitProbe(BootstrapWire.ReadAll(Console.OpenStandardInput(),65536),clock,budget-4000);ProfileJson.Parse(body);byte[] input=BootstrapWire.Utf8.GetBytes("start-v1\n"+body);AwaitProbe(child.StandardInput.BaseStream.WriteAsync(input,0,input.Length),clock,budget-4000);child.StandardInput.Close();}else{child.StandardInput.WriteLine("start-v1");child.StandardInput.Close();}
    // Reserve time for Windows image startup/termination and final pipe closure;
    // authentication is stopped conservatively before the public deadline.
    int left=Math.Max(0,budget-6000-(int)clock.ElapsedMilliseconds);
    if(!child.WaitForExit(left))reason="timeout";
    else if(!stdout.Wait(Math.Max(0,budget-6000-(int)clock.ElapsedMilliseconds))||!stderr.Wait(Math.Max(0,budget-6000-(int)clock.ElapsedMilliseconds)))reason="timeout";
    else {string diagnostic=stderr.GetAwaiter().GetResult();if(diagnostic.Length>0)Console.Error.Write(diagnostic);string wire=stdout.GetAwaiter().GetResult();if(wire.Length==0)reason="worker-unavailable";else {if(BootstrapWire.Utf8.GetByteCount(wire)>65536)throw new InvalidDataException("output-limit");result=wire.TrimEnd('\r','\n');operationExit=child.ExitCode==0?0:2;}}
   }catch(Exception){reason="bootstrap-unavailable";}
   finally{
    try{job.Terminate();while(!job.Empty()&&clock.ElapsedMilliseconds<budget)Thread.Sleep(5);closed=job.Empty()&&(!started||child.WaitForExit(Math.Max(0,budget-(int)clock.ElapsedMilliseconds)));}catch{closed=false;}
    if(closed){child.Dispose();job.Dispose();}else{lock(Unclosed)Unclosed.Add(new object[]{child,job,stdout,stderr});reason="closure-unavailable";}
   }
   if(reason!=null||result==null){Console.WriteLine(BootstrapWire.Failure(reason??"bootstrap-unavailable"));return 2;}
   Console.WriteLine(result);return operationExit;
  }
  [STAThread] public static int Main(string[] args){Console.InputEncoding=BootstrapWire.Utf8;Console.OutputEncoding=BootstrapWire.Utf8;try{if(args.Length>0&&args[0]=="--worker-v1"){string[] inner=new string[args.Length-1];Array.Copy(args,1,inner,0,inner.Length);return Worker(inner);}return Parent(args);}catch(Exception error){Console.Error.WriteLine("insrc WSL bootstrap: "+error.GetType().Name);Console.WriteLine(BootstrapWire.Failure(error is InvalidDataException?error.Message:"bootstrap-unavailable"));return 2;}}
 }
}
