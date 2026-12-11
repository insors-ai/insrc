/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Private qualification fixture, compiled with the current authenticated
// bootstrap and native profile store. Never an installed command or authority.
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Principal;
using System.Threading;

namespace Insrc.Wsl {
 internal static class EnrollmentNativeFixture {
  internal const string ProfilePrefix = "__INSRC_T16_PROFILE_PREFIX__";
  internal const string OwnerSid = "__INSRC_T16_OWNER_SID__";
  static readonly HashSet<string> Points = new HashSet<string>(new string[]{
   "before-directory-create","after-directory-create","before-file-create","after-file-create",
   "before-file-flush","after-file-flush","before-stream-read","after-stream-read",
   "before-stream-write","after-stream-write","before-directory-publish","after-directory-publish",
   "before-write","before-append","after-write","after-flush","after-readback"
  },StringComparer.Ordinal);

  // The extra envelope belongs only to this measured fixture. The production
  // profile codec and all native filesystem/ACL/locking checks are unchanged.
  internal static object Execute(string wire) {
   using(WindowsIdentity current=WindowsIdentity.GetCurrent()) {
    if(current.User.Value!=OwnerSid)throw new InvalidDataException("fixture-owner");
   }
   SortedDictionary<string,object> wrapper=ProfileJson.Record(ProfileJson.Parse(wire),"version","command","fault");
   ProfileJson.Number(wrapper["version"],1,1);
   SortedDictionary<string,object> command=ProfileJson.Record(wrapper["command"],"version","operation","profileId","payload");
   string profile=ProfileJson.Profile(command["profileId"]);
   if(!profile.StartsWith(ProfilePrefix+"-",StringComparison.Ordinal))throw new InvalidDataException("fixture-profile");
   Action<string> inject=null;
   if(wrapper["fault"]!=null) {
    SortedDictionary<string,object> fault=ProfileJson.Record(wrapper["fault"],"point","occurrence","mode");
    string point=ProfileJson.Text(fault["point"],64),mode=ProfileJson.Text(fault["mode"],16);
    long occurrence=ProfileJson.Number(fault["occurrence"],0,4096);
    if(mode=="timeout") {
     if(point!="before-command"||occurrence!=0)throw new InvalidDataException("fixture-timeout");
     Console.Error.WriteLine("insrc t16 fault-hit timeout before-command 0");
     Thread.Sleep(20000);
    } else {
     if(!Points.Contains(point)||(mode!="fault"&&mode!="cancel"))throw new InvalidDataException("fixture-fault");
     long seen=0;
     inject=delegate(string observed) {
      if(observed!=point)return;
      if(seen++!=occurrence)return;
      Console.Error.WriteLine("insrc t16 fault-hit "+mode+" "+point+" "+occurrence);
      if(mode=="cancel")throw new OperationCanceledException("fixture cancellation");
      throw new IOException("fixture persistence failure");
     };
    }
   }
   return new WindowsProfileStore(WindowsProfileStore.FixedRoot(),inject).Execute(ProfileJson.Json(command));
  }
 }
}
