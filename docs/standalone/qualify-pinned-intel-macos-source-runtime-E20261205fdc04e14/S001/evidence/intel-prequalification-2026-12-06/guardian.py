import os,sys,subprocess,signal,json,time
root,script,label=sys.argv[1:]
log=open(root+'/'+label+'.log','wb')
p=subprocess.Popen(['/usr/bin/sudo','-u','subho','/bin/bash',script,root],stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
with open(root+'/'+label+'-actor.json','w') as f:json.dump({'pid':p.pid,'guardian':os.getpid(),'script':script,'started':time.time()},f)
timedout=False
try:code=p.wait(timeout=2700)
except subprocess.TimeoutExpired:
 timedout=True;os.killpg(p.pid,signal.SIGTERM)
 try:code=p.wait(timeout=10)
 except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);code=p.wait()
log.close()
with open(root+'/'+label+'-result.json','w') as f:json.dump({'code':code,'timedOut':timedout,'confirmedWait':True,'ended':time.time()},f)
