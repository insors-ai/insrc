/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Native development fixture, not a product entrypoint or release qualification.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;
namespace Insrc.Wsl {
  internal static class ProfileNativeFixture {
    static string root,sid;
    static readonly List<string> passed=new List<string>();
    static object matrixCoverage;
    static readonly SortedDictionary<string,object> captures=new SortedDictionary<string,object>(StringComparer.Ordinal);
    static void Assert(bool ok,string message) {
      if(!ok)throw new Exception(message);
    }
    static SortedDictionary<string,object> Obj(params object[] pairs) {
      SortedDictionary<string,object> v=new SortedDictionary<string,object>(StringComparer.Ordinal);
      for(int i=0;i<pairs.Length;i+=2)v.Add((string)pairs[i],pairs[i+1]);
      return v;
    }
    static object Call(string profile,string operation,object payload,Action<string> fault=null) {
      return new WindowsProfileStore(root,fault).Execute(ProfileJson.Json(Obj("version",1,"operation",operation,"profileId",profile,"payload",payload)));
    }
    static SortedDictionary<string,object> Result(object value) {
      return (SortedDictionary<string,object>)value;
    }
    static void Initialize(string profile) {
      Call(profile,"initialize",Obj());
    }
    static object Inspect(string profile,string id) {
      return Call(profile,"inspect",Obj("enrollmentId",id));
    }
    static SortedDictionary<string,object> Prepare(string profile,long expected,string id,string install) {
      object selection=Obj("version",1,"profileId",profile,"generation",expected+1,"windowsOwnerSid",sid,"distributionName","Ubuntu-24.04","registrationIdentity","test-observation","linuxUser","fixture-user","linuxUid",1000,"linuxHome","/home/fixture-user","filesystemPolicy","wsl-linux");
      SortedDictionary<string,object> binding=new SortedDictionary<string,object>((SortedDictionary<string,object>)selection,StringComparer.Ordinal);
      binding.Add("installationId",install);
      binding.Add("stateRoot","/home/fixture-user/.insrc-fixture");
      return Obj("expectedGeneration",expected,"intent",Obj("version",1,"enrollmentId",id,"selection",selection,"bootstrapArtifactDigest",new string('a',64),"installationPurpose","qualification"),"binding",binding);
    }
    static object Commit(string profile,string id,long expected,object prepared) {
      SortedDictionary<string,object> pending=Result(Result(prepared)["operation"]);
      return Call(profile,"commit",Obj("enrollmentId",id,"expectedGeneration",expected,"pendingDigest",pending["pendingDigest"]));
    }
    static void Refuses(string name,Action action) {
      bool failed=false;
      try {
        action();
      }
      catch(Exception) {
        failed=true;
      }
      Assert(failed,"unexpected success: "+name);
      passed.Add(name);
    }
    static string Journal(string profile) {
      return Path.Combine(root,ProfileJson.Hash(profile),"journal.v1");
    }
    [StructLayout(LayoutKind.Sequential)]struct Overlapped {
      internal IntPtr Internal,InternalHigh;
      internal uint Offset,OffsetHigh;
      internal IntPtr Event;
    }
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool LockFileEx(SafeFileHandle h,uint flags,uint reserved,uint low,uint high,ref Overlapped value);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool UnlockFileEx(SafeFileHandle h,uint reserved,uint low,uint high,ref Overlapped value);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern bool CreateHardLinkW(string link,string existing,IntPtr security);
    [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]static extern SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]static extern bool DeviceIoControl(SafeFileHandle h,uint code,byte[] input,int size,IntPtr output,int outputSize,out int count,IntPtr overlap);
    static void Junction(string path,string target) {
      Directory.CreateDirectory(path);
      string substitute=@"\??\"+target;
      byte[] names=Encoding.Unicode.GetBytes(substitute+"\0"+target+"\0"),buffer=new byte[16+names.Length];
      Array.Copy(BitConverter.GetBytes(0xa0000003u),buffer,4);
      Array.Copy(BitConverter.GetBytes((ushort)(buffer.Length-8)),0,buffer,4,2);
      Array.Copy(BitConverter.GetBytes((ushort)(substitute.Length*2)),0,buffer,10,2);
      Array.Copy(BitConverter.GetBytes((ushort)((substitute.Length+1)*2)),0,buffer,12,2);
      Array.Copy(BitConverter.GetBytes((ushort)(target.Length*2)),0,buffer,14,2);
      Array.Copy(names,0,buffer,16,names.Length);
      using(SafeFileHandle h=CreateFile(path,0x40000000,0,IntPtr.Zero,3,0x02200000,IntPtr.Zero)) {
        int count;
        Assert(!h.IsInvalid&&DeviceIoControl(h,0x900a4,buffer,buffer.Length,IntPtr.Zero,0,out count,IntPtr.Zero),"fixture junction");
      }
    }
    static void MatrixSequence(string id,string installation,Action<string> fault) {
      Call("matrix","initialize",Obj(),fault);
      SortedDictionary<string,object> pending=Prepare("matrix",0,id,installation);
      Call("matrix","reserve-intent",Obj("expectedGeneration",0,"intent",pending["intent"]),fault);
      object prepared=Call("matrix","prepare",pending,fault);
      Call("matrix","commit",Obj("expectedGeneration",0,"enrollmentId",id,"pendingDigest",Result(Result(prepared)["operation"])["pendingDigest"]),fault);
      object inspected=Call("matrix","inspect",Obj("enrollmentId",id),fault);
      Assert((long)Result(inspected)["generation"]==1&&(string)Result(Result(inspected)["active"])["installationId"]==installation,"matrix binding");
    }
    static void InterruptionMatrix() {
      string saved=root,installation=Guid.NewGuid().ToString(),id=Guid.NewGuid().ToString();
      List<string> trace=new List<string>();root=saved+"-baseline";
      try {
        MatrixSequence(id,installation,delegate(string point){trace.Add(point);});
        Assert(trace.Count>60,"incomplete native trace");
        foreach(string mode in new string[]{"fault","cancel"})for(int occurrence=0;occurrence<trace.Count;occurrence++) {
          root=saved+"-"+mode+"-"+occurrence;int seen=0;bool hit=false,returned=false;
          try {
            MatrixSequence(id,installation,delegate(string point){
              Assert(point==trace[seen],"native event trace changed");
              if(seen++==occurrence){hit=true;if(mode=="cancel")throw new OperationCanceledException("fixture cancellation");throw new IOException("fixture persistence interruption");}
            });returned=true;
          } catch(OperationCanceledException){Assert(mode=="cancel","unexpected cancellation");}catch(IOException){}
          Assert(hit&&!returned,"interrupted native owner returned positive");
          Dictionary<string,byte[]> retained=new Dictionary<string,byte[]>();
          string parent=Path.GetDirectoryName(root);
          foreach(string directory in Directory.GetDirectories(parent,Path.GetFileName(root)+"*"))foreach(string file in Directory.GetFiles(directory,"*",SearchOption.AllDirectories))retained.Add(file,File.ReadAllBytes(file));
          // Exact operation retry may reconcile complete publication. Partial
          // initialization/bytes remain recovery; never adopt or truncate them.
          try {
            object current=Inspect("matrix",id);
            Assert(Result(current)["active"]==null||(string)Result(Result(current)["active"])["installationId"]==installation,"matrix installation changed");
            SortedDictionary<string,object> pending=Prepare("matrix",0,id,installation);
            Call("matrix","reserve-intent",Obj("expectedGeneration",0,"intent",pending["intent"]));
            object prepared=Call("matrix","prepare",pending);Commit("matrix",id,0,prepared);
          }catch(IOException){}catch(InvalidDataException){}
          foreach(KeyValuePair<string,byte[]> file in retained) {
            Assert(File.Exists(file.Key),"uncertain evidence removed");byte[] now=File.ReadAllBytes(file.Key);Assert(now.Length>=file.Value.Length,"uncertain evidence truncated");
            for(int i=0;i<file.Value.Length;i++)Assert(now[i]==file.Value[i],"uncertain evidence overwritten");
          }
          passed.Add("native-"+mode+"-occurrence-"+occurrence+"-"+trace[occurrence]);
        }
        matrixCoverage=Obj("eventCount",trace.Count,"runs",trace.Count*2,"trace",trace.ToArray());
      }finally{root=saved;}
    }
    static void Run() {
      string installation=Guid.NewGuid().ToString(),id=Guid.NewGuid().ToString();
      Initialize("A");
      object empty=Inspect("A",id);
      Assert(Result(empty)["active"]==null&&(long)Result(empty)["generation"]==0,"implicit binding");
      passed.Add("explicit-empty-profile-no-default");
      object payload=Prepare("A",0,id,installation),prepared=Call("A","prepare",payload);
      captures.Add("prepare",Obj("command",Obj("version",1,"operation","prepare","profileId","A","payload",payload),"result",prepared));
      Assert(Result(prepared)["active"]==null,"pending became active");
      passed.Add("pending-is-not-active");
      Assert(ProfileJson.Json(prepared)==ProfileJson.Json(Call("A","prepare",payload)),"same intent not idempotent");
      passed.Add("same-intent-joins");
      Refuses("changed-intent-refused",delegate {
        SortedDictionary<string,object> changed=Prepare("A",0,id,Guid.NewGuid().ToString());
        Call("A","prepare",changed);
      });
      Refuses("different-pending-refused",delegate {
        Call("A","prepare",Prepare("A",0,Guid.NewGuid().ToString(),installation));
      });
      object committed=Commit("A",id,0,prepared);
      captures.Add("committed-inspection",Obj("command",Obj("version",1,"operation","inspect","profileId","A","payload",Obj("enrollmentId",id)),"result",committed));
      Assert((long)Result(committed)["generation"]==1,"commit missing");
      Assert(ProfileJson.Json(committed)==ProfileJson.Json(Commit("A",id,0,prepared)),"commit retry changed");
      passed.Add("commit-flush-readback-idempotent");
      Refuses("stale-generation-refused",delegate {
        Call("A","prepare",Prepare("A",0,Guid.NewGuid().ToString(),installation));
      });
      string second=Guid.NewGuid().ToString();
      object secondPrepared=Call("A","prepare",Prepare("A",1,second,installation));
      Commit("A",second,1,secondPrepared);
      Refuses("obsolete-commit-retry-refused",delegate {
        Commit("A",id,0,prepared);
      });
      Initialize("B");
      string other=Guid.NewGuid().ToString();
      object otherPrepared=Call("B","prepare",Prepare("B",0,other,installation));
      object otherCommitted=Commit("B",other,0,otherPrepared);
      Assert((long)Result(otherCommitted)["generation"]==1&&(long)Result(Inspect("A",second))["generation"]==2,"global generation fence");
      Assert((string)Result(Result(otherCommitted)["active"])["installationId"]==installation,"installation changed");
      passed.Add("independent-profiles-share-installation");
      Refuses("existing-profile-not-adopted",delegate {
        Initialize("A");
      });
      Assert(!Directory.Exists(Path.Combine(root,ProfileJson.Hash("A")+".pending-v1")),"retry created staging state");
      using(FileStream guard=new FileStream(Path.Combine(root,"guard.v1"),FileMode.Open,FileAccess.ReadWrite,FileShare.ReadWrite)) {
        Overlapped held=new Overlapped();
        Assert(LockFileEx(guard.SafeFileHandle,3,0,1,0,ref held),"fixture lock");
        try {
          Refuses("kernel-lock-not-stolen",delegate {
            Inspect("A",id);
          });
        }
        finally {
          Assert(UnlockFileEx(guard.SafeFileHandle,0,1,0,ref held),"fixture unlock");
        }
      }
      Inspect("A",id);
      passed.Add("released-kernel-lock-reusable");
      DirectorySecurity saved=Directory.GetAccessControl(root,AccessControlSections.Access|AccessControlSections.Owner|AccessControlSections.Group);
      try {
        DirectorySecurity broad=Directory.GetAccessControl(root);
        broad.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.WorldSid,null),FileSystemRights.Write,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));
        Directory.SetAccessControl(root,broad);
        Refuses("broad-directory-acl-refused",delegate {
          Inspect("A",id);
        });
      }
      finally {
        DirectorySecurity restored=new DirectorySecurity();
        restored.SetSecurityDescriptorBinaryForm(saved.GetSecurityDescriptorBinaryForm(),AccessControlSections.Access|AccessControlSections.Owner|AccessControlSections.Group);
        Directory.SetAccessControl(root,restored);
      }
      FileSecurity savedFile=File.GetAccessControl(Journal("A"));
      try {
        FileSecurity inherited=File.GetAccessControl(Journal("A"));
        inherited.SetAccessRuleProtection(false,true);
        File.SetAccessControl(Journal("A"),inherited);
        Refuses("inherited-file-acl-refused",delegate {
          Inspect("A",id);
        });
      }
      finally {
        FileSecurity restored=new FileSecurity();
        restored.SetSecurityDescriptorBinaryForm(savedFile.GetSecurityDescriptorBinaryForm(),AccessControlSections.Access|AccessControlSections.Owner|AccessControlSections.Group);
        File.SetAccessControl(Journal("A"),restored);
      }
      string link=Path.Combine(Path.GetDirectoryName(root),"hard-link");
      Assert(CreateHardLinkW(link,Journal("A"),IntPtr.Zero),"fixture hardlink");
      try {
        Refuses("hard-linked-journal-refused",delegate {
          Inspect("A",id);
        });
      }
      finally {
        File.Delete(link);
      }
      string alias=Path.Combine(Path.GetDirectoryName(root),"junction");
      Junction(alias,root);
      try {
        Refuses("reparse-traversal-refused",delegate {
          new WindowsProfileStore(alias,null).Execute(ProfileJson.Json(Obj("version",1,"operation","inspect","profileId","A","payload",Obj("enrollmentId",id))));
        });
      }
      finally {
        Directory.Delete(alias);
      }
      Initialize("pin");
      string pinId=Guid.NewGuid().ToString();
      bool blocked=false;
      Call("pin","prepare",Prepare("pin",0,pinId,installation),delegate(string point) {
        if(point=="before-write") {
          try {
            Directory.Move(root,root+"-moved");
          }
          catch(IOException) {
            blocked=true;
          }
          Assert(blocked,"retained directory replaced");
        }
      });
      Assert(blocked,"pin check not exercised");
      passed.Add("substituted-directory-blocked-by-retained-handle");
      foreach(string point in new string[] {
        "before-write","after-write","after-flush","after-readback"
      }
      ) {
        string profile="fault-"+point,operation=Guid.NewGuid().ToString();
        Initialize(profile);
        Refuses(point+"-never-positive",delegate {
          Call(profile,"prepare",Prepare(profile,0,operation,installation),delegate(string hit) {
            if(hit==point)throw new IOException("injected "+point);
          });
        });
        object inspected=Inspect(profile,operation);
        Assert(Result(inspected)["active"]==null,"fault active");
        Assert((Result(inspected)["operation"]!=null)==(point!="before-write"),"lost inspectable intent");
        passed.Add(point+"-exact-intent-inspectable");
      }
      Initialize("partial");
      string partial=Guid.NewGuid().ToString();
      object partialPrepared=Call("partial","prepare",Prepare("partial",0,partial,installation));
      File.AppendAllText(Journal("partial"),"partial-frame",ProfileJson.Utf8);
      string before=File.ReadAllText(Journal("partial"));
      object partialInspection=Inspect("partial",partial);
      Assert((bool)Result(partialInspection)["recoveryRequired"]&&Result(partialInspection)["active"]==null&&Result(partialInspection)["operation"]!=null,"partial tail not fenced");
      Refuses("partial-journal-commit-refused",delegate {
        Commit("partial",partial,0,partialPrepared);
      });
      Assert(File.ReadAllText(Journal("partial"))==before,"partial journal altered");
      passed.Add("partial-journal-retained-for-exact-intent");
      Refuses("duplicate-json-key-refused",delegate {
        new WindowsProfileStore(root,null).Execute("{\"version\":1,\"version\":1,\"operation\":\"initialize\",\"profileId\":\"duplicate\",\"payload\":{}}");
      });
      Refuses("unknown-request-field-refused",delegate {
        new WindowsProfileStore(root,null).Execute("{\"version\":1,\"operation\":\"initialize\",\"profileId\":\"unknown\",\"payload\":{},\"command\":\"anything\"}");
      });
      Initialize("bad-owner");
      SortedDictionary<string,object> wrong=Prepare("bad-owner",0,Guid.NewGuid().ToString(),installation);
      Result(Result(wrong["intent"])["selection"])["windowsOwnerSid"]="S-1-5-18";
      Refuses("wrong-token-owner-refused-before-write",delegate {
        Call("bad-owner","prepare",wrong);
      });
      Initialize("legacy");
      File.WriteAllText(Journal("legacy"),"legacy or partial header",ProfileJson.Utf8);
      Refuses("incompatible-record-refused",delegate {
        Inspect("legacy",id);
      });
      Initialize("oversize");
      using(FileStream oversized=new FileStream(Journal("oversize"),FileMode.Open,FileAccess.Write)) {
        oversized.SetLength(4*1024*1024+1);
      }
      Refuses("bounded-journal-refused",delegate {
        Inspect("oversize",id);
      });
      foreach(string point in new string[]{"before-directory-publish","after-directory-publish"}) {
        string profile="fault-"+point;
        Refuses(point+"-never-positive",delegate {
          Call(profile,"initialize",Obj(),delegate(string hit) { if(hit==point)throw new IOException("injected directory publish uncertainty"); });
        });
        if(point=="before-directory-publish") {
          Assert(Directory.Exists(Path.Combine(root,ProfileJson.Hash(profile)+".pending-v1")),"lost directory intent");
          Refuses("interrupted-initialize-not-adopted",delegate { Initialize(profile); });
        } else {
          Assert((long)Result(Inspect(profile,id))["generation"]==0,"unacknowledged directory became a binding");
          passed.Add("published-empty-profile-inspectable");
        }
      }
      Initialize("response-capacity");
      string capacityId=Guid.NewGuid().ToString();
      SortedDictionary<string,object> capacity=Prepare("response-capacity",0,capacityId,installation);
      SortedDictionary<string,object> capSelection=Result(Result(capacity["intent"])["selection"]),capBinding=Result(capacity["binding"]);
      capSelection["registrationIdentity"]=capBinding["registrationIdentity"]=new string('\u6f22',4000);
      capSelection["linuxHome"]=capBinding["linuxHome"]="/"+new string('h',4000);
      capBinding["stateRoot"]="/"+new string('\u6f22',4000);
      string priorBytes=File.ReadAllText(Journal("response-capacity"));
      Refuses("unreportable-commit-refused-before-prepare",delegate { Call("response-capacity","prepare",capacity); });
      Assert(File.ReadAllText(Journal("response-capacity"))==priorBytes&&Result(Inspect("response-capacity",capacityId))["operation"]==null,"unreportable pending state was persisted");
      Initialize("intent-fence");
      string fenceId=Guid.NewGuid().ToString();
      SortedDictionary<string,object> fence=Prepare("intent-fence",0,fenceId,installation),intentOnly=Obj("expectedGeneration",0,"intent",fence["intent"]);
      object intentHeld=Call("intent-fence","reserve-intent",intentOnly);
      Assert((long)Result(intentHeld)["generation"]==0&&Result(intentHeld)["active"]==null&&Result(intentHeld)["operation"]!=null&&Result(Result(intentHeld)["operation"]).ContainsKey("intentDigest"),"intent reservation published binding");
      captures.Add("intent-reservation",Obj("command",Obj("version",1,"operation","reserve-intent","profileId","intent-fence","payload",intentOnly),"result",intentHeld));
      passed.Add("host-intent-reserved-without-binding");
      Assert(ProfileJson.Json(Call("intent-fence","reserve-intent",intentOnly))==ProfileJson.Json(intentHeld),"intent retry changed");
      passed.Add("same-host-intent-fence-joins");
      SortedDictionary<string,object> competing=Prepare("intent-fence",0,Guid.NewGuid().ToString(),Guid.NewGuid().ToString());
      Result(Result(competing["intent"])["selection"])["registrationIdentity"]="another-registration";
      Refuses("competing-context-intent-refused-before-binding",delegate{Call("intent-fence","reserve-intent",Obj("expectedGeneration",0,"intent",competing["intent"]));});
      object fencePending=Call("intent-fence","prepare",fence);
      Assert(Result(fencePending)["operation"]!=null&&Result(fencePending)["active"]==null,"intent upgrade not pending");
      passed.Add("host-intent-upgrades-to-exact-pending");
      Commit("intent-fence",fenceId,0,fencePending);
      string laterId=Guid.NewGuid().ToString();SortedDictionary<string,object> later=Prepare("intent-fence",1,laterId,installation);
      Call("intent-fence","reserve-intent",Obj("expectedGeneration",1,"intent",later["intent"]));
      object laterPending=Call("intent-fence","prepare",later);Commit("intent-fence",laterId,1,laterPending);
      passed.Add("host-intent-fence-advances-only-after-commit");
      Refuses("obsolete-host-intent-fence-refused",delegate{Call("intent-fence","reserve-intent",intentOnly);});
      InterruptionMatrix();
    }
    public static int Main(string[] args) {
      Console.OutputEncoding=ProfileJson.Utf8;
      string stage=Path.Combine(Path.GetTempPath(),"insrc-profile-"+Guid.NewGuid().ToString("N"));
      Directory.CreateDirectory(stage);
      root=Path.Combine(stage,"profiles");
      using(WindowsIdentity who=WindowsIdentity.GetCurrent())sid=who.User.Value;
      try {
        Run();
        Console.WriteLine(ProfileJson.Json(Obj("version",1,"passed",passed.ToArray(),"caseCount",passed.Count,"interruptionCoverage",matrixCoverage,"windowsOwnerSid",sid,"captures",captures,"fixture",stage,"canonicalVectorDigest",ProfileJson.Hash(ProfileJson.Json(Obj("a","\u003c\u003e\u0026\u0027\ud83d\ude00\u2028","z",9007199254740991L))))));
        return 0;
      }
      catch(Exception e) {
        Console.Error.WriteLine(ProfileJson.Json(passed.ToArray()));
        Console.Error.WriteLine(e.ToString());
        return 2;
      }
      finally {
        Directory.Delete(stage,true);
      }
    }
  }
}
