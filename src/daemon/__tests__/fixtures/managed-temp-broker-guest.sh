#!/bin/busybox sh
# Copyright (c) Procix Software India. Licensed under the MIT License.
# Init for a disposable Linux guest with one newly formatted ext4 disk.
set -eu
umask 077
/bin/busybox --install -s /bin
export PATH=/bin
trap 'echo "FAIL: managed temp broker guest"; poweroff -f' EXIT
mount -t proc proc /proc
mount -t devtmpfs devtmpfs /dev
echo "Guest kernel: $(uname -r)"
mount --make-rprivate /
mkdir -m 700 /control /outside /actor /writer /extra
mount -t ext4 /dev/vda /actor
chmod 700 /actor
mount -o bind /actor /writer

mount_id() (
  exec 5<"$1"
  awk '/^mnt_id:/ { print $2 }' /proc/self/fdinfo/5
)

row() (
  change=$(stat -c %Z "$1")$(stat -c %z "$1" | cut -d. -f2 | cut -d' ' -f1)
  modified=$(stat -c %Y "$1")$(stat -c %y "$1" | cut -d. -f2 | cut -d' ' -f1)
  mode=$(stat -c %f "$1")
  set -- "$(stat -c '%d %i' "$1")" "$change" "$modified" "$(stat -c %s "$1")" "$((0x$mode))" "$(stat -c %h "$1")" "$2"
  echo "$*"
)

actor_mount=$(mount_id /actor)
writer_mount=$(mount_id /writer)
device=$(stat -c %d /actor)
inode=$(stat -c %i /actor)
digest=$(printf '%064d' 0)
quarantine=.insrc-quarantine-00000000-0000-4000-8000-000000000001
mkdir /writer/entry
printf original >/writer/entry/file
printf outside >/outside/file
{
  row /writer/entry -
  row /writer/entry/file 66696c65
} >/control/manifest

broker() {
  exec /bin/insrc-removal remove-guarded /actor "$device" "$inode" "$actor_mount" \
    entry "$quarantine" /control/manifest /control/receipt "$digest" /writer "$writer_mount"
}

expect_exit() {
  expected=$1
  shift
  result=0
  ( "$@" ) || result=$?
  test "$result" = "$expected"
}

mount -o bind /actor /extra
expect_exit 7 broker
test "$(cat /writer/entry/file)" = original
umount /extra
echo 'PASS: unexpected writable alias refused before mutation'

exec 8<>/writer/entry/file
expect_exit 8 broker
test "$(cat /writer/entry/file)" = original
test ! -e "/actor/$quarantine"
test ! -e /control/receipt
echo 'PASS: active writer defers cleanup and leaves the payload in place'
exec 8>&-

exec 9</writer/entry
INSRC_MANAGED_TEMP_TEST_STOP_AFTER_RENAME=1 broker &
broker_pid=$!
actor_pid=
i=0
while [ "$i" -lt 100 ]; do
  if ! actor_pid=$(cat "/proc/$broker_pid/task/$broker_pid/children" 2>/dev/null); then
    wait "$broker_pid" || echo "Broker exited with status $?"
    exit 1
  fi
  actor_pid=${actor_pid%% *}
  if [ -n "$actor_pid" ] && [ "$(awk '{print $3}' "/proc/$actor_pid/stat" 2>/dev/null)" = T ]; then
    break
  fi
  sleep 0.05
  i=$((i + 1))
done
test "$i" -lt 100
test ! -e /writer/entry
test "$(cat /proc/self/fd/9/file)" = original
if ( printf substitute >/proc/self/fd/9/file ) 2>/dev/null; then exit 1; fi
if mv /proc/self/fd/9/file "/writer/$quarantine/replaced" 2>/dev/null; then exit 1; fi
if mkdir /writer/entry 2>/dev/null; then exit 1; fi
expect_exit 6 /bin/insrc-removal drain /control
echo 'PASS: held directory handle and new writes cannot substitute payload while actor runs'

kill -KILL "$broker_pid"
wait "$broker_pid" || :
i=0
until /bin/insrc-removal drain /control; do
  i=$((i + 1))
  test "$i" -lt 100
  sleep 0.05
done
if [ -r "/proc/$actor_pid/stat" ]; then
  test "$(awk '{print $3}' "/proc/$actor_pid/stat")" = Z
fi
test ! -e /control/receipt
test "$(cat "/writer/$quarantine/file")" = original
if mkdir /writer/entry 2>/dev/null; then exit 1; fi
echo 'PASS: broker death drained the actor, kept writers sealed, and preserved recoverable data'

expect_exit 0 broker
test ! -e "/actor/$quarantine"
test "$(cat /control/receipt)" = "REMOVED $digest"
test "$(cat /outside/file)" = outside
echo 'PASS: recovery under a fresh seal removed exactly the claimed tree'

rm /control/receipt
mkdir /actor/entry
printf original >/actor/entry/file
{
  row /actor/entry -
  row /actor/entry/file 66696c65
} >/control/manifest
mount -o bind /outside/file /actor/entry/file
expect_exit 4 broker
test ! -e "/actor/$quarantine"
test ! -e /control/receipt
test "$(cat /outside/file)" = outside
umount /actor/entry/file
test "$(cat /actor/entry/file)" = original
echo 'PASS: substituted mount is refused before the claimed tree is renamed'

trap - EXIT
poweroff -f
