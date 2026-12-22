/* Copyright (c) Procix Software India. Licensed under the MIT License. */
// Actual shell32 argv decoding against the current native observer's quoting.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
namespace Insrc.Wsl {
 internal static class ArgvNativeFixture {
  [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]
  static extern IntPtr CommandLineToArgvW(string command,out int count);
  [DllImport("kernel32.dll")]static extern IntPtr LocalFree(IntPtr memory);
  public static int Main(string[] args) {
   if(args.Length!=0)throw new InvalidDataException("fixture-argv");
   Console.OutputEncoding=new UTF8Encoding(false,true);
   var results=new List<object>();
   string[] vectors={"","alpha","two words","quoted\"value","a\\\"b","trailing\\","two trailing\\\\","日本語 name","\ud83d\ude42 space","x&y","x;y","x|y","x>y","a\tb","a\rb","a\nb"};
   for(int i=0;i<vectors.Length;i++) {
    string value=vectors[i],quoted=Observer.QuoteArgument(value);int count;
    IntPtr native=CommandLineToArgvW("fixture.exe "+quoted,out count);
    if(native==IntPtr.Zero)throw new InvalidDataException("native-argv-unavailable");
    try {
     if(count!=2||Marshal.PtrToStringUni(Marshal.ReadIntPtr(native,IntPtr.Size))!=value)throw new InvalidDataException("native-argv-mismatch");
     results.Add(new {caseId="shell32-roundtrip-"+i,expected=value,quoted=quoted,result="pass"});
    }finally{LocalFree(native);}
   }
   string[] invalid={null,"nul\0value","\ud800","\udc00"};
   for(int i=0;i<invalid.Length;i++) {
    bool refused=false;try{Observer.QuoteArgument(invalid[i]);}catch(ArgumentException){refused=true;}catch(InvalidDataException){refused=true;}
    if(!refused)throw new InvalidDataException("invalid-argv-accepted");
    results.Add(new {caseId="invalid-encoding-"+i,expected="refused",result="pass"});
   }
   Console.WriteLine(new JavaScriptSerializer().Serialize(new {version=1,phase="completed",qualification=false,cases=results}));return 0;
  }
 }
}
