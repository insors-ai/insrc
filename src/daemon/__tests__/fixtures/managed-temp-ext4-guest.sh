#!/bin/busybox sh
# Copyright (c) Procix Software India. Licensed under the MIT License.
set -eu
umask 077
/bin/busybox --install -s /bin
export PATH=/bin
trap 'echo "FAIL: managed temp ext4 binding guest"; poweroff -f' EXIT
mount -t proc proc /proc
mount -t devtmpfs devtmpfs /dev
mkdir -p /sys
mount -t sysfs sysfs /sys
mount --make-rprivate /
echo "Guest kernel: $(uname -r)"
mkdir -p /state /projects/project /payload /alias /second-alias /run /etc /var/lib
chmod 755 /run /etc /
printf 'root:x:0:0:root:/:/bin/sh\nwriter:x:1000:1000:writer:/:/bin/sh\n' >/etc/passwd
printf 'root:x:0:\nwriter:x:1000:\n' >/etc/group
chmod 644 /etc/passwd /etc/group
chmod 600 /dev/vda /dev/vdb
mount -t tmpfs -o mode=0700,size=32m tmpfs /payload
mkdir -p /payload/.insrc/temp
chown -R 1000:1000 /payload /state /projects /work
as_writer() {
  su -s /bin/sh writer -c "$1"
}
scope=$(as_writer 'node /work/entry.mjs prepare')
mkdir "$scope"
chown 1000:1000 "$scope"
key=${scope##*/}
broker=/out/bin/insrc-managed-temp-removal
socket=/run/insrc-managed-temp/$key.sock
actor=/run/insrc-managed-temp/private/$key
start_broker() {
  "$broker" serve-ext4 "$1" "$scope" /state/authority 1000 1000 &
  broker_pid=$!
  tries=0
  until [ -S "$socket" ]; do
    if ! kill -0 "$broker_pid" 2>/dev/null; then
      wait "$broker_pid" || echo "Broker exited with status $?"
      exit 1
    fi
    tries=$((tries + 1))
    test "$tries" -lt 100
    sleep 0.05
  done
}
stop_broker() {
  kill "$broker_pid"
  wait "$broker_pid" || :
  umount "$scope"
  umount "$actor"
  rm "$socket"
}
start_broker /dev/vda
if grep -qw insrc_batches=1 /proc/cmdline; then
  as_writer 'node /work/entry.mjs large-prepare'
  as_writer 'node /work/entry.mjs large-first'
  stop_broker
  rejected=0
  "$broker" serve-ext4 /dev/vdb "$scope" /state/authority 1000 1000 || rejected=$?
  test "$rejected" -eq 7
  as_writer 'node /work/entry.mjs large-substitute'
  mount -t tmpfs tmpfs /alias
  mount -t tmpfs tmpfs /second-alias
  start_broker /dev/vda
  umount /alias
  umount /second-alias
  as_writer 'node /work/entry.mjs large-resume'
  as_writer 'node /work/entry.mjs interrupt-retirement'
  stop_broker
  # Keep the same disks and control registry, but rebind in reverse order so
  # the original filesystem gets a different Linux device number.
  first_device=$(basename "$(readlink -f /sys/class/block/vda/device)")
  second_device=$(basename "$(readlink -f /sys/class/block/vdb/device)")
  printf '%s' "$first_device" >/sys/bus/virtio/drivers/virtio_blk/unbind
  printf '%s' "$second_device" >/sys/bus/virtio/drivers/virtio_blk/unbind
  printf '%s' "$second_device" >/sys/bus/virtio/drivers/virtio_blk/bind
  printf '%s' "$first_device" >/sys/bus/virtio/drivers/virtio_blk/bind
  test "$(basename "$(readlink -f /sys/class/block/vdb/device)")" = "$first_device"
  chmod 600 /dev/vda /dev/vdb
  start_broker /dev/vdb
  as_writer 'node /work/entry.mjs large-ambiguous'
  stop_broker
  trap - EXIT
  poweroff -f
fi
as_writer 'node /work/entry.mjs provision'
if as_writer 'unshare -r -m true' >/work/unshare.log 2>&1; then exit 1; fi
grep -Eq 'Operation not permitted|No space left' /work/unshare.log
if as_writer 'test -r /dev/vda' || as_writer "test -x '$actor'"; then exit 1; fi
echo 'PASS: appliance writer cannot create another mount namespace or access the backing device'
as_writer 'node /work/entry.mjs clean'
entry=$(as_writer 'node /work/entry.mjs prepare-foreign')
mkdir /foreign
mount -t tmpfs tmpfs /foreign
printf independent >/foreign/file
mount -o bind /foreign "$actor/$entry"
as_writer 'node /work/entry.mjs refuse-foreign'
test "$(cat /foreign/file)" = independent
umount "$actor/$entry"
umount /foreign
as_writer 'node /work/entry.mjs finish-foreign'

stop_broker
as_writer 'node /work/entry.mjs missing'

# Reserve both recycled mount IDs so the same filesystem comes back on a new one.
mount -t tmpfs tmpfs /alias
mount -t tmpfs tmpfs /second-alias
start_broker /dev/vda
as_writer 'node /work/entry.mjs reopen'
umount /alias
umount /second-alias
mount -o bind "$scope" /alias
as_writer 'node /work/entry.mjs alias'
umount /alias

stop_broker
start_broker /dev/vdb
as_writer 'node /work/entry.mjs substitute'
stop_broker
start_broker /dev/vda
as_writer 'node /work/entry.mjs discovery-first'
as_writer 'node /work/entry.mjs discovery-resume'
stop_broker
trap - EXIT
poweroff -f
