# Copyright (c) Procix Software India. Licensed under the MIT License.
"""Owned bootstrap-cache test mutation, never a product recovery/cleanup API."""
import base64, hashlib, json, os, pathlib, pwd, stat, sys

NODE_SHA='07c8aafa60644fb81adefa1ee7da860eb1920851ffdc9a37020ab0be47fbc10e'

def main():
    action=sys.argv[1];expected=json.loads(base64.b64decode(sys.argv[2],validate=True))
    assert action in ('tamper','restore') and set(expected)=={'intent','originalDigest','changedDigest','firstByte'}
    user=pwd.getpwuid(os.getuid());intent=expected['intent'];selection=intent['selection']
    assert os.getuid()==os.geteuid()==user.pw_uid==selection['linuxUid']>0 and user.pw_name==selection['linuxUser'] and user.pw_dir==selection['linuxHome']
    assert intent['installationPurpose']=='qualification'
    cache=user.pw_dir+'/.insrc-wsl-bootstrap-v1';work=cache+'/qualification/'+intent['enrollmentId']
    assert json.loads(pathlib.Path(work+'/intent.json').read_bytes())==intent
    ready=json.loads(pathlib.Path(user.pw_dir+'/.insrc-wsl-bootstrap-v1.ready.json').read_bytes());identity=os.lstat(cache)
    assert ready['uid']==user.pw_uid and ready['home']==user.pw_dir and ready['cache']==cache and ready['device']==str(identity.st_dev) and ready['inode']==str(identity.st_ino)
    path=cache+'/runtime-state/runtimes/node-v22.22.1-linux-x64/'+NODE_SHA+'/distribution/lib/node_modules/npm/bin/npm-cli.js'
    parents=[];fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC);parents.append(fd)
    try:
        for component in path[1:].split('/')[:-1]:
            fd=os.open(component,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=fd);parents.append(fd);s=os.fstat(fd)
            assert s.st_uid in (0,user.pw_uid) and not stat.S_IMODE(s.st_mode)&0o022
        file=os.open('npm-cli.js',os.O_RDWR|os.O_NOFOLLOW|os.O_NONBLOCK|os.O_CLOEXEC,dir_fd=fd)
        try:
            before=os.fstat(file);assert stat.S_ISREG(before.st_mode) and before.st_uid==user.pw_uid and before.st_nlink==1 and not before.st_mode&0o077 and 0<before.st_size<65536
            data=os.read(file,65537);digest=hashlib.sha256(data).hexdigest()
            assert digest==expected['originalDigest' if action=='tamper' else 'changedDigest']
            first=expected['firstByte']^(1 if action=='tamper' else 0)
            assert os.pwrite(file,bytes([first]),0)==1;os.fsync(file);data=os.pread(file,65537,0)
            assert hashlib.sha256(data).hexdigest()==expected['changedDigest' if action=='tamper' else 'originalDigest']
            named=os.stat('npm-cli.js',dir_fd=fd,follow_symlinks=False);assert (before.st_dev,before.st_ino)==(named.st_dev,named.st_ino)
        finally:os.close(file)
        os.fsync(fd);print(json.dumps({'phase':action+'-confirmed','scope':'owned-cached-npm-only'},separators=(',',':')))
    finally:
        for fd in reversed(parents):os.close(fd)

if __name__=='__main__':main()
