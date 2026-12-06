/* Copyright (c) Procix Software India. Licensed under the MIT License. */
#include <sys/attr.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <errno.h>
#include <dirent.h>
#include <inttypes.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <uuid/uuid.h>

#include "darwin-control.h"

/* Observation does not grant mutation. The Darwin writer boundary and recovery
 * protocol must be qualified before this executable accepts destructive work. */
enum { MUTATION_DISABLED = 7 };
enum { MAX_REL = 4096 };
static uint64_t expected_mount;
static uid_t observation_uid;

static uint64_t mount_id(const struct statfs *volume) {
 return ((uint64_t)(uint32_t)volume->f_fsid.val[0] << 32) | (uint32_t)volume->f_fsid.val[1];
}

static int parse_id(const char *value, uint64_t *number) {
 if (*value < '0' || *value > '9') return 0;
 char *end;
 errno = 0;
 unsigned long long parsed = strtoull(value, &end, 10);
 if (errno || *end) return 0;
 *number = (uint64_t)parsed;
 return 1;
}

static int parse_change(const char *value, int64_t *number) {
 const char *digits = *value == '-' ? value + 1 : value;
 if (*digits < '0' || *digits > '9') return 0;
 char *end;
 errno = 0;
 long long parsed = strtoll(value, &end, 10);
 if (errno || *end) return 0;
 *number = (int64_t)parsed;
 return 1;
}

static int same_mount(int fd) {
 struct statfs volume;
 return fstatfs(fd, &volume) == 0 && mount_id(&volume) == expected_mount;
}

static int still_named(int fd, int parent, const char *path) {
 if (parent >= 0) return 0;
 int current = open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW);
 struct stat held, named;
 int ok = current >= 0 && fstat(fd, &held) == 0 && fstat(current, &named) == 0
  && held.st_dev == named.st_dev && held.st_ino == named.st_ino && same_mount(current);
 if (current >= 0) close(current);
 return ok;
}

static int volume_uuid(int fd, uuid_t value) {
 struct attrlist attributes = { .bitmapcount = ATTR_BIT_MAP_COUNT, .volattr = ATTR_VOL_INFO | ATTR_VOL_UUID };
 struct { uint32_t length; uuid_t value; } result = {0};
 if (fgetattrlist(fd, &attributes, &result, sizeof(result), 0) < 0 || result.length != sizeof(result)
  || uuid_is_null(result.value)) return 0;
 uuid_copy(value, result.value);
 return 1;
}

static int volume_case_sensitive(int fd, int *sensitive) {
 struct attrlist attributes = { .bitmapcount = ATTR_BIT_MAP_COUNT, .volattr = ATTR_VOL_INFO | ATTR_VOL_CAPABILITIES };
 struct { uint32_t length; vol_capabilities_attr_t value; } result = {0};
 uint32_t required = VOL_CAP_FMT_CASE_SENSITIVE | VOL_CAP_FMT_CASE_PRESERVING;
 if (fgetattrlist(fd, &attributes, &result, sizeof(result), 0) < 0 || result.length != sizeof(result)
  || (result.value.valid[VOL_CAPABILITIES_FORMAT] & required) != required) return 0;
 *sensitive = (result.value.capabilities[VOL_CAPABILITIES_FORMAT] & required) == required;
 return 1;
}

static int same_root(const struct stat *left, const struct stat *right) {
 return S_ISDIR(right->st_mode) && left->st_dev == right->st_dev && left->st_ino == right->st_ino
  && left->st_uid == right->st_uid && left->st_mode == right->st_mode;
}

static int scope_layout(const char *path, const struct statfs *volume, int dedicated) {
 struct statfs *mounts = NULL;
 int count = getmntinfo(&mounts, MNT_NOWAIT);
 if (count <= 0) return 0;
 size_t length = strlen(path);
 for (int i = 0; i < count; ++i) {
  const struct statfs *view = &mounts[i];
  if (!strncmp(view->f_mntonname, path, length) && view->f_mntonname[length] == '/') return 0;
  if (dedicated && view->f_fsid.val[0] == volume->f_fsid.val[0] && view->f_fsid.val[1] == volume->f_fsid.val[1]
   && strcmp(view->f_mntonname, path)) return 0;
 }
 return 1;
}

