#!/bin/busybox sh
# Copyright (c) Procix Software India. Licensed under the MIT License.
set -eu
umask 077
/bin/busybox --install -s /bin
export PATH=/bin
trap 'echo "FAIL: managed temp ext4 binding guest"; poweroff -f' EXIT
mount -t proc proc /proc
mount -t devtmpfs devtmpfs /dev
mount --make-rprivate /
echo "Guest kernel: $(uname -r)"
mkdir -p /state /projects/project /payload /alias
mount -t tmpfs -o mode=0700,size=32m tmpfs /payload
mkdir -p /payload/.insrc/temp
scope=$(node /work/entry.mjs prepare)
mkdir "$scope"
mount -t ext4 /dev/vda "$scope"
chmod 700 "$scope"
node /work/entry.mjs provision

umount "$scope"
node /work/entry.mjs missing

# Reserve the recycled mount ID so the same filesystem comes back on a new one.
mount -t tmpfs tmpfs /alias
mount -t ext4 /dev/vda "$scope"
node /work/entry.mjs reopen
umount /alias
mount -o bind "$scope" /alias
node /work/entry.mjs alias
umount /alias

umount "$scope"
mount -t ext4 /dev/vdb "$scope"
chmod 700 "$scope"
node /work/entry.mjs substitute
trap - EXIT
poweroff -f
