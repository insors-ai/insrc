/* Copyright (c) Procix Software India. Licensed under the MIT License. */
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <inttypes.h>
#include <limits.h>
#include <linux/mount.h>
#include <linux/openat2.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/ioctl.h>
#include <sys/mount.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/statfs.h>
#include <sys/statvfs.h>
#include <sys/syscall.h>
#include <sys/sysmacros.h>
#include <sys/utsname.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <unistd.h>

/* The legacy mutable actor is built only for isolated regression fixtures.
 * A release build can inspect and drain while dedicated-scope admission is
 * unqualified. A filesystem name and an open descriptor are not a writer seal. */
#ifndef INSRC_MANAGED_TEMP_LEGACY_FIXTURE
#define INSRC_MANAGED_TEMP_LEGACY_FIXTURE 0
#endif
#ifndef INSRC_MANAGED_TEMP_GUARD_FIXTURE
#define INSRC_MANAGED_TEMP_GUARD_FIXTURE 0
#endif

enum { MAX_ENTRIES = 4096, MAX_REL = 4096, MAX_DEPTH = 32, MAX_MANIFEST = 8 * 1024 * 1024 };
enum { MUTATION_DISABLED = 7, WRITER_BUSY = 8, BATCH_PENDING = 9, BATCH_REFUSED = 10 };
struct row {
 char path[MAX_REL];
 uint64_t device, inode, size, mode, links;
 int64_t ctime, mtime;
 int seen;
};
static struct row *rows;
static size_t count;
static uint64_t expected_mount;
static int actor_mount_pin = -1;
static int sealed_writer = -1;
static int production_actor = 0;
static int actor_connection = -1;

/* The broker pins its writer mount and never reopens it in this transaction.
 * A lost broker kills the child, with the writer mount still sealed. */
static int mutation_permitted(void) {
 struct statvfs view;
 if (sealed_writer < 0) return INSRC_MANAGED_TEMP_LEGACY_FIXTURE;
 if (actor_connection >= 0) {
  struct pollfd connection = { .fd = actor_connection, .events = POLLIN };
  if (poll(&connection, 1, 0) != 0) return 0;
 }
 return fstatvfs(sealed_writer, &view) == 0 && (view.f_flag & ST_RDONLY);
}

