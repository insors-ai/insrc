#!/usr/bin/python3
import os,sys,json,shutil
root=os.environ['INSRC_QUALIFICATION_ROOT']
record={'event':os.environ.get('npm_lifecycle_event'),'cwd':os.getcwd(),'npmNode':os.environ.get('npm_node_execpath'),'npmCli':os.environ.get('npm_execpath'),'pathNode':os.path.realpath(shutil.which('node')),'nodeOptions':os.environ.get('NODE_OPTIONS'),'nodePath':os.environ.get('NODE_PATH')}
with open(root+'/lifecycle.jsonl','a') as f:f.write(json.dumps(record)+'\n')
os.execv('/bin/sh',['/bin/sh']+sys.argv[1:])
