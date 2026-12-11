/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Compiled into the independently trusted bootstrap, never loaded from a request.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;
namespace Insrc.Wsl {
  internal static class ProfileJson {
    internal static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
    internal static string Json(object value) {
      StringBuilder b=new StringBuilder();
      Serialize(value,b,0);
      string s=b.ToString();
      if(Utf8.GetByteCount(s)>65536)throw new InvalidDataException("profile-size");
      return s;
    }
    static void Serialize(object value,StringBuilder b,int depth) {
      if(depth>16)throw new InvalidDataException("profile-depth");
      if(value==null) {
        b.Append("null");
        return;
      }
      string text=value as string;
      if(text!=null) {
        b.Append('"');
        foreach(char c in text) {
          switch(c) {
            case '"':b.Append("\\\"");
            break;
            case '\\':b.Append("\\\\");
            break;
            case '\b':b.Append("\\b");
            break;
            case '\f':b.Append("\\f");
            break;
            case '\n':b.Append("\\n");
            break;
            case '\r':b.Append("\\r");
            break;
            case '\t':b.Append("\\t");
            break;
            default:if(c<32)b.Append("\\u"+((int)c).ToString("x4"));
            else b.Append(c);
            break;
          }
        }
        b.Append('"');
        return;
      }
      if(value is bool) {
        b.Append((bool)value?"true":"false");
        return;
      }
      if(value is int||value is long) {
        b.Append(Convert.ToString(value,CultureInfo.InvariantCulture));
        return;
      }
      SortedDictionary<string,object> record=value as SortedDictionary<string,object>;
      if(record!=null) {
        b.Append('{');
        bool first=true;
        foreach(KeyValuePair<string,object> pair in record) {
          if(!first)b.Append(',');
          first=false;
          Serialize(pair.Key,b,depth+1);
          b.Append(':');
          Serialize(pair.Value,b,depth+1);
        }
        b.Append('}');
        return;
      }
      object[] elements=value as object[];
      if(elements!=null) {
        if(elements.Length>512)throw new InvalidDataException("profile-array-limit");
        b.Append('[');
        for(int i=0;i<elements.Length;++i) {
          if(i>0)b.Append(',');
          Serialize(elements[i],b,depth+1);
        }
        b.Append(']');
        return;
      }
      throw new InvalidDataException("profile-json-type");
    }
    // Parse before deserialization can erase duplicate keys or round integers.
    internal static object Parse(string source) {
      if(source.Length==0||Utf8.GetByteCount(source)>65536)throw new InvalidDataException("profile-size");
      int pos=0;
      object value=Value(source,ref pos,0);
      Space(source,ref pos);
      if(pos!=source.Length)throw new InvalidDataException("profile-json");
      return value;
    }
    static void Space(string s,ref int p) {
      while(p<s.Length&&(s[p]==' '||s[p]=='\r'||s[p]=='\n'||s[p]=='\t'))++p;
    }
    static string StringToken(string s,ref int p) {
      ++p;StringBuilder decoded=new StringBuilder();
      while(p<s.Length) {
        char c=s[p++];
        if(c=='"') {
          string v=decoded.ToString();
          for(int i=0;i<v.Length;++i)if(Char.IsSurrogate(v[i])) {
            if(!Char.IsHighSurrogate(v[i])||i+1>=v.Length||!Char.IsLowSurrogate(v[++i]))throw new InvalidDataException("profile-unicode");
          }
          return v;
        }
        if(c<' ')throw new InvalidDataException("profile-json");
        if(c=='\\'){
          if(p>=s.Length)throw new InvalidDataException("profile-json");
          char escape=s[p++];
          switch(escape){
            case '"':c='"';break;case '\\':c='\\';break;case '/':c='/';break;
            case 'b':c='\b';break;case 'f':c='\f';break;case 'n':c='\n';break;case 'r':c='\r';break;case 't':c='\t';break;
            case 'u':
              if(p+4>s.Length)throw new InvalidDataException("profile-unicode");
              int code=0;for(int i=0;i<4;i++){char h=s[p++];int n=h>='0'&&h<='9'?h-'0':h>='a'&&h<='f'?h-'a'+10:h>='A'&&h<='F'?h-'A'+10:-1;if(n<0)throw new InvalidDataException("profile-unicode");code=code*16+n;}c=(char)code;break;
            default:throw new InvalidDataException("profile-json");
          }
        }
        // Decode code units ourselves: the general serializer normalizes an
        // unpaired escaped surrogate, erasing the evidence before validation.
        decoded.Append(c);
      }
      throw new InvalidDataException("profile-json");
    }
    static object Value(string s,ref int p,int depth) {
      if(depth>16)throw new InvalidDataException("profile-depth");
      Space(s,ref p);
      if(p>=s.Length)throw new InvalidDataException("profile-json");
      char c=s[p];
      if(c=='"')return StringToken(s,ref p);
      // Bootstrap inventories and native observations contain bounded arrays.
      // Profile commands still pass their exact Record/Selection validators;
      // accepting JSON array syntax never adds a profile operation or field.
      if(c=='[') {
        ++p;Space(s,ref p);List<object> values=new List<object>();
        if(p<s.Length&&s[p]==']'){++p;return values.ToArray();}
        while(true){
          if(values.Count>=512)throw new InvalidDataException("profile-array-limit");
          values.Add(Value(s,ref p,depth+1));Space(s,ref p);
          if(p>=s.Length)throw new InvalidDataException("profile-json");
          if(s[p++]==']')return values.ToArray();
          if(s[p-1]!=',')throw new InvalidDataException("profile-json");
        }
      }
      if(c=='{') {
        ++p;
        SortedDictionary<string,object> d=new SortedDictionary<string,object>(StringComparer.Ordinal);
        Space(s,ref p);
        if(p<s.Length&&s[p]=='}') {
          ++p;
          return d;
        }
        while(true) {
          Space(s,ref p);
          if(p>=s.Length||s[p]!='"')throw new InvalidDataException("profile-json");
          string key=StringToken(s,ref p);
          Space(s,ref p);
          if(p>=s.Length||s[p++]!=':'||d.ContainsKey(key))throw new InvalidDataException("profile-json");
          d.Add(key,Value(s,ref p,depth+1));
          Space(s,ref p);
          if(p>=s.Length)throw new InvalidDataException("profile-json");
          if(s[p++]=='}')return d;
          if(s[p-1]!=',')throw new InvalidDataException("profile-json");
        }
      }
      foreach(string literal in new string[] {
        "null","true","false"
      }
      )if(s.Length-p>=literal.Length&&s.Substring(p,literal.Length)==literal) {
        p+=literal.Length;
        return literal=="null"?null:(object)(literal=="true");
      }
      int start=p;
      while(p<s.Length&&"0123456789-".IndexOf(s[p])>=0)++p;
      string token=s.Substring(start,p-start);
      long n;
      if(!Regex.IsMatch(token,@"\A(?:0|[1-9][0-9]*)\z")||!Int64.TryParse(token,out n)||n>9007199254740991L)throw new InvalidDataException("profile-integer");
      return n;
    }
    internal static SortedDictionary<string,object> Record(object value,params string[] keys) {
      SortedDictionary<string,object> d=value as SortedDictionary<string,object>;
      if(d==null||d.Count!=keys.Length)throw new InvalidDataException("profile-record");
      foreach(string key in keys)if(!d.ContainsKey(key))throw new InvalidDataException("profile-record");
      return d;
    }
    internal static string Text(object value,int max) {
      string s=value as string;
      if(String.IsNullOrEmpty(s)||s.Length>max)throw new InvalidDataException("profile-text");
      foreach(char c in s)if(c<32||c==127)throw new InvalidDataException("profile-text");
      return s;
    }
    internal static long Number(object value,long min,long max) {
      if(!(value is long)||(long)value<min||(long)value>max)throw new InvalidDataException("profile-integer");
      return (long)value;
    }
    internal static string Uuid(object value) {
      string s=Text(value,36);
      if(!Regex.IsMatch(s,@"\A[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\z"))throw new InvalidDataException("profile-uuid");
      return s;
    }
    internal static string Digest(object value) {
      string s=Text(value,64);
      if(!Regex.IsMatch(s,@"\A[0-9a-f]{64}\z"))throw new InvalidDataException("profile-digest");
      return s;
    }
    internal static string Profile(object value) {
      string s=Text(value,128);
      if(!Regex.IsMatch(s,@"\A[A-Za-z0-9][A-Za-z0-9._-]{0,127}\z"))throw new InvalidDataException("profile-id");
      return s;
    }
    static void LinuxPath(object value) {
      string s=Text(value,4096);
      if(!s.StartsWith("/",StringComparison.Ordinal)||s=="/"||s.EndsWith("/",StringComparison.Ordinal)||s.Contains("//"))throw new InvalidDataException("profile-linux-path");
      foreach(string part in s.Substring(1).Split('/'))if(part=="."||part=="..")throw new InvalidDataException("profile-linux-path");
    }
    internal static SortedDictionary<string,object> Selection(object value,bool binding,string sid,string profile) {
      string[] keys= {
        "version","profileId","generation","windowsOwnerSid","distributionName","registrationIdentity","linuxUser","linuxUid","linuxHome","filesystemPolicy"
      };
      List<string> all=new List<string>(keys);
      if(binding) {
        all.Add("installationId");
        all.Add("stateRoot");
      }
      SortedDictionary<string,object> d=Record(value,all.ToArray());
      Number(d["version"],1,1);
      Profile(d["profileId"]);
      if((string)d["profileId"]!=profile||Text(d["windowsOwnerSid"],184)!=sid)throw new InvalidDataException("profile-context");
      Number(d["generation"],1,9007199254740991L);
      Text(d["distributionName"],256);
      Text(d["registrationIdentity"],4096);
      string user=Text(d["linuxUser"],256);
      foreach(char c in user)if(Char.IsWhiteSpace(c)||c=='/'||c=='\\'||c==':')throw new InvalidDataException("profile-user");
      if(user=="root"||user.StartsWith("-",StringComparison.Ordinal)||((string)d["distributionName"]).StartsWith("-",StringComparison.Ordinal))throw new InvalidDataException("profile-user");
      Number(d["linuxUid"],1,4294967295L);
      LinuxPath(d["linuxHome"]);
      if(Text(d["filesystemPolicy"],16)!="wsl-linux")throw new InvalidDataException("profile-filesystem");
      if(binding) {
        Uuid(d["installationId"]);
        LinuxPath(d["stateRoot"]);
      }
      return d;
    }
    internal static string Hash(string value) {
      using(SHA256 s=SHA256.Create())return BitConverter.ToString(s.ComputeHash(Utf8.GetBytes(value))).Replace("-","").ToLowerInvariant();
    }
  }
  // Handle-pinned NTFS storage. A bounded append-only journal avoids a replaceable
  // active pathname. Its commit frame is the active pointer, visible only while
  // holding the kernel lock after flush and read-back. Partial tails fence writes.
  internal sealed class WindowsProfileStore {
    const int MaximumJournal=4*1024*1024,MaximumOperations=256;
    readonly string root,sid;
    readonly Action<string> fault;
    internal WindowsProfileStore(string rootPath,Action<string> inject) {
      root=Canonical(rootPath);
      using(WindowsIdentity who=WindowsIdentity.GetCurrent())sid=who.User.Value;
      fault=inject;
    }
    internal static string FixedRoot() {
      return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"insrc-wsl-profiles-v1");
    }
    [StructLayout(LayoutKind.Sequential)]struct Overlapped {
      internal IntPtr Internal,InternalHigh;
      internal uint Offset,OffsetHigh;
      internal IntPtr Event;
    }
    [StructLayout(LayoutKind.Sequential)]struct UnicodeName {
      internal ushort Length,Maximum;
      internal IntPtr Buffer;
    }
    [StructLayout(LayoutKind.Sequential)]struct ObjectAttributes {
      internal int Length;
      internal IntPtr Root,Name;
      internal uint Attributes;
      internal IntPtr Security,Quality;
    }
    [StructLayout(LayoutKind.Sequential)]struct IoStatus {
      internal IntPtr Status,Information;
    }
    [DllImport("ntdll.dll")]static extern int NtCreateFile(out SafeFileHandle file,uint access,ref ObjectAttributes attributes,out IoStatus status,IntPtr size,uint fileAttributes,uint share,uint disposition,uint options,IntPtr ea,uint eaSize);
    [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]static extern SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll",EntryPoint="MoveFileExW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]static extern bool MoveFileEx(string from,string to,uint flags);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int kind,IntPtr data,uint size);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool GetVolumeInformationByHandleW(SafeFileHandle h,StringBuilder volume,uint length,out uint serial,out uint max,out uint flags,StringBuilder filesystem,uint fsLength);
    [DllImport("advapi32.dll",SetLastError=true)]static extern uint GetSecurityInfo(SafeFileHandle h,int type,uint information,out IntPtr owner,out IntPtr group,out IntPtr dacl,out IntPtr sacl,out IntPtr descriptor);
    [DllImport("advapi32.dll")]static extern uint GetSecurityDescriptorLength(IntPtr descriptor);
    [DllImport("kernel32.dll")]static extern IntPtr LocalFree(IntPtr memory);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool FlushFileBuffers(SafeFileHandle h);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool LockFileEx(SafeFileHandle h,uint flags,uint reserved,uint low,uint high,ref Overlapped data);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool UnlockFileEx(SafeFileHandle h,uint reserved,uint low,uint high,ref Overlapped data);
    static void Require(bool ok,string reason) {
      if(!ok)throw new IOException(reason+":"+Marshal.GetLastWin32Error().ToString(CultureInfo.InvariantCulture));
    }
    SafeFileHandle Child(SafeFileHandle parent,string name,bool directory,bool create,bool write,uint share) {
      if(name.Length==0||name.IndexOfAny(new char[] {
        '\\','/',':','\0'
      }
      )>=0)throw new InvalidDataException("profile-child");
      byte[] descriptor=create?Descriptor(directory):null;
      IntPtr buffer=Marshal.StringToHGlobalUni(name),unicode=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(UnicodeName))),security=IntPtr.Zero;
      try {
        if(descriptor!=null) {
          security=Marshal.AllocHGlobal(descriptor.Length);
          Marshal.Copy(descriptor,0,security,descriptor.Length);
        }
        UnicodeName n=new UnicodeName {
          Length=(ushort)(name.Length*2),Maximum=(ushort)(name.Length*2+2),Buffer=buffer
        };
        Marshal.StructureToPtr(n,unicode,false);
        ObjectAttributes a=new ObjectAttributes {
          Length=Marshal.SizeOf(typeof(ObjectAttributes)),Root=parent.DangerousGetHandle(),Name=unicode,Attributes=0x40,Security=security
        };
        IoStatus status;
        SafeFileHandle h;
        uint access=directory?0x120080u:((write?0xc0000000u:0x80000000u)|0x120000u);
        int result=NtCreateFile(out h,access,ref a,out status,IntPtr.Zero,0,share,create?2u:1u,(directory?1u:0x40u)|0x20u|0x200000u|(write?2u:0u),IntPtr.Zero,0);
        if(result<0) {
          if(h!=null)h.Dispose();
          throw new IOException("profile-native-open:"+result.ToString("x8"));
        }
        return h;
      }
      finally {
        Marshal.FreeHGlobal(buffer);
        Marshal.FreeHGlobal(unicode);
        if(security!=IntPtr.Zero)Marshal.FreeHGlobal(security);
      }
    }
    static string Canonical(string path) {
      if(String.IsNullOrEmpty(path)||path.Length>240||path.Length<4||path[1]!=':'||path[2]!='\\'||path!=Path.GetFullPath(path)||path.IndexOf('/',0)>=0)throw new InvalidDataException("profile-path");
      foreach(char c in path)if(Char.IsControl(c))throw new InvalidDataException("profile-path");
      foreach(string part in path.Substring(3).Split('\\'))if(part.Length==0||part=="."||part==".."||part.EndsWith(".",StringComparison.Ordinal)||part.EndsWith(" ",StringComparison.Ordinal)||part.IndexOfAny(new char[] {
        ':','*','?','"','<','>','|'
      }
      )>=0)throw new InvalidDataException("profile-path");
      return path;
    }
    byte[] Descriptor(bool directory) {
      RawSecurityDescriptor d=new RawSecurityDescriptor("O:"+sid+"D:P(A;"+(directory?"OICI":"")+";FA;;;"+sid+")");
      byte[] bytes=new byte[d.BinaryLength];
      d.GetBinaryForm(bytes,0);
      return bytes;
    }
    void NewDirectory(string path) {
      Hit("before-directory-create");
      using(Pins parent=Pin(Path.GetDirectoryName(path),false))using(SafeFileHandle h=Child(parent.Handles[parent.Handles.Count-1],Path.GetFileName(path),true,true,false,3)) {
        Hit("after-directory-create");
        Check(h,true,true);
        parent.Recheck();
      }
    }
    FileStream NewFile(string path) {
      using(Pins parent=Pin(Path.GetDirectoryName(path),true)) {
        Hit("before-file-create");
        SafeFileHandle h=Child(parent.Handles[parent.Handles.Count-1],Path.GetFileName(path),false,true,true,1);
        try {
          Hit("after-file-create");
          Check(h,false,true);
          parent.Recheck();
          return new FileStream(h,FileAccess.ReadWrite,4096,false);
        }
        catch {
          h.Dispose();
          throw;
        }
      }
    }
    void Check(SafeFileHandle h,bool directory,bool privacy) {
      IntPtr p=Marshal.AllocHGlobal(24);
      try {
        Require(GetFileInformationByHandleEx(h,9,p,8),"profile-attributes");
        uint a=unchecked((uint)Marshal.ReadInt32(p));
        if((a&0x400)!=0||((a&0x10)!=0)!=directory)throw new InvalidDataException("profile-reparse-or-type");
        if(!directory) {
          Require(GetFileInformationByHandleEx(h,1,p,24),"profile-standard");
          if(Marshal.ReadInt32(p,16)!=1||Marshal.ReadByte(p,20)!=0)throw new InvalidDataException("profile-link-or-delete");
        }
      }
      finally {
        Marshal.FreeHGlobal(p);
      }
      if(!privacy)return;
      IntPtr owner,group,dacl,sacl,sd;
      uint error=GetSecurityInfo(h,1,5,out owner,out group,out dacl,out sacl,out sd);
      if(error!=0)throw new IOException("profile-acl:"+error);
      try {
        uint length=GetSecurityDescriptorLength(sd);
        if(length<20||length>65536)throw new InvalidDataException("profile-acl");
        byte[] bytes=new byte[length];
        Marshal.Copy(sd,bytes,0,(int)length);
        RawSecurityDescriptor descriptor=new RawSecurityDescriptor(bytes,0);
        RawAcl acl=descriptor.DiscretionaryAcl;
        if(descriptor.Owner==null||descriptor.Owner.Value!=sid||(descriptor.ControlFlags&ControlFlags.DiscretionaryAclProtected)==0||acl==null||acl.Count!=1)throw new InvalidDataException("profile-acl");
        CommonAce ace=acl[0] as CommonAce;
        if(ace==null||ace.IsCallback||ace.AceQualifier!=AceQualifier.AccessAllowed||ace.SecurityIdentifier.Value!=sid||ace.AccessMask!=0x1f01ff||ace.AceFlags!=(directory?AceFlags.ObjectInherit|AceFlags.ContainerInherit:AceFlags.None))throw new InvalidDataException("profile-acl");
      }
      finally {
        LocalFree(sd);
      }
    }
    string Identity(SafeFileHandle h) {
      IntPtr p=Marshal.AllocHGlobal(24);
      try {
        Require(GetFileInformationByHandleEx(h,18,p,24),"profile-identity");
        byte[] b=new byte[24];
        Marshal.Copy(p,b,0,24);
        return BitConverter.ToString(b);
      }
      finally {
        Marshal.FreeHGlobal(p);
      }
    }
    sealed class Pins:IDisposable {
      internal readonly List<SafeFileHandle> Handles=new List<SafeFileHandle>();
      internal readonly List<string> Paths=new List<string>();
      internal readonly List<string> Ids=new List<string>();
      internal Action Recheck;
      public void Dispose() {
        foreach(SafeFileHandle h in Handles)h.Dispose();
      }
    }
    Pins Pin(string path,bool privateLast) {
      Pins pins=new Pins();
      try {
        string current=path.Substring(0,3);
        List<string> paths=new List<string>();
        paths.Add(current);
        foreach(string part in path.Substring(3).Split('\\')) {
          current=Path.Combine(current,part);
          paths.Add(current);
        }
        foreach(string name in paths) {
          SafeFileHandle h=pins.Handles.Count==0?CreateFile(name,0x120080,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero):Child(pins.Handles[pins.Handles.Count-1],Path.GetFileName(name),true,false,false,3);
          if(h.IsInvalid) {
            h.Dispose();
            throw new IOException("profile-directory");
          }
          pins.Handles.Add(h);
          pins.Paths.Add(name);
          Check(h,true,privateLast&&name==path);
          pins.Ids.Add(Identity(h));
        }
        StringBuilder fs=new StringBuilder(32),vol=new StringBuilder(256);
        uint serial,max,flags;
        Require(GetVolumeInformationByHandleW(pins.Handles[pins.Handles.Count-1],vol,256,out serial,out max,out flags,fs,32),"profile-volume");
        if(fs.ToString()!="NTFS"||new DriveInfo(path.Substring(0,3)).DriveType!=DriveType.Fixed)throw new InvalidDataException("profile-not-local-ntfs");
        pins.Recheck=delegate {
          for(int i=0;i<pins.Handles.Count;++i) {
            Check(pins.Handles[i],true,privateLast&&i==pins.Handles.Count-1);
            using(SafeFileHandle fresh=CreateFile(pins.Paths[i],0x20080,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
              if(fresh.IsInvalid||Identity(fresh)!=pins.Ids[i])throw new InvalidDataException("profile-substitution");
              Check(fresh,true,privateLast&&i==pins.Handles.Count-1);
            }
          }
        };
        return pins;
      }
      catch {
        pins.Dispose();
        throw;
      }
    }
    FileStream Open(string path,bool write,bool shared) {
      using(Pins parent=Pin(Path.GetDirectoryName(path),true)) {
        SafeFileHandle h=Child(parent.Handles[parent.Handles.Count-1],Path.GetFileName(path),false,false,write,shared?3u:1u);
        try {
          Check(h,false,true);
          parent.Recheck();
          return new FileStream(h,write?FileAccess.ReadWrite:FileAccess.Read,4096,false);
        }
        catch {
          h.Dispose();
          throw;
        }
      }
    }
    void Flush(FileStream f) {
      Hit("before-file-flush");
      f.Flush();
      Require(FlushFileBuffers(f.SafeFileHandle),"profile-flush");
      Check(f.SafeFileHandle,false,true);
      Hit("after-file-flush");
    }
    string Read(FileStream f) {
      Hit("before-stream-read");
      if(f.Length<1||f.Length>MaximumJournal)throw new InvalidDataException("profile-journal-size");
      f.Position=0;
      byte[] b=new byte[(int)f.Length];
      int offset=0;
      while(offset<b.Length) {
        int n=f.Read(b,offset,b.Length-offset);
        if(n==0)throw new EndOfStreamException("profile-journal-short");
        offset+=n;
      }
      string value=ProfileJson.Utf8.GetString(b);
      Hit("after-stream-read");return value;
    }
    void Write(FileStream f,byte[] bytes) {
      Hit("before-stream-write");f.Write(bytes,0,bytes.Length);Hit("after-stream-write");
    }
    void Hit(string point) {
      if(fault!=null)fault(point);
    }
    void PublishDirectory(string path,Action<string> populate) {
      if(Directory.Exists(path)||File.Exists(path))throw new InvalidDataException("profile-already-exists");
      string stage=path+".pending-v1";
      NewDirectory(stage);
      using(Pins p=Pin(stage,true)) {
        populate(stage);
        p.Recheck();
      }
      Hit("before-directory-publish");
      Require(MoveFileEx(stage,path,8),"profile-directory-publish");
      Hit("after-directory-publish");
      using(Pins p=Pin(path,true))p.Recheck();
    }
    List<string> Entries(string path,int maximum) {
      List<string> entries=new List<string>();
      foreach(string entry in Directory.EnumerateFileSystemEntries(path)) {
        if(entries.Count>=maximum)throw new InvalidDataException("profile-capacity");
        entries.Add(Path.GetFileName(entry));
      }
      return entries;
    }
    void Root(bool create) {
      using(Pins parent=Pin(Path.GetDirectoryName(root),false)) {
        if(create&&!Directory.Exists(root)) {
          PublishDirectory(root,delegate(string stage) {
            using(FileStream f=NewFile(Path.Combine(stage,"owner.v1"))) {
              byte[] b=ProfileJson.Utf8.GetBytes("insrc-wsl-host-profiles-v1\n"+sid+"\n");
              Write(f,b);
              Flush(f);
            }
            using(FileStream f=NewFile(Path.Combine(stage,"guard.v1")))Flush(f);
          });
        }
        parent.Recheck();
      }
    }
    internal object Execute(string json) {
      SortedDictionary<string,object> request=ProfileJson.Record(ProfileJson.Parse(json),"version","operation","profileId","payload");
      ProfileJson.Number(request["version"],1,1);
      string op=ProfileJson.Text(request["operation"],16),profile=ProfileJson.Profile(request["profileId"]);
      if(op!="initialize"&&op!="inspect"&&op!="reserve-intent"&&op!="prepare"&&op!="commit")throw new InvalidDataException("profile-operation");
      if(op=="initialize")ProfileJson.Record(request["payload"]);
      else if(op=="inspect") {
        SortedDictionary<string,object> inspect=ProfileJson.Record(request["payload"],"enrollmentId");
        ProfileJson.Uuid(inspect["enrollmentId"]);
      }
      else ValidatePayload(op,request["payload"],profile);
      Root(op=="initialize");
      using(Pins rootPin=Pin(root,true))using(FileStream owner=Open(Path.Combine(root,"owner.v1"),false,false))using(FileStream guard=Open(Path.Combine(root,"guard.v1"),true,true)) {
        if(Read(owner)!="insrc-wsl-host-profiles-v1\n"+sid+"\n"||guard.Length!=0)throw new InvalidDataException("profile-owner");
        Overlapped locked=new Overlapped();
        Require(LockFileEx(guard.SafeFileHandle,3,0,1,0,ref locked),"profile-busy");
        try {
          rootPin.Recheck();
          string path=Path.Combine(root,ProfileJson.Hash(profile));
          if(op=="initialize") {
            if(Entries(root,258).Count>=258)throw new InvalidDataException("profile-capacity");
            PublishDirectory(path,delegate(string stage) {
              using(FileStream f=NewFile(Path.Combine(stage,"journal.v1"))) {
                byte[] b=ProfileJson.Utf8.GetBytes("insrc-wsl-host-profile-v1\n"+sid+"\n"+profile+"\n");
                Write(f,b);
                Flush(f);
              }
            });
          }
          using(Pins profilePin=Pin(path,true))using(FileStream journal=Open(Path.Combine(path,"journal.v1"),true,false)) {
            if(Entries(path,1).Count!=1||!File.Exists(Path.Combine(path,"journal.v1")))throw new InvalidDataException("profile-unknown-state");
            Flush(journal);
            string original=Read(journal);
            State state=Replay(original,profile);
            object result;
            if(op=="initialize")result=Result(profile,state,null,false);
            else if(op=="inspect") {
              string id=(string)ProfileJson.Record(request["payload"],"enrollmentId")["enrollmentId"];
              result=Result(profile,state,id,state.Partial);
            }
            else {
              if(state.Partial)throw new InvalidDataException("profile-recovery-required");
              SortedDictionary<string,object> payload=(SortedDictionary<string,object>)request["payload"];
              string id=(op=="prepare"||op=="reserve-intent")?(string)((SortedDictionary<string,object>)payload["intent"])["enrollmentId"]:(string)payload["enrollmentId"];
              string frame=Apply(state,op,payload,profile);
              if(frame!=null) {
                // Refuse unreportable state before persistence, including the
                // eventual committed response for a newly prepared operation.
                CheckResult(Result(profile,state,id,false));
                if(op=="prepare") {
                  SortedDictionary<string,object> future=(SortedDictionary<string,object>)ProfileJson.Parse(ProfileJson.Json(Result(profile,state,id,false)));
                  future["active"]=payload["binding"];
                  future["generation"]=(long)payload["expectedGeneration"]+1;
                  ((SortedDictionary<string,object>)future["operation"])["committed"]=true;
                  CheckResult(future);
                }
                byte[] bytes=ProfileJson.Utf8.GetBytes(frame);
                if(journal.Length+bytes.Length>MaximumJournal)throw new InvalidDataException("profile-capacity");
                profilePin.Recheck();
                rootPin.Recheck();
                Hit("before-write");
                journal.Position=journal.Length;
                Hit("before-append");
                Write(journal,bytes);
                Hit("after-write");
                Flush(journal);
                Hit("after-flush");
                if(Read(journal)!=original+frame)throw new InvalidDataException("profile-readback");
                Hit("after-readback");
                state=Replay(original+frame,profile);
              }
              result=Result(profile,state,id,false);
            }
            profilePin.Recheck();
            rootPin.Recheck();
            Check(journal.SafeFileHandle,false,true);
            Check(guard.SafeFileHandle,false,true);
            CheckResult(result);
            return result;
          }
        }
        finally {
          Require(UnlockFileEx(guard.SafeFileHandle,0,1,0,ref locked),"profile-unlock");
        }
      }
    }
    static void CheckResult(object result) {
      if(ProfileJson.Utf8.GetByteCount(ProfileJson.Json(result))>65532)throw new InvalidDataException("profile-result-capacity");
    }
    void ValidatePayload(string op,object value,string profile) {
      SortedDictionary<string,object> p;
      if(op=="prepare"||op=="reserve-intent") {
        p=op=="prepare"?ProfileJson.Record(value,"expectedGeneration","intent","binding"):ProfileJson.Record(value,"expectedGeneration","intent");
        long expected=ProfileJson.Number(p["expectedGeneration"],0,9007199254740990L);
        SortedDictionary<string,object> intent=ProfileJson.Record(p["intent"],"version","enrollmentId","selection","bootstrapArtifactDigest","installationPurpose");
        ProfileJson.Number(intent["version"],1,1);
        ProfileJson.Uuid(intent["enrollmentId"]);
        ProfileJson.Digest(intent["bootstrapArtifactDigest"]);
        string purpose=ProfileJson.Text(intent["installationPurpose"],16);
        if(purpose!="qualification"&&purpose!="production")throw new InvalidDataException("profile-purpose");
        SortedDictionary<string,object> selection=ProfileJson.Selection(intent["selection"],false,sid,profile);
        if((long)selection["generation"]!=expected+1)throw new InvalidDataException("profile-generation");
        if(op=="prepare"){SortedDictionary<string,object> binding=ProfileJson.Selection(p["binding"],true,sid,profile);foreach(string key in selection.Keys)if(ProfileJson.Json(selection[key])!=ProfileJson.Json(binding[key]))throw new InvalidDataException("profile-binding");}
      }
      else {
        p=ProfileJson.Record(value,"expectedGeneration","enrollmentId","pendingDigest");
        ProfileJson.Number(p["expectedGeneration"],0,9007199254740990L);
        ProfileJson.Uuid(p["enrollmentId"]);
        ProfileJson.Digest(p["pendingDigest"]);
      }
    }
    sealed class Pending {
      internal SortedDictionary<string,object> Payload;
      internal string Digest;
      internal bool Committed,IntentOnly;
    }
    sealed class State {
      internal long Generation;
      internal object Active;
      internal string Last=new string('0',64);
      internal bool Partial;
      internal Dictionary<string,Pending> Operations=new Dictionary<string,Pending>(StringComparer.Ordinal);
    }
    string Frame(State state,string op,object payload) {
      string json=ProfileJson.Json(new SortedDictionary<string,object> {
        {
          "operation",op
        }, {
          "payload",payload
        }
      });
      string body=Convert.ToBase64String(ProfileJson.Utf8.GetBytes(json));
      string hash=ProfileJson.Hash("insrc.wsl.host-profile-frame.v1\0"+state.Last+"\0"+body);
      return body+" "+hash+"\n";
    }
    State Replay(string journal,string profile) {
      string header="insrc-wsl-host-profile-v1\n"+sid+"\n"+profile+"\n";
      if(!journal.StartsWith(header,StringComparison.Ordinal))throw new InvalidDataException("profile-header");
      State state=new State();
      int offset=header.Length;
      while(offset<journal.Length) {
        int end=journal.IndexOf('\n',offset);
        if(end<0) {
          state.Partial=true;
          break;
        }
        string line=journal.Substring(offset,end-offset);
        offset=end+1;
        if(line.Length>90000)throw new InvalidDataException("profile-frame-size");
        string[] fields=line.Split(' ');
        if(fields.Length!=2)throw new InvalidDataException("profile-frame");
        byte[] bytes=Convert.FromBase64String(fields[0]);
        if(bytes.Length>65536||Convert.ToBase64String(bytes)!=fields[0]||ProfileJson.Hash("insrc.wsl.host-profile-frame.v1\0"+state.Last+"\0"+fields[0])!=fields[1])throw new InvalidDataException("profile-frame");
        SortedDictionary<string,object> frame=ProfileJson.Record(ProfileJson.Parse(ProfileJson.Utf8.GetString(bytes)),"operation","payload");
        string op=ProfileJson.Text(frame["operation"],16);
        if(op!="reserve-intent"&&op!="prepare"&&op!="commit")throw new InvalidDataException("profile-operation");
        ValidatePayload(op,frame["payload"],profile);
        string expected=Apply(state,op,(SortedDictionary<string,object>)frame["payload"],profile);
        if(expected==null||expected!=line+"\n")throw new InvalidDataException("profile-history");
        state.Last=fields[1];
      }
      return state;
    }
    string Apply(State state,string op,SortedDictionary<string,object> payload,string profile) {
      string id=(op=="prepare"||op=="reserve-intent")?(string)((SortedDictionary<string,object>)payload["intent"])["enrollmentId"]:(string)payload["enrollmentId"];
      Pending prior;bool found=state.Operations.TryGetValue(id,out prior);long expected=(long)payload["expectedGeneration"];
      string frame=Frame(state,op,payload);
      if(op=="reserve-intent") {
        if(found) {
          if((long)prior.Payload["expectedGeneration"]!=expected||ProfileJson.Json(prior.Payload["intent"])!=ProfileJson.Json(payload["intent"]))throw new InvalidDataException("profile-intent-conflict");
          if(prior.Committed?state.Generation!=expected+1||ProfileJson.Json(state.Active)!=ProfileJson.Json(prior.Payload["binding"]):state.Generation!=expected)throw new InvalidDataException("profile-generation-conflict");
          return null;
        }
        if(state.Generation!=expected)throw new InvalidDataException("profile-generation-conflict");
        if(state.Operations.Count>=MaximumOperations)throw new InvalidDataException("profile-capacity");
        foreach(Pending pending in state.Operations.Values)if(!pending.Committed)throw new InvalidDataException("profile-pending-conflict");
        state.Operations.Add(id,new Pending{Payload=payload,Digest=ProfileJson.Hash("insrc.wsl.host-profile-intent.v1\0"+ProfileJson.Json(payload)),IntentOnly=true});
        return frame;
      }
      if(op=="prepare"&&found) {
        if(prior.IntentOnly) {
          if(state.Generation!=expected||(long)prior.Payload["expectedGeneration"]!=expected||ProfileJson.Json(prior.Payload["intent"])!=ProfileJson.Json(payload["intent"]))throw new InvalidDataException("profile-intent-conflict");
          prior.Payload=payload;prior.Digest=ProfileJson.Hash("insrc.wsl.host-profile-pending.v1\0"+ProfileJson.Json(payload));prior.IntentOnly=false;
          return frame;
        }
        if(ProfileJson.Json(prior.Payload)!=ProfileJson.Json(payload))throw new InvalidDataException("profile-intent-conflict");
        return null;
      }
      if(op=="commit"&&found&&prior.Committed) {
        if((long)prior.Payload["expectedGeneration"]!=expected||prior.Digest!=(string)payload["pendingDigest"]||state.Generation!=expected+1||ProfileJson.Json(state.Active)!=ProfileJson.Json(prior.Payload["binding"]))throw new InvalidDataException("profile-intent-conflict");
        return null;
      }
      if(state.Generation!=expected)throw new InvalidDataException("profile-generation-conflict");
      if(op=="prepare") {
        if(state.Operations.Count>=MaximumOperations)throw new InvalidDataException("profile-capacity");
        foreach(Pending pending in state.Operations.Values)if(!pending.Committed)throw new InvalidDataException("profile-pending-conflict");
        state.Operations.Add(id,new Pending{Payload=payload,Digest=ProfileJson.Hash("insrc.wsl.host-profile-pending.v1\0"+ProfileJson.Json(payload))});
      } else {
        if(!found||prior.IntentOnly||prior.Digest!=(string)payload["pendingDigest"]||(long)prior.Payload["expectedGeneration"]!=expected)throw new InvalidDataException("profile-pending-conflict");
        prior.Committed=true;state.Generation=expected+1;state.Active=prior.Payload["binding"];
      }
      return frame;
    }
    object Result(string profile,State state,string id,bool recovery) {
      Pending operation=null;
      if(id!=null)state.Operations.TryGetValue(id,out operation);
      return new SortedDictionary<string,object> {
        {
          "version",1
        }, {
          "domain","wsl-host-profile-v1"
        }, {
          "profileId",profile
        }, {
          "generation",state.Generation
        }, {
          "active",recovery?null:state.Active
        }, {
          "enrollmentId",id
        }, {
          "operation",operation==null?null:operation.IntentOnly?new SortedDictionary<string,object>{{"expectedGeneration",operation.Payload["expectedGeneration"]},{"intent",operation.Payload["intent"]},{"intentDigest",operation.Digest}}:new SortedDictionary<string,object> {
            {
              "pendingDigest",operation.Digest
            }, {
              "payload",operation.Payload
            }, {
              "committed",operation.Committed
            }
          }
        }, {
          "recoveryRequired",recovery
        }
      };
    }
  }
}