static int probe(const char *path, int dedicated) {
 char canonical[PATH_MAX];
 struct stat before, held, after;
 struct statfs volume, checked;
 uuid_t uuid, rechecked;
 int sensitive = 0, checked_sensitive = 0;
 if (!realpath(path, canonical) || strcmp(path, canonical) || lstat(path, &before) < 0
  || !S_ISDIR(before.st_mode) || before.st_uid != observation_uid || (before.st_mode & 077)) return 3;
 int fd = open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 if (fd < 0) return 3;
 int ok = fstat(fd, &held) == 0 && same_root(&before, &held)
  && fstatfs(fd, &volume) == 0 && !strcmp(volume.f_fstypename, "apfs")
  && (!dedicated || !strcmp(volume.f_mntonname, path)) && (volume.f_flags & MNT_LOCAL)
  && (!dedicated || !(volume.f_flags & MNT_IGNORE_OWNERSHIP))
  && (!dedicated || scope_layout(path, &volume, 1))
  && volume_case_sensitive(fd, &sensitive) && (!dedicated || sensitive)
  && volume_uuid(fd, uuid) && fstatfs(fd, &checked) == 0 && volume_uuid(fd, rechecked)
  && volume_case_sensitive(fd, &checked_sensitive) && sensitive == checked_sensitive
  && uuid_compare(uuid, rechecked) == 0 && volume.f_fsid.val[0] == checked.f_fsid.val[0]
  && volume.f_fsid.val[1] == checked.f_fsid.val[1] && !strcmp(volume.f_mntfromname, checked.f_mntfromname)
  && !strcmp(volume.f_mntonname, checked.f_mntonname) && lstat(path, &after) == 0 && same_root(&held, &after);
 close(fd);
 if (!ok) return 3;
 char text[37];
 uuid_unparse_lower(uuid, text);
 if (printf("APFS2 %s %" PRIu64 " %" PRIu64 " %" PRIu32 " %" PRIu32 " %" PRIu32 " %" PRIu32
   " %" PRIu64 " %" PRIu64 " %" PRIu64 " %d\n", text, (uint64_t)held.st_dev, (uint64_t)held.st_ino,
   (uint32_t)volume.f_fsid.val[0], (uint32_t)volume.f_fsid.val[1], volume.f_flags, volume.f_bsize,
   volume.f_blocks, volume.f_bfree, volume.f_bavail, sensitive) < 0) return 3;
 return printf("%s%c%s%c", volume.f_mntfromname, 0, volume.f_mntonname, 0) < 0 ? 3 : 0;
}

#define st_ctim st_ctimespec
#define st_mtim st_mtimespec
#include "discovery.h"
#include "darwin-tree.h"
#include "darwin-broker.h"

int main(int argc, char **argv) {
 observation_uid = getuid();
 if (argc == 8 && !strcmp(argv[1], "serve-apfs"))
  return serve_apfs(argv[2], argv[3], argv[4], argv[5], argv[6], argv[7]);
 if (argc >= 3 && (!strcmp(argv[1], "scope-apfs") || !strcmp(argv[1], "freeze-apfs") || !strcmp(argv[1], "thaw-apfs")
  || !strcmp(argv[1], "probe-apfs") || !strcmp(argv[1], "inspect-apfs") || !strcmp(argv[1], "target-apfs")
  || !strcmp(argv[1], "tree-apfs") || !strcmp(argv[1], "children-apfs")
  || !strcmp(argv[1], "batch-apfs") || !strcmp(argv[1], "drain-apfs") || !strcmp(argv[1], "settle-apfs")
  || !strcmp(argv[1], "proof-apfs")
  || !strcmp(argv[1], "pause-apfs")
  || !strcmp(argv[1], "root-page") || !strcmp(argv[1], "root-generation"))) {
  int handled = 0;
  int result = apfs_client(argc, argv, &handled);
  if (handled) return result;
 }
 if ((argc == 5 && (!strcmp(argv[1], "root-generation") || !strcmp(argv[1], "root-identity")))
  || ((argc == 8 || argc == 9) && (!strcmp(argv[1], "root-page") || !strcmp(argv[1], "retirement-page"))))
  return discover_scope(argc, argv);
 if (argc == 2 && !strcmp(argv[1], "mount-id")) {
  struct statfs view;
  if (fstatfs(3, &view) < 0) return 3;
  uint64_t identity = mount_id(&view);
  return identity && printf("%" PRIu64 "\n", identity) > 0 ? 0 : 3;
 }
 if (argc == 3 && !strcmp(argv[1], "probe-apfs")) return probe(argv[2], 1);
 if (argc == 3 && !strcmp(argv[1], "inspect-apfs")) return probe(argv[2], 0);
 if (argc == 6 && !strcmp(argv[1], "target-apfs")) return inspect_target(argv[2], argv[3], argv[4], argv[5]);
 if (argc == 8 && !strcmp(argv[1], "tree-apfs")) return inspect_tree(argv[2], argv[3], argv[4], argv[5], argv[6], argv[7]);
 if (argc == 9 && !strcmp(argv[1], "children-apfs")) return inspect_children(argv[2], argv[3], argv[4], argv[5], argv[6], argv[7], argv[8]);
 if (argc == 4 && !strcmp(argv[1], "control-read")) return control_read(argv[2], argv[3]);
 if (argc == 6 && !strcmp(argv[1], "control-unlink")) return control_unlink(argv[2], argv[3], argv[4], argv[5]);
 if (argc == 4 && !strcmp(argv[1], "control-publish")) return control_publish(argv[2], argv[3]);
 if (argc == 2 && !strcmp(argv[1], "control-queue")) return control_queue();
 return MUTATION_DISABLED;
}