static int relative_path(const char *path) {
 if (!*path || *path == '/' || strlen(path) >= MAX_REL || strchr(path, '\\')) return 0;
 for (const char *start = path; ; ) {
  const char *slash = strchr(start, '/');
  size_t length = slash ? (size_t)(slash - start) : strlen(start);
  if (!length || (length == 1 && start[0] == '.') || (length == 2 && !memcmp(start, "..", 2))) return 0;
  if (!slash) return 1;
  start = slash + 1;
 }
}
static int open_beneath(int parent, const char *name, int flags) {
 struct open_how how = {
  .flags = (uint64_t)flags | O_CLOEXEC | O_NOFOLLOW | ((flags & O_PATH) ? 0 : O_NONBLOCK),
  .resolve = RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS | RESOLVE_NO_XDEV,
 };
 return (int)syscall(SYS_openat2, parent, name, &how, sizeof(how));
}
static int same_mount(int fd) {
 struct statx info = {0};
 return statx(fd, "", AT_EMPTY_PATH | AT_SYMLINK_NOFOLLOW, STATX_MNT_ID, &info) == 0
  && (info.stx_mask & STATX_MNT_ID) && info.stx_mnt_id == expected_mount;
}
static int mount_path_matches(const char *encoded, const char *path) {
 while (*encoded && *path) {
  unsigned char value = (unsigned char)*encoded++;
  if (value == '\\') {
   if (strspn(encoded, "01234567") < 3) return 0;
   value = (unsigned char)((encoded[0] - '0') * 64 + (encoded[1] - '0') * 8 + encoded[2] - '0');
   encoded += 3;
  }
  if (value != (unsigned char)*path++) return 0;
 }
 return *encoded == 0 && *path == 0;
}
static const char *supported_mount(const char *dedicated_root) {
 FILE *mounts = fopen("/proc/self/mountinfo", "re");
 if (!mounts) return NULL;
 char *line = NULL;
 size_t capacity = 0;
 const char *supported = NULL;
 while (getline(&line, &capacity, mounts) >= 0) {
  uint64_t id;
  if (sscanf(line, "%" SCNu64, &id) != 1 || id != expected_mount) continue;
  if (dedicated_root) {
   char root[MAX_REL], mountpoint[MAX_REL];
   if (sscanf(line, "%*s %*s %*s %4095s %4095s", root, mountpoint) != 2
    || strcmp(root, "/") || !mount_path_matches(mountpoint, dedicated_root) || !strcmp(mountpoint, "/")) break;
  }
  const char *filesystem = strstr(line, " - ");
  if (filesystem && !strncmp(filesystem + 3, "ext4 ", 5)) supported = "ext4";
  if (filesystem && !strncmp(filesystem + 3, "tmpfs ", 6)) supported = "tmpfs";
  break;
 }
 free(line);
 fclose(mounts);
 return supported;
}
static int dedicated_backing_device(const char *path, uint64_t device) {
 if (strlen(path) >= MAX_REL) return 0;
 char parent[MAX_REL];
 strcpy(parent, path);
 char *slash = strrchr(parent, '/');
 if (!slash) return 0;
 if (slash == parent) slash[1] = 0;
 else *slash = 0;
 struct stat info;
 return stat(parent, &info) == 0 && (uint64_t)info.st_dev != device;
}
static int hex_digit(char byte) {
 if (byte >= '0' && byte <= '9') return byte - '0';
 if (byte >= 'a' && byte <= 'f') return byte - 'a' + 10;
 return -1;
}
static int decode_path(char *out, const char *in) {
 if (!strcmp(in, "-")) { *out = 0; return 1; }
 size_t length = strlen(in);
 if (!length || length % 2 || length / 2 >= MAX_REL) return 0;
 for (size_t i = 0; i < length; i += 2) {
  int high = hex_digit(in[i]), low = hex_digit(in[i+1]);
  if (high < 0 || low < 0 || (!high && !low)) return 0;
  out[i/2] = (char)(high * 16 + low);
 }
 out[length/2] = 0;
 return relative_path(out);
}
static int load_manifest(const char *path) {
 int fd = open(path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
 struct stat info;
 if (fd < 0) return 0;
 if (fstat(fd, &info) < 0 || !S_ISREG(info.st_mode) || info.st_uid != getuid() || (info.st_mode & 077)
  || info.st_nlink != 1 || info.st_size <= 0 || info.st_size > MAX_MANIFEST) { close(fd); return 0; }
 FILE *file = fdopen(fd, "r");
 if (!file) { close(fd); return 0; }
 rows = calloc(MAX_ENTRIES, sizeof(*rows));
 if (!rows) { fclose(file); return 0; }
 char line[MAX_REL * 2 + 256], encoded[MAX_REL * 2], extra;
 int ok = 1;
 while (fgets(line, sizeof(line), file)) {
  if (count == MAX_ENTRIES || !strchr(line, '\n')) { ok = 0; break; }
  struct row *row = &rows[count];
  if (sscanf(line, "%" SCNu64 " %" SCNu64 " %" SCNd64 " %" SCNd64 " %" SCNu64 " %" SCNu64 " %" SCNu64 " %8191s %c",
   &row->device, &row->inode, &row->ctime, &row->mtime, &row->size, &row->mode, &row->links, encoded, &extra) != 8
   || !decode_path(row->path, encoded) || (count == 0) != (row->path[0] == 0)) { ok = 0; break; }
  count++;
 }
 ok = ok && count > 0 && !ferror(file);
 fclose(file);
 return ok;
}
static __int128 nanos(struct timespec value) {
 return (__int128)value.tv_sec * INT64_C(1000000000) + value.tv_nsec;
}
static int match(int fd, const struct row *row, int renamed_root) {
 struct stat s;
 return fstat(fd, &s) == 0 && same_mount(fd) && (S_ISDIR(s.st_mode) || S_ISREG(s.st_mode))
  && (uint64_t)s.st_dev == row->device && (uint64_t)s.st_ino == row->inode
  && (uint64_t)s.st_mode == row->mode && (uint64_t)s.st_nlink == row->links
  && (!S_ISREG(s.st_mode) || s.st_nlink == 1)
  && (uint64_t)s.st_size == row->size && nanos(s.st_mtim) == row->mtime
  && (renamed_root || nanos(s.st_ctim) == row->ctime);
}
static struct row *find_row(const char *path) {
 for (size_t i = 0; i < count; i++) if (!strcmp(path, rows[i].path)) return &rows[i];
 return NULL;
}
/* Only manifest members can be removed. Each path is opened relative to a held
 * directory and checked again immediately before it is used. */
static int walk(int parent, const char *name, const char *relative, int depth, int remove_tree, int moved) {
 struct row *row = find_row(relative);
 if (!row || row->seen || depth > MAX_DEPTH) return 0;
 int directory = S_ISDIR(row->mode);
 int fd = open_beneath(parent, name, O_RDONLY | (directory ? O_DIRECTORY : 0));
 if (fd < 0 || !match(fd, row, moved && depth == 0)) { if (fd >= 0) close(fd); return 0; }
 row->seen = 1;
 int ok = 1;
 if (directory) {
  int copy = dup(fd);
  DIR *dir = copy < 0 ? NULL : fdopendir(copy);
  if (!dir) { if (copy >= 0) close(copy); close(fd); return 0; }
  struct dirent *child;
  do {
   errno = 0;
   child = readdir(dir);
   if (!child) { if (errno) ok = 0; break; }
   if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
   char target[MAX_REL];
   int size = snprintf(target, sizeof(target), "%s%s%s", relative, *relative ? "/" : "", child->d_name);
   ok = size > 0 && size < MAX_REL && walk(fd, child->d_name, target, depth + 1, remove_tree, moved);
  } while (ok);
  closedir(dir);
 }
 if (ok && remove_tree) {
  if (!directory && !match(fd, row, moved && depth == 0)) ok = 0;
  struct stat pinned, named;
  ok = ok && fstat(fd, &pinned) == 0 && fstatat(parent, name, &named, AT_SYMLINK_NOFOLLOW) == 0
   && pinned.st_dev == named.st_dev && pinned.st_ino == named.st_ino
   && (!directory || fsync(fd) == 0) && mutation_permitted()
   && unlinkat(parent, name, directory ? AT_REMOVEDIR : 0) == 0;
 }
 close(fd);
 return ok;
}
static int all_seen(void) {
 for (size_t i = 0; i < count; i++) if (!rows[i].seen) return 0;
 return 1;
}
static int absent(int parent, const char *name) {
 int fd = open_beneath(parent, name, O_PATH);
 if (fd >= 0) { close(fd); return 0; }
 return errno == ENOENT;
}
static int still_named(int current, int parent, const char *path) {
 struct stat pinned, named;
 int reopened = parent < 0 ? open(path, O_PATH | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY)
  : open_beneath(parent, path, O_PATH | O_DIRECTORY);
 if (reopened < 0) return 0;
 int ok = same_mount(reopened) && fstat(current, &pinned) == 0 && fstat(reopened, &named) == 0
  && pinned.st_dev == named.st_dev && pinned.st_ino == named.st_ino;
 close(reopened);
 return ok;
}
static int parse_id(const char *text, uint64_t *id) {
 char extra;
 return *text >= '0' && *text <= '9' && sscanf(text, "%" SCNu64 "%c", id, &extra) == 1;
}
static int open_scope_mount(const char *path, uint64_t mount, struct stat *identity) {
 if (*path != '/' || mount == 0) return -1;
 int fd = open(path, O_PATH | O_NOFOLLOW | O_DIRECTORY | O_CLOEXEC);
 if (fd < 0) return -1;
 expected_mount = mount;
 if (same_mount(fd) && fstat(fd, identity) == 0 && supported_mount(path)
  && dedicated_backing_device(path, (uint64_t)identity->st_dev)) return fd;
 close(fd);
 return -1;
}

/* This rejects unexpected exports in the broker's namespace. Provisioning
 * must independently prevent exports into other mount namespaces. */
static int private_scope_views(dev_t device, uint64_t actor, uint64_t writer) {
 FILE *mounts = fopen("/proc/self/mountinfo", "re");
 if (!mounts) return 0;
 char *line = NULL;
 size_t capacity = 0;
 unsigned views = 0;
 int ok = 1;
 while (getline(&line, &capacity, mounts) >= 0) {
  uint64_t mount;
  unsigned major_id, minor_id;
  if (sscanf(line, "%" SCNu64 " %*u %u:%u", &mount, &major_id, &minor_id) != 3) { ok = 0; break; }
  if (major_id != major(device) || minor_id != minor(device)) continue;
  if (mount != actor && mount != writer) { ok = 0; break; }
  char *separator = strstr(line, " - ");
  if (!separator) { ok = 0; break; }
  *separator = 0;
  if (strstr(line, " shared:") || strstr(line, " master:")) { ok = 0; break; }
  views++;
 }
 ok = ok && !ferror(mounts) && views == (writer ? 2u : 1u);
 free(line);
 fclose(mounts);
 return ok;
}

/* Linux's FS_IOC_GETFSUUID UAPI, including builds with older SDK headers. */
struct managed_fs_uuid { uint8_t length, uuid[16]; };
#define MANAGED_GETFSUUID _IOR(0x15, 0, struct managed_fs_uuid)

static int ext4_uuid(int root, char uuid[33]) {
 struct managed_fs_uuid id = {0};
 if (ioctl(root, MANAGED_GETFSUUID, &id) < 0 || id.length != sizeof(id.uuid)) return 0;
 for (size_t i = 0; i < sizeof(id.uuid); ++i) snprintf(uuid + i * 2, 3, "%02x", (unsigned)id.uuid[i]);
 return strspn(uuid, "0") < 32;
}
/* Seal the specific mount exported to writers. Linux will refuse a read-only
 * transition while one of its writable references is open. Other mount
 * aliases are the provisioning broker's responsibility. This operation does
 * not grant removal or restore a writer's access. */
static int seal_writer_mount(const char *actor_path, const char *actor_id,
 const char *writer_path, const char *writer_id, int *sealed) {
 uint64_t actor_mount, writer_mount;
 if (geteuid() != 0 || !parse_id(actor_id, &actor_mount) || !parse_id(writer_id, &writer_mount)
  || actor_mount == writer_mount) return MUTATION_DISABLED;
 struct stat actor_identity, writer_identity;
 int actor = open_scope_mount(actor_path, actor_mount, &actor_identity);
 if (actor < 0) return MUTATION_DISABLED;
 int writer = open_scope_mount(writer_path, writer_mount, &writer_identity);
 int result = MUTATION_DISABLED;
 struct statvfs view;
 if (writer >= 0 && actor_identity.st_dev == writer_identity.st_dev
  && actor_identity.st_ino == writer_identity.st_ino
  && (!sealed || private_scope_views(actor_identity.st_dev, actor_mount, writer_mount))
  && fstatvfs(actor, &view) == 0 && !(view.f_flag & ST_RDONLY)) {
  struct mount_attr attrs = { .attr_set = MOUNT_ATTR_RDONLY };
  if (syscall(SYS_mount_setattr, writer, "", AT_EMPTY_PATH, &attrs, sizeof(attrs)) == 0) {
   expected_mount = writer_mount;
   int sealed = still_named(writer, -1, writer_path) && fstatvfs(writer, &view) == 0 && (view.f_flag & ST_RDONLY);
   expected_mount = actor_mount;
   if (sealed && still_named(actor, -1, actor_path)
    && fstatvfs(actor, &view) == 0 && !(view.f_flag & ST_RDONLY)) result = 0;
  } else if (errno == EBUSY) result = WRITER_BUSY;
 }
 if (result == 0 && sealed) {
  *sealed = writer;
  actor_mount_pin = actor;
 } else {
  if (writer >= 0) close(writer);
  close(actor);
 }
 return result;
}
static int lock_actor(const char *state) {
 if (*state != '/') return -1;
 int root = open(state, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY);
 struct stat info;
 if (root < 0) return -1;
 int lock = -1;
 if (fstat(root, &info) == 0 && info.st_uid == getuid() && !(info.st_mode & 077)) {
  lock = openat(root, "sweep-native.lock", O_RDWR | O_CREAT | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK, 0600);
 }
 close(root);
 if (lock < 0) return -1;
 if (fstat(lock, &info) == 0 && S_ISREG(info.st_mode) && info.st_uid == getuid()
  && !(info.st_mode & 077) && info.st_nlink == 1 && flock(lock, LOCK_EX | LOCK_NB) == 0) return lock;
 close(lock);
 return -1;
}
static int lock_manifest_directory(const char *manifest) {
 if (strlen(manifest) >= MAX_REL) return -1;
 char directory[MAX_REL];
 strcpy(directory, manifest);
 char *name = strrchr(directory, '/');
 if (!name || name == directory) return -1;
 *name = 0;
 return lock_actor(directory);
}
static int bind_actor(const char *manifest) {
 const char *parent = getenv("INSRC_MANAGED_TEMP_PARENT");
 uint64_t expected;
 if (!parent || !parse_id(parent, &expected) || expected <= 1 || (uint64_t)getppid() != expected
  || prctl(PR_SET_PDEATHSIG, SIGKILL) < 0 || (uint64_t)getppid() != expected) return -1;
 return lock_manifest_directory(manifest);
}
static int publish_receipt(const char *path, const char *digest) {
 if (*path != '/' || strlen(path) >= MAX_REL || strlen(digest) != 64 || strspn(digest, "0123456789abcdef") != 64) return 0;
 char directory[MAX_REL];
 strcpy(directory, path);
 char *name = strrchr(directory, '/');
 if (name == directory || !name[1]) return 0;
 *name++ = 0;
 int parent = open(directory, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 if (parent < 0) return 0;
 int ok = 0;
 struct stat info;
 if (fstat(parent, &info) == 0 && info.st_uid == getuid() && !(info.st_mode & 077)) {
  int fd = openat(parent, name, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
  if (fd >= 0) {
   ok = dprintf(fd, "REMOVED %s\n", digest) == 73 && fsync(fd) == 0;
   if (close(fd) < 0 || fsync(parent) < 0) ok = 0;
  }
 }
 close(parent);
 return ok;
}
static int run_actor(int argc, char **argv) {
 int checking = argc > 1 && !strcmp(argv[1], "check");
 int staging = argc > 1 && !strcmp(argv[1], "stage");
 int probing = argc > 1 && !strcmp(argv[1], "probe");
 int guarded = argc > 1 && !strcmp(argv[1], "remove-guarded");
 if (guarded ? argc != 13 : probing ? argc != 6 : (checking || staging) ? argc != 9
  : (argc != 11 || strcmp(argv[1], "remove"))) return 2;
 if (guarded && ((!production_actor && !INSRC_MANAGED_TEMP_GUARD_FIXTURE)
  || sealed_writer < 0 || !mutation_permitted())) return MUTATION_DISABLED;
 if (!INSRC_MANAGED_TEMP_LEGACY_FIXTURE && !checking && !probing && !guarded) return MUTATION_DISABLED;
 uint64_t device, inode;
 if (argv[2][0] != '/' || !parse_id(argv[3], &device) || !parse_id(argv[4], &inode)
  || !parse_id(argv[5], &expected_mount)) return 2;
 int root = production_actor ? actor_mount_pin : open(argv[2], O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY);
 struct stat s;
 struct statfs volume;
 if (root < 0 || fstat(root, &s) < 0 || (uint64_t)s.st_dev != device || (uint64_t)s.st_ino != inode
  || !same_mount(root) || fstatfs(root, &volume) < 0 || (volume.f_type != 0xef53 && volume.f_type != 0x01021994)
  || s.st_uid != getuid() || (s.st_mode & 077)) return 3;
 const char *filesystem = supported_mount(guarded ? argv[2] : NULL);
 if (!filesystem || (guarded && !production_actor && !dedicated_backing_device(argv[2], device))) return 3;
 if (guarded && !production_actor && !still_named(actor_mount_pin, -1, argv[2])) return MUTATION_DISABLED;
 if (probing) {
  struct utsname kernel;
  int anchor = open_beneath(root, ".", O_PATH | O_DIRECTORY);
  if (anchor < 0 || !same_mount(anchor) || uname(&kernel) < 0) return 3;
  close(anchor);
  const char *protocol = INSRC_MANAGED_TEMP_LEGACY_FIXTURE
   ? "insrc-managed-temp-removal-fixture-v1" : "insrc-managed-temp-removal-v2 observe-only";
  return printf("%s %s %s %s %s\n", protocol, kernel.sysname, kernel.machine, kernel.release, filesystem) > 0 ? 0 : 3;
 }
 const char *target = argv[6], *quarantine = argv[7];
 if (!relative_path(target) || !relative_path(quarantine) || strchr(quarantine, '/')
  || strncmp(quarantine, ".insrc-quarantine-", 18) || strlen(quarantine) != 54 || !strcmp(target, quarantine)) return 2;
 // The daemon's actor remains locked until exact native exit, including if
 // the daemon itself dies. The parent identity is checked on both sides of
 // installing the Linux parent-death signal.
 if (!guarded && !checking && !staging && getenv("INSRC_MANAGED_TEMP_PARENT") != NULL && bind_actor(argv[8]) < 0) return 6;
 if (!load_manifest(argv[8])) return 3;
 char parent_path[MAX_REL];
 strcpy(parent_path, target);
 char *last = strrchr(parent_path, '/');
 int parent = root;
 const char *name = target;
 if (last) {
  *last = 0;
  name = last + 1;
  parent = open_beneath(root, parent_path, O_RDONLY | O_DIRECTORY);
  if (parent < 0 || !same_mount(parent)) return 3;
 }
 int moved = absent(parent, name);
 if ((!moved && !absent(root, quarantine)) ||
  !walk(moved ? root : parent, moved ? quarantine : name, "", 0, 0, moved) || !all_seen()) return 4;
 if (checking) return 0;
 if ((!production_actor && !still_named(root, -1, argv[2])) || (last && !still_named(parent, root, parent_path))) return 4;
 if (!moved && (!mutation_permitted()
  || syscall(SYS_renameat2, parent, name, root, quarantine, RENAME_NOREPLACE) < 0
  || fsync(root) < 0 || (parent != root && fsync(parent) < 0))) return 4;
 if (staging) return 0;
 if (INSRC_MANAGED_TEMP_GUARD_FIXTURE && guarded && getenv("INSRC_MANAGED_TEMP_TEST_STOP_AFTER_RENAME")) {
  if (raise(SIGSTOP) != 0) return MUTATION_DISABLED;
 }
 for (size_t i = 0; i < count; i++) rows[i].seen = 0;
 if (!walk(root, quarantine, "", 0, 0, 1) || !all_seen()) return 4;
 for (size_t i = 0; i < count; i++) rows[i].seen = 0;
 if (!walk(root, quarantine, "", 0, 1, 1) || !all_seen() || fsync(root) < 0
  || (!production_actor && !still_named(root, -1, argv[2])) || (last && !still_named(parent, root, parent_path))
  || !absent(parent, name) || !absent(root, quarantine)) return 4;
 return mutation_permitted() && publish_receipt(argv[9], argv[10]) ? 0 : 5;
}

/* Only the isolated fixture calls this broker entry point. The provisioner
 * must first control the actor mount, all writable exports and new admission.
 * No caller-supplied socket or writer process assertion grants mutation. */
static int broker_remove(int argc, char **argv) {
 if (!INSRC_MANAGED_TEMP_GUARD_FIXTURE || argc != 13) return MUTATION_DISABLED;
 int lock = lock_manifest_directory(argv[8]);
 if (lock < 0) return 6;
 int result = seal_writer_mount(argv[2], argv[5], argv[11], argv[12], &sealed_writer);
 if (result == 0) {
  pid_t broker = getpid();
  pid_t child = fork();
  if (child == 0) {
   if (prctl(PR_SET_PDEATHSIG, SIGKILL) < 0 || getppid() != broker) _exit(MUTATION_DISABLED);
   _exit(run_actor(argc, argv));
  }
  result = MUTATION_DISABLED;
  if (child > 0) {
   int status;
   pid_t waited;
   do { waited = waitpid(child, &status, 0); } while (waited < 0 && errno == EINTR);
   if (waited == child && WIFEXITED(status)) result = WEXITSTATUS(status);
  }
  close(sealed_writer);
  close(actor_mount_pin);
 }
 close(lock);
 return result;
}

#include "ext4-batch.h"
#include "ext4-broker.h"
#include "discovery.h"

int main(int argc, char **argv) {
 if ((argc == 5 && (!strcmp(argv[1], "root-generation") || !strcmp(argv[1], "root-identity")))
  || ((argc == 8 || argc == 9) && (!strcmp(argv[1], "root-page") || !strcmp(argv[1], "retirement-page"))))
  return discover_scope(argc, argv);
 if (argc == 7 && !strcmp(argv[1], "serve-ext4")) return serve_ext4(argv[2], argv[3], argv[4], argv[5], argv[6]);
 if ((argc == 4 && (!strcmp(argv[1], "probe-ext4") || !strcmp(argv[1], "probe-ext4-batch")))
  || (argc == 10 && !strcmp(argv[1], "remove-ext4"))
  || (argc == 12 && !strcmp(argv[1], "batch-ext4"))) return broker_client(argc, argv);
 if (argc == 6 && !strcmp(argv[1], "seal-writer")) {
  return seal_writer_mount(argv[2], argv[3], argv[4], argv[5], NULL);
 }
 if (argc == 3 && !strcmp(argv[1], "drain")) {
  int lock = lock_actor(argv[2]);
  if (lock < 0) return 6;
  close(lock);
  return 0;
 }
 if (argc > 1 && !strcmp(argv[1], "remove-guarded")) return broker_remove(argc, argv);
 return run_actor(argc, argv);
}
