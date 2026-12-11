/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Native development fixture. No filesystem, registry, admission or app effects.
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Reflection;
namespace Insrc.Wsl {
 public static class BootstrapCodecFixture {
  static void Require(bool condition){if(!condition)throw new Exception("codec-fixture");}
  public static int Main(string[] args){
   if(args.Length==1&&args[0]=="--small-frame-reader"){
    ProfileJson.Record(ProfileJson.Parse(Console.ReadLine()),"version","domain","sequence","operation","status");
    Require(ProfileJson.Parse(Console.ReadLine())==null);
    Console.WriteLine("SMALL-FRAME-ACK");return 0;
   }
   Require(args.Length==0);
   int passed=0;
   foreach(string wire in new string[]{"[]","[null,true,false,1,\"text\",[],{}]","{\"entries\":[{\"kind\":\"file\",\"mode\":384,\"path\":\"example\",\"size\":1}],\"rootMode\":448,\"version\":1}","{\"parentIdentities\":[\"one\",\"two\"],\"revokedKeyIds\":[]}"}){
    if(ProfileJson.Json(ProfileJson.Parse(wire))!=wire)throw new Exception("codec-roundtrip-"+passed);passed++;
   }
   Require(ProfileJson.Json(ProfileJson.Parse("[\"\\ud83d\\ude00\"]"))=="[\"\ud83d\ude00\"]");passed++;
   Require(ProfileJson.Json(ProfileJson.Parse("[\"\\/\"]"))=="[\"/\"]");passed++;
   // Construct actual 512 elements; no empty/null slot is inferred by parsing.
   string[] values=new string[512];for(int i=0;i<values.Length;i++)values[i]="0";
   string maximum="["+String.Join(",",values)+"]";Require(ProfileJson.Json(ProfileJson.Parse(maximum))==maximum);passed++;
   foreach(string wire in new string[]{maximum.Substring(0,maximum.Length-1)+",0]","[1,]","[,1]","[1","[{\"same\":1,\"same\":2}]","[1.1]","[1e1]","[-1]","[\"\\ud800\"]","[\"\\udc00\"]","[\"\\ud800a\"]","[\"\\udc00\\ud800\"]","[\"\\ud800\\ud800\"]","[\"\\uQQQQ\"]","[\"\\u123\"]","[\"\\x\"]","[[[[[[[[[[[[[[[[[[0]]]]]]]]]]]]]]]]]]"}){
    bool refused=false;try{ProfileJson.Parse(wire);}catch(InvalidDataException){refused=true;}if(!refused)throw new Exception("codec-refusal-"+passed);passed++;
   }
   bool closed=false;try{ProfileJson.Record(ProfileJson.Parse("{\"extra\":[],\"version\":1}"),"version");}catch(InvalidDataException){closed=true;}Require(closed);passed++;
   // Exercise the actual native writer, including its buffered FileStream.
   // The peer must receive a small reply BEFORE EOF or another large write.
   using(Process peer=new Process()){
    peer.StartInfo.FileName=Assembly.GetExecutingAssembly().Location;peer.StartInfo.Arguments="--small-frame-reader";peer.StartInfo.UseShellExecute=false;peer.StartInfo.CreateNoWindow=true;
    peer.StartInfo.RedirectStandardInput=true;peer.StartInfo.RedirectStandardOutput=true;peer.StartInfo.RedirectStandardError=true;bool started=false;
    try{
     started=peer.Start();Require(started);
     MethodInfo writer=typeof(BootstrapHost).GetMethod("EnvironmentReply",BindingFlags.Static|BindingFlags.NonPublic);Require(writer!=null);
     writer.Invoke(null,new object[]{peer,1L,"trust",null,"ok",Stopwatch.StartNew(),7000});
     Require(peer.WaitForExit(5000));Require(peer.ExitCode==0&&peer.StandardOutput.ReadToEnd().Trim()=="SMALL-FRAME-ACK");passed++;
    }finally{if(started&&!peer.HasExited){peer.Kill();Require(peer.WaitForExit(5000));}}
   }
   Console.WriteLine("{\"cases\":"+passed+",\"phase\":\"passed\",\"scope\":\"native-codec-and-small-frame-only\",\"version\":1}");return 0;
  }
 }
}
