/* Copyright (c) Procix Software India. Licensed under the MIT License. */

#include <arpa/inet.h>
#include <poll.h>
#include <signal.h>
#include <sys/file.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <time.h>

#ifndef INSRC_MANAGED_TEMP_APFS_FIXTURE
#define INSRC_MANAGED_TEMP_APFS_FIXTURE 0
#endif

#define APFS_RUNTIME "/private/var/run/insrc"
#define APFS_STATE "/private/var/db/insrc-managed-temp-apfs"
enum { APFS_REQUEST = 32768, APFS_RESPONSE = 9 * 1024 * 1024, APFS_FIELDS = 14, APFS_SEAL_LIMIT = 2 * MAX_REL + 512 };

struct apfs_scope {
 const char *source, *writer, *state;
 uid_t uid;
 gid_t gid;
 int control, durable, lock, sealed, writer_control, deployment_image, qualified;
 unsigned pause;
 uint64_t inode, writer_inode, control_inode;
 char uuid[37], writer_uuid[37], control_uuid[37];
 char key[65], actor[MAX_REL], socket[104], config[128], seal[128];
};

static int apfs_scope_key(const char *value) {
 size_t length = strlen(value);
 if (length == 64) return strspn(value, "0123456789abcdef") == length;
 uuid_t parsed;
 char canonical[37];
 if (length != 43 || strncmp(value, "daemon-", 7) || uuid_parse(value + 7, parsed) < 0 || uuid_is_null(parsed)) return 0;
 uuid_unparse_lower(parsed, canonical);
 return !strcmp(value + 7, canonical);
}

static int apfs_directory(const char *path, mode_t mode) {
 struct stat info;
 if (mkdir(path, mode) == 0) { if (chmod(path, mode) < 0) return 0; }
 else if (errno != EEXIST) return 0;
 return lstat(path, &info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == 0 && (info.st_mode & 0777) == mode;
}

static int apfs_existing_directory(const char *path, mode_t mode) {
 struct stat info;
 return lstat(path, &info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == 0 && (info.st_mode & 0777) == mode;
}

static int apfs_hex(char *out, size_t capacity, const char *text) {
 static const char hex[] = "0123456789abcdef";
 size_t length = strlen(text);
 if (length * 2 + 1 > capacity) return 0;
 for (size_t i = 0; i < length; ++i) { unsigned char byte = (unsigned char)text[i]; out[2*i] = hex[byte >> 4]; out[2*i+1] = hex[byte & 15]; }
 out[length*2] = 0;
 return 1;
}

static int apfs_unhex(char *out, size_t capacity, const char *text) {
 static const char hex[] = "0123456789abcdef";
 size_t length = strlen(text);
 if (!length || length % 2 || length / 2 >= capacity) return 0;
 for (size_t i = 0; i < length; i += 2) {
  const char *high = strchr(hex, text[i]), *low = strchr(hex, text[i+1]);
  if (!high || !low) return 0;
  unsigned value = (unsigned)(high - hex) * 16 + (unsigned)(low - hex);
  if (!value) return 0;
  out[i/2] = (char)value;
 }
 out[length/2] = 0;
 return 1;
}

static int64_t apfs_millis(void) {
 struct timespec now;
 return clock_gettime(CLOCK_MONOTONIC, &now) == 0 ? (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000 : -1;
}

static int apfs_io(int fd, void *buffer, size_t size, int writing, int64_t deadline) {
 size_t position = 0;
 while (position < size) {
  int64_t now = apfs_millis();
  if (now < 0 || now >= deadline) return 0;
  struct pollfd event = { .fd = fd, .events = writing ? POLLOUT : POLLIN };
  int ready = poll(&event, 1, (int)(deadline - now));
  if (ready < 0 && errno == EINTR) continue;
  if (ready <= 0) return 0;
  ssize_t count = writing ? send(fd, (char *)buffer + position, size - position, MSG_DONTWAIT)
   : recv(fd, (char *)buffer + position, size - position, MSG_DONTWAIT);
  if (count < 0 && (errno == EINTR || errno == EAGAIN)) continue;
  if (count <= 0) return 0;
  position += (size_t)count;
 }
 return 1;
}

static int apfs_peer(int fd, uid_t expected) {
 uid_t uid;
 gid_t gid;
 return getpeereid(fd, &uid, &gid) == 0 && uid == expected;
}

static int apfs_socket_path(char out[104], uid_t uid, const char *root) {
 const char *key = strrchr(root, '/');
 if (!key || !apfs_scope_key(++key)) return 0;
 int size = snprintf(out, 104, APFS_RUNTIME "/%u/%s.sock", (unsigned)uid, key);
 return size > 0 && size < 104;
}

static int apfs_root_record(int directory, const char *name, char *data, size_t capacity) {
 int fd = openat(directory, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 if (fd < 0) return errno == ENOENT ? 0 : -1;
 struct stat before, after, named;
 int ok = fstat(fd, &before) == 0 && S_ISREG(before.st_mode) && before.st_uid == 0 && !(before.st_mode & 077)
  && before.st_nlink == 1 && before.st_size > 0 && (uint64_t)before.st_size < capacity;
 ssize_t size = ok ? read(fd, data, capacity - 1) : -1;
 ok = ok && size == before.st_size && !memchr(data, 0, (size_t)(size < 0 ? 0 : size))
  && fstat(fd, &after) == 0 && control_unchanged(&before, &after)
  && fstatat(directory, name, &named, AT_SYMLINK_NOFOLLOW) == 0 && control_unchanged(&before, &named);
 close(fd);
 if (!ok) return -1;
 data[size] = 0;
 return 1;
}

static int apfs_publish(int directory, const char *name, const char *contents) {
 char temporary[160];
 snprintf(temporary, sizeof(temporary), ".%s.%ld", name, (long)getpid());
 int fd = openat(directory, temporary, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
 if (fd < 0) return 0;
 size_t length = strlen(contents);
 int ok = write(fd, contents, length) == (ssize_t)length && fsync(fd) == 0 && fcntl(fd, F_FULLFSYNC) == 0;
 close(fd);
 ok = ok && linkat(directory, temporary, directory, name, 0) == 0;
 if (unlinkat(directory, temporary, 0) < 0) ok = 0;
 return ok && fsync(directory) == 0;
}

static int apfs_file_uuid(int fd, char text[37]) {
 uuid_t value;
 if (!volume_uuid(fd, value)) return 0;
 uuid_unparse_lower(value, text);
 return 1;
}

static int apfs_named_directory(const char *path, uid_t uid, uint64_t inode, const char *uuid) {
 int fd = open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 char volume[37], canonical[MAX_REL];
 int ok = fd >= 0 && realpath(path, canonical) && !strcmp(path, canonical) && fstat(fd, &info) == 0
  && info.st_uid == uid && !(info.st_mode & 077) && (uint64_t)info.st_ino == inode
  && apfs_file_uuid(fd, volume) && !strcmp(volume, uuid);
 if (fd >= 0) close(fd);
 return ok;
}

static int apfs_tool(char *const args[]) {
 int64_t started = apfs_millis();
 if (started < 0) return 0;
 pid_t child = fork();
 if (child == 0) {
  char *const environment[] = { "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "LC_ALL=C", NULL };
  int null = open("/dev/null", O_RDWR);
  if (null < 0 || dup2(null, 0) < 0 || dup2(null, 1) < 0 || dup2(null, 2) < 0) _exit(127);
  if (null > 2) close(null);
  execve(args[0], args, environment);
  _exit(127);
 }
 if (child < 0) return 0;
 int status;
 int64_t deadline = started + 15000;
 for (;;) {
  pid_t done = waitpid(child, &status, WNOHANG);
  if (done == child) return WIFEXITED(status) && WEXITSTATUS(status) == 0;
  if (done < 0 && errno != EINTR) return 0;
  int64_t now = apfs_millis();
  if (now < 0 || now >= deadline) {
   kill(child, SIGKILL); while (waitpid(child, &status, 0) < 0 && errno == EINTR) {}
   return 0;
  }
  poll(NULL, 0, 10);
 }
}

#include "darwin-deployment.h"

static int apfs_mounted(const char *path, const char *source) {
 struct statfs view;
 return statfs(path, &view) == 0 && !strcmp(view.f_mntonname, path) && !strcmp(view.f_mntfromname, source);
}

static int apfs_writer_empty(int fd) {
 int copy = dup(fd);
 DIR *directory = copy < 0 ? NULL : fdopendir(copy);
 if (!directory) { if (copy >= 0) close(copy); return 0; }
 /* Reopening "." can cross the public mount. Rewind the retained underlying
  * file description itself so this check never inspects the payload view. */
 rewinddir(directory);
 int ok = 1;
 for (;;) {
  errno = 0;
  struct dirent *entry = readdir(directory);
  if (!entry) { ok = errno == 0; break; }
  if (strcmp(entry->d_name, ".") && strcmp(entry->d_name, "..")) { ok = 0; break; }
 }
 closedir(directory);
 return ok;
}

static int apfs_writer_anchor(const struct apfs_scope *scope) {
 int fd = open(scope->writer, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 char uuid[37], canonical[MAX_REL];
 int ok = fd >= 0 && realpath(scope->writer, canonical) && !strcmp(canonical, scope->writer) && fstat(fd, &info) == 0
  && (uint64_t)info.st_ino == scope->writer_inode && apfs_file_uuid(fd, uuid) && !strcmp(uuid, scope->writer_uuid)
  && ((info.st_uid == scope->uid && !(info.st_mode & 077))
   || (info.st_uid == 0 && !(info.st_mode & 0777) && (info.st_flags & SF_IMMUTABLE)));
 if (fd >= 0) close(fd);
 return ok;
}

static int apfs_writer_guard(const struct apfs_scope *scope) {
 struct stat info, named;
 char uuid[37];
 if (scope->writer_control < 0 || fstat(scope->writer_control, &info) < 0 || !S_ISDIR(info.st_mode)
  || info.st_uid != 0 || (info.st_mode & 0777) || !(info.st_flags & SF_IMMUTABLE)
  || (uint64_t)info.st_ino != scope->writer_inode || !apfs_file_uuid(scope->writer_control, uuid)
  || strcmp(uuid, scope->writer_uuid) || !apfs_writer_empty(scope->writer_control)) return 0;
 return apfs_mounted(scope->writer, scope->source) || (lstat(scope->writer, &named) == 0
  && named.st_dev == info.st_dev && named.st_ino == info.st_ino && named.st_uid == 0
  && !(named.st_mode & 0777) && (named.st_flags & SF_IMMUTABLE));
}

static int apfs_prepare_writer_guard(struct apfs_scope *scope) {
 if (!apfs_writer_anchor(scope)) return 0;
 scope->writer_control = open(scope->writer, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 if (scope->writer_control < 0 || fstat(scope->writer_control, &info) < 0 || !apfs_writer_empty(scope->writer_control)) return 0;
 if (info.st_uid != 0 || (info.st_mode & 0777) || !(info.st_flags & SF_IMMUTABLE)) {
  if (fchown(scope->writer_control, 0, 0) < 0 || fchmod(scope->writer_control, 0) < 0
   || fchflags(scope->writer_control, info.st_flags | SF_IMMUTABLE) < 0 || fsync(scope->writer_control) < 0
   || fcntl(scope->writer_control, F_FULLFSYNC) < 0) return 0;
 }
 /* Keep this guard even under the public mount. A directory FD retained from
  * before provisioning must never become a writable alternate payload root. */
 return apfs_writer_guard(scope);
}

static int apfs_source_safe(const char *source);

static int apfs_scope_volume(const struct apfs_scope *scope, const char *path) {
 int fd = open(path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info, control, named;
 struct statfs view;
 int sensitive = 0;
 char uuid[37];
 int ok = apfs_source_safe(scope->source) && fd >= 0 && fstat(fd, &info) == 0 && info.st_uid == scope->uid && !(info.st_mode & 077)
  && (uint64_t)info.st_ino == scope->inode && fstatfs(fd, &view) == 0 && !strcmp(view.f_fstypename, "apfs")
  && !strcmp(view.f_mntonname, path) && !strcmp(view.f_mntfromname, scope->source)
  && !(view.f_flags & (MNT_RDONLY | MNT_IGNORE_OWNERSHIP)) && (view.f_flags & MNT_LOCAL)
  && (view.f_flags & (MNT_NODEV | MNT_NOSUID)) == (MNT_NODEV | MNT_NOSUID)
  && volume_case_sensitive(fd, &sensitive) && sensitive && apfs_file_uuid(fd, uuid) && !strcmp(uuid, scope->uuid)
  && scope_layout(path, &view, 1) && fstat(scope->control, &control) == 0 && lstat(scope->state, &named) == 0
  && named.st_uid == scope->uid && !(named.st_mode & 077) && control.st_dev == named.st_dev && control.st_ino == named.st_ino
  && control.st_dev != info.st_dev && apfs_named_directory(scope->state, scope->uid, scope->control_inode, scope->control_uuid);
 if (fd >= 0) close(fd);
 return ok;
}

/* No forced unmount: any retained writer capability must make this transition
 * refuse. A failed transition leaves the durable seal and payload untouched. */
static int apfs_move(const struct apfs_scope *scope, int private_view) {
 const char *from = private_view ? scope->writer : scope->actor;
 const char *to = private_view ? scope->actor : scope->writer;
 if (!apfs_deployment_live(scope) || !apfs_scope_volume(scope, from) || !apfs_writer_guard(scope)) return 0;
 char *unmount[] = { "/sbin/umount", (char *)from, NULL };
 if (!apfs_tool(unmount)) return 0;
 if (!apfs_deployment_live(scope) || !apfs_writer_guard(scope)) return 0;
 char *mount[] = { "/sbin/mount_apfs", "-o", "owners,nobrowse,nodev,nosuid", (char *)scope->source, (char *)to, NULL };
 return apfs_tool(mount) && apfs_scope_volume(scope, to) && apfs_writer_guard(scope);
}

static int apfs_valid_batch_seal(const struct apfs_scope *scope, const char *contents);
static int apfs_valid_proof_seal(const struct apfs_scope *scope, const char *contents);
static int apfs_settle_proof(struct apfs_scope *scope, const char *contents, const char *digest);

static int apfs_seal_state(struct apfs_scope *scope) {
 char contents[APFS_SEAL_LIMIT];
 int result = apfs_root_record(scope->durable, scope->seal, contents, sizeof(contents));
 if (result <= 0) return result;
 if (!strcmp(contents, "APFSFIXTURE1\n")) return 1;
 if (apfs_valid_batch_seal(scope, contents)) return 2;
 return apfs_valid_proof_seal(scope, contents) ? 3 : -1;
}

static int apfs_scope_live(const struct apfs_scope *scope) {
 const char *active = scope->sealed ? scope->actor : scope->writer;
 return apfs_deployment_live(scope) && apfs_scope_volume(scope, active) && apfs_writer_guard(scope);
}

#include "darwin-batch.h"
#include "darwin-proof.h"

static int apfs_observe(struct apfs_scope *scope, int argc, char **argv, int client) {
 if (argc < 3 || strcmp(argv[2], scope->writer) || !apfs_scope_live(scope)) return 7;
 const char *active = scope->sealed ? scope->actor : scope->writer;
 if (INSRC_MANAGED_TEMP_APFS_FIXTURE && argc == 5 && !strcmp(argv[1], "pause-apfs") && !strcmp(argv[3], scope->state)) {
  uint64_t stage;
  if (!parse_id(argv[4], &stage) || !stage || stage > 7) return 7;
  scope->pause = (unsigned)stage;
  return 0;
 }
 if (argc == 12 && !strcmp(argv[1], "batch-apfs")) return apfs_run_batch(scope, argv, client);
 if (argc == 13 && !strcmp(argv[1], "proof-apfs")) return apfs_run_proof(scope, argv, client);
 if (argc == 5 && !strcmp(argv[1], "settle-apfs") && !strcmp(argv[3], scope->state)) return apfs_settle_batch(scope, argv[4]);
 if (argc == 4 && !strcmp(argv[1], "drain-apfs") && !strcmp(argv[3], scope->state)) return 0;
 if (argc == 4 && !strcmp(argv[1], "scope-apfs") && !strcmp(argv[3], scope->state)) {
  int durable_seal = apfs_seal_state(scope);
  if (durable_seal < 0 || printf("SCOPE1 %d %d\n", durable_seal || scope->sealed, scope->qualified) < 0) return 7;
  return probe(active, 1);
 }
 if (argc == 3 && (!strcmp(argv[1], "probe-apfs") || !strcmp(argv[1], "inspect-apfs"))) return probe(active, 1);
 if (argc == 6 && !strcmp(argv[1], "target-apfs")) return inspect_target(active, argv[3], argv[4], argv[5]);
 if (argc == 8 && !strcmp(argv[1], "tree-apfs")) return inspect_tree(active, argv[3], argv[4], argv[5], argv[6], argv[7]);
 if (argc == 9 && !strcmp(argv[1], "children-apfs")) return inspect_children(active, argv[3], argv[4], argv[5], argv[6], argv[7], argv[8]);
 if ((argc == 5 && !strcmp(argv[1], "root-generation"))
  || ((argc == 8 || argc == 9) && !strcmp(argv[1], "root-page"))) {
  argv[2] = (char *)active;
  return discover_scope(argc, argv);
 }
 if (INSRC_MANAGED_TEMP_APFS_FIXTURE && argc == 4 && !strcmp(argv[3], scope->state)) {
  if (!strcmp(argv[1], "freeze-apfs") && !scope->sealed) {
   int saved = apfs_seal_state(scope);
   if (saved < 0 || (!saved && !apfs_publish(scope->durable, scope->seal, "APFSFIXTURE1\n"))) return 7;
   if (!apfs_move(scope, 1)) return 8;
   scope->sealed = 1;
   return 0;
  }
  if (!strcmp(argv[1], "thaw-apfs") && scope->sealed && apfs_seal_state(scope) == 1) {
   if (!apfs_move(scope, 0)) return 7;
   if (unlinkat(scope->durable, scope->seal, 0) < 0 || fsync(scope->durable) < 0) return 7;
   scope->sealed = 0;
   return 0;
  }
 }
 return 7;
}

static void apfs_handle(struct apfs_scope *scope, int client) {
 uint32_t header;
 int64_t deadline = apfs_millis() + 2000;
 if (!apfs_peer(client, scope->uid) || !apfs_io(client, &header, sizeof(header), 0, deadline)) return;
 size_t length = ntohl(header);
 if (!length || length >= APFS_REQUEST) return;
 char request[APFS_REQUEST], decoded[APFS_FIELDS][MAX_REL], *argv[APFS_FIELDS + 1] = {NULL};
 if (!apfs_io(client, request, length, 0, deadline)) return;
 request[length] = 0;
 if (memchr(request, 0, length) || request[length - 1] != '\n') return;
 int argc = 1;
 char *next = request;
 while (*next && argc < APFS_FIELDS) {
  char *end = strchr(next, '\n');
  if (!end) return;
  *end = 0;
  if (!apfs_unhex(decoded[argc], sizeof(decoded[argc]), next)) return;
  argv[argc] = decoded[argc]; ++argc; next = end + 1;
 }
 if (*next) return;
 char *output = NULL;
 size_t size = 0;
 FILE *saved = stdout, *memory = open_memstream(&output, &size);
 if (!memory) return;
 stdout = memory;
 int status = apfs_observe(scope, argc, argv, client);
 if (fclose(memory) < 0 || size > APFS_RESPONSE) status = 7;
 stdout = saved;
 uint32_t response[] = { htonl((uint32_t)status), htonl(status == 0 ? (uint32_t)size : 0) };
 deadline = apfs_millis() + 2000;
 if (apfs_io(client, response, sizeof(response), 1, deadline) && status == 0 && size)
  apfs_io(client, output, size, 1, deadline);
 free(output);
}

static int apfs_client(int argc, char **argv, int *handled) {
 if (argc < 2) { *handled = 0; return 7; }
 int required = !strcmp(argv[1], "scope-apfs") || !strcmp(argv[1], "freeze-apfs") || !strcmp(argv[1], "thaw-apfs")
  || !strcmp(argv[1], "batch-apfs") || !strcmp(argv[1], "proof-apfs") || !strcmp(argv[1], "drain-apfs")
  || !strcmp(argv[1], "settle-apfs") || !strcmp(argv[1], "pause-apfs");
 char path[104];
 if (argc < 3 || !apfs_socket_path(path, getuid(), argv[2])) { *handled = required; return 7; }
 struct stat socket_info;
 if (lstat(path, &socket_info) < 0) { *handled = required || errno != ENOENT; return 7; }
 *handled = 1;
 char parent[MAX_REL];
 snprintf(parent, sizeof(parent), APFS_RUNTIME "/%u", (unsigned)getuid());
 if (!apfs_existing_directory(APFS_RUNTIME, 0755) || !apfs_existing_directory(parent, 0711)) return 7;
 if (!S_ISSOCK(socket_info.st_mode) || socket_info.st_uid != getuid() || (socket_info.st_mode & 077)) return 7;
 char request[APFS_REQUEST];
 size_t length = 0;
 for (int i = 1; i < argc; ++i) {
  if (!apfs_hex(request + length, sizeof(request) - length, argv[i])) return 7;
  length += strlen(request + length);
  if (length + 1 >= sizeof(request)) return 7;
  request[length++] = '\n';
 }
 int fd = socket(AF_UNIX, SOCK_STREAM, 0), no_pipe = 1;
 if (fd < 0) return 7;
 fcntl(fd, F_SETFD, FD_CLOEXEC);
 int flags = fcntl(fd, F_GETFL);
 if (flags < 0 || fcntl(fd, F_SETFL, flags | O_NONBLOCK) < 0) { close(fd); return 7; }
 setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &no_pipe, sizeof(no_pipe));
 struct sockaddr_un address = { .sun_family = AF_UNIX };
 strcpy(address.sun_path, path);
 uint32_t size = htonl((uint32_t)length), response[2];
 int64_t deadline = apfs_millis() + 25000;
 int connected = connect(fd, (struct sockaddr *)&address, sizeof(address));
 if (connected < 0 && errno == EINPROGRESS) {
  struct pollfd event = { .fd = fd, .events = POLLOUT };
  int error = 0;
  socklen_t error_size = sizeof(error);
  connected = poll(&event, 1, 2000) > 0 && getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &error_size) == 0 && !error ? 0 : -1;
 }
 int ok = connected == 0 && apfs_peer(fd, 0)
  && apfs_io(fd, &size, sizeof(size), 1, deadline) && apfs_io(fd, request, length, 1, deadline)
  && apfs_io(fd, response, sizeof(response), 0, deadline);
 unsigned status = ok ? ntohl(response[0]) : 7;
 size_t output_size = ok ? ntohl(response[1]) : 0;
 char *output = output_size && output_size <= APFS_RESPONSE ? malloc(output_size) : NULL;
 ok = ok && status <= 22 && output_size <= APFS_RESPONSE && (!output_size || (output
  && apfs_io(fd, output, output_size, 0, deadline) && fwrite(output, 1, output_size, stdout) == output_size));
 free(output);
 close(fd);
 return ok ? (int)status : 7;
}

static int apfs_source_safe(const char *source) {
 if (strncmp(source, "/dev/disk", 9)) return 0;
 const char *part = source + 9;
 size_t size = strspn(part, "0123456789");
 if (!size || part[size] != 's') return 0;
 part += size + 1;
 size = strspn(part, "0123456789");
 struct stat info, raw;
 char raw_path[MAX_REL];
 int length = snprintf(raw_path, sizeof(raw_path), "/dev/r%s", source + 5);
 return size && !part[size] && lstat(source, &info) == 0 && S_ISBLK(info.st_mode)
  && info.st_uid == 0 && !(info.st_mode & 077) && length > 0 && length < MAX_REL
  && lstat(raw_path, &raw) == 0 && S_ISCHR(raw.st_mode) && raw.st_uid == 0 && !(raw.st_mode & 077);
}

static int apfs_empty(int fd) {
 int copy = dup(fd);
 DIR *directory = copy < 0 ? NULL : fdopendir(copy);
 if (!directory) { if (copy >= 0) close(copy); return 0; }
 int ok = 1;
 for (;;) {
  errno = 0;
  struct dirent *entry = readdir(directory);
  if (!entry) { ok = errno == 0; break; }
  if (!strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..")) continue;
  struct stat info;
  if (strcmp(entry->d_name, ".fseventsd") || fstatat(fd, entry->d_name, &info, AT_SYMLINK_NOFOLLOW) < 0
   || !S_ISDIR(info.st_mode) || info.st_uid != 0 || (info.st_mode & 077)) { ok = 0; break; }
 }
 closedir(directory);
 return ok;
}

static int apfs_configure(struct apfs_scope *scope, int *existing) {
 char contents[4 * MAX_REL + 1024], writer_hex[2 * MAX_REL], state_hex[2 * MAX_REL];
 if (!apfs_hex(writer_hex, sizeof(writer_hex), scope->writer) || !apfs_hex(state_hex, sizeof(state_hex), scope->state)) return 0;
 int prior = apfs_root_record(scope->durable, scope->config, contents, sizeof(contents));
 if (prior < 0) return 0;
 *existing = prior;
 if (!prior) {
  int fd = open(scope->writer, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  struct stat info, control;
  int ok = fd >= 0 && fstat(fd, &info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == scope->uid
   && !(info.st_mode & 077) && apfs_file_uuid(fd, scope->writer_uuid)
   && fstat(scope->control, &control) == 0 && apfs_file_uuid(scope->control, scope->control_uuid) && apfs_empty(fd);
  if (fd >= 0) close(fd);
  if (!ok) return 0;
  scope->writer_inode = (uint64_t)info.st_ino;
  scope->control_inode = (uint64_t)control.st_ino;
  return 1;
 }
 char uuid[37], writer_uuid[37], control_uuid[37], writer[2 * MAX_REL], state[2 * MAX_REL], extra;
 uint64_t uid, gid, inode, writer_inode, control_inode;
 if (sscanf(contents, "APFSSCOPE1 %" SCNu64 " %" SCNu64 " %36s %" SCNu64 " %" SCNu64 " %36s %" SCNu64 " %36s %8191s %8191s %c",
  &uid, &gid, uuid, &inode, &writer_inode, writer_uuid, &control_inode, control_uuid, writer, state, &extra) != 10
  || uid != scope->uid || gid != scope->gid || strcmp(uuid, scope->uuid) || strcmp(writer, writer_hex) || strcmp(state, state_hex)
  || !inode || !writer_inode || !control_inode) return 0;
 scope->inode = inode;
 scope->writer_inode = writer_inode;
 scope->control_inode = control_inode;
 strcpy(scope->writer_uuid, writer_uuid);
 strcpy(scope->control_uuid, control_uuid);
 return apfs_named_directory(scope->state, scope->uid, control_inode, control_uuid);
}

static int apfs_write_config(struct apfs_scope *scope) {
 char contents[4 * MAX_REL + 1024], writer[2 * MAX_REL], state[2 * MAX_REL];
 if (!apfs_hex(writer, sizeof(writer), scope->writer) || !apfs_hex(state, sizeof(state), scope->state)) return 0;
 int size = snprintf(contents, sizeof(contents), "APFSSCOPE1 %u %u %s %" PRIu64 " %" PRIu64 " %s %" PRIu64 " %s\n%s\n%s\n",
  (unsigned)scope->uid, (unsigned)scope->gid, scope->uuid, scope->inode, scope->writer_inode, scope->writer_uuid,
  scope->control_inode, scope->control_uuid, writer, state);
 return size > 0 && (size_t)size < sizeof(contents) && apfs_publish(scope->durable, scope->config, contents);
}

#define APFS_REFUSE do { if (INSRC_MANAGED_TEMP_APFS_FIXTURE) fprintf(stderr, "APFS broker refused at line %d (errno %d)\n", __LINE__, errno); goto refused; } while (0)

static int serve_apfs(const char *source, const char *uuid_text, const char *writer, const char *state,
 const char *uid_text, const char *gid_text) {
 uint64_t uid, gid;
 uuid_t uuid;
 const char *key = strrchr(writer, '/');
 char canonical[MAX_REL];
 if (getuid() != 0 || geteuid() != 0 || !parse_id(uid_text, &uid) || !uid || uid >= UINT32_MAX
  || !parse_id(gid_text, &gid) || !gid || gid >= UINT32_MAX || !key || !apfs_scope_key(++key)
  || uuid_parse(uuid_text, uuid) < 0 || uuid_is_null(uuid) || !apfs_source_safe(source)
  || !realpath(writer, canonical) || strcmp(writer, canonical) || !realpath(state, canonical) || strcmp(state, canonical)
  || !strncmp(state, writer, strlen(writer)) || !strncmp(writer, state, strlen(state))) return 7;
 struct apfs_scope scope = { .source = source, .writer = writer, .state = state, .uid = (uid_t)uid, .gid = (gid_t)gid,
  .control = -1, .durable = -1, .lock = -1, .writer_control = -1, .deployment_image = -1 };
 uuid_unparse_lower(uuid, scope.uuid);
 strcpy(scope.key, key);
 scope.control = open(state, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat control;
 if (scope.control < 0 || fstat(scope.control, &control) < 0 || control.st_uid != scope.uid || (control.st_mode & 077)
  || !apfs_directory(APFS_STATE, 0700) || !apfs_directory(APFS_RUNTIME, 0755)
  || !apfs_directory(APFS_RUNTIME "/private", 0700)) APFS_REFUSE;
 scope.durable = open(APFS_STATE, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 if (scope.durable < 0) APFS_REFUSE;
 char uid_directory[MAX_REL], lock_name[128];
 snprintf(uid_directory, sizeof(uid_directory), APFS_RUNTIME "/%u", (unsigned)scope.uid);
 snprintf(scope.config, sizeof(scope.config), "%u-%s.cfg", (unsigned)scope.uid, key);
 snprintf(scope.seal, sizeof(scope.seal), "%u-%s.seal", (unsigned)scope.uid, key);
 snprintf(lock_name, sizeof(lock_name), "%u-%s.lock", (unsigned)scope.uid, key);
 snprintf(scope.actor, sizeof(scope.actor), APFS_RUNTIME "/private/%u-%s", (unsigned)scope.uid, key);
 if (!apfs_directory(uid_directory, 0711) || !apfs_socket_path(scope.socket, scope.uid, writer)) APFS_REFUSE;
 scope.lock = openat(scope.durable, lock_name, O_RDWR | O_CREAT | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC, 0600);
 struct stat lock;
 if (scope.lock < 0 || fstat(scope.lock, &lock) < 0 || !S_ISREG(lock.st_mode) || lock.st_uid != 0
  || (lock.st_mode & 077) || lock.st_nlink != 1 || flock(scope.lock, LOCK_EX | LOCK_NB) < 0) APFS_REFUSE;
 if (!INSRC_MANAGED_TEMP_APFS_FIXTURE && !apfs_admit_deployment(&scope)) APFS_REFUSE;
 int existing = 0;
 if (!apfs_configure(&scope, &existing)) APFS_REFUSE;
 int sealed = apfs_seal_state(&scope);
 if (sealed < 0 || (!existing && sealed)) APFS_REFUSE;
 observation_uid = scope.uid;
 struct statfs *mounts = NULL;
 int count = getmntinfo(&mounts, MNT_NOWAIT), exposures = 0;
 if (count <= 0) APFS_REFUSE;
 for (int i = 0; i < count; ++i) {
  if (strcmp(mounts[i].f_mntfromname, source)) continue;
  if (!existing || (strcmp(mounts[i].f_mntonname, writer) && strcmp(mounts[i].f_mntonname, scope.actor))) APFS_REFUSE;
  exposures++;
 }
 if (exposures > 1) APFS_REFUSE;
 if (apfs_mounted(writer, source)) {
  if (!apfs_scope_volume(&scope, writer)) APFS_REFUSE;
  char *unmount[] = { "/sbin/umount", (char *)writer, NULL };
  if (!apfs_tool(unmount)) APFS_REFUSE;
 }
 if (!apfs_writer_anchor(&scope)) APFS_REFUSE;
 if (!apfs_mounted(scope.actor, source)) {
  if (!apfs_directory(scope.actor, 0700)) APFS_REFUSE;
  char *mount[] = { "/sbin/mount_apfs", "-o", "owners,nobrowse,nodev,nosuid", (char *)source, scope.actor, NULL };
  if (!apfs_tool(mount)) APFS_REFUSE;
 }
 if (!existing) {
  int fd = open(scope.actor, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
  struct stat info;
  struct statfs view;
  char actual[37];
  int sensitive = 0;
  int ok = fd >= 0 && fstat(fd, &info) == 0 && apfs_empty(fd) && fstatfs(fd, &view) == 0
   && !strcmp(view.f_fstypename, "apfs") && apfs_file_uuid(fd, actual) && !strcmp(actual, scope.uuid)
   && volume_case_sensitive(fd, &sensitive) && sensitive && info.st_dev != control.st_dev
   && scope_layout(scope.actor, &view, 1) && fchown(fd, scope.uid, scope.gid) == 0 && fchmod(fd, 0700) == 0 && fsync(fd) == 0;
  if (ok) scope.inode = (uint64_t)info.st_ino;
  if (fd >= 0) close(fd);
  if (!ok || !apfs_write_config(&scope)) APFS_REFUSE;
 }
 if (!apfs_scope_volume(&scope, scope.actor) || !apfs_prepare_writer_guard(&scope)) APFS_REFUSE;
 scope.sealed = 1;
 if (!sealed) {
  if (!apfs_move(&scope, 0)) APFS_REFUSE;
  scope.sealed = 0;
 }
 struct stat stale;
 if (lstat(scope.socket, &stale) == 0) {
  if (!S_ISSOCK(stale.st_mode) || stale.st_uid != scope.uid || (stale.st_mode & 077) || unlink(scope.socket) < 0) APFS_REFUSE;
 } else if (errno != ENOENT) APFS_REFUSE;
 int listener = socket(AF_UNIX, SOCK_STREAM, 0);
 if (listener < 0) APFS_REFUSE;
 fcntl(listener, F_SETFD, FD_CLOEXEC);
 struct sockaddr_un address = { .sun_family = AF_UNIX };
 strcpy(address.sun_path, scope.socket);
 if (bind(listener, (struct sockaddr *)&address, sizeof(address)) < 0 || chown(scope.socket, scope.uid, scope.gid) < 0
  || chmod(scope.socket, 0600) < 0 || listen(listener, 8) < 0) { close(listener); APFS_REFUSE; }
 for (;;) {
  int client = accept(listener, NULL, NULL);
  if (client < 0) { if (errno == EINTR) continue; break; }
  fcntl(client, F_SETFD, FD_CLOEXEC);
  int no_pipe = 1;
  setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &no_pipe, sizeof(no_pipe));
  apfs_handle(&scope, client);
  close(client);
 }
 close(listener);
refused:
 if (scope.lock >= 0) close(scope.lock);
 if (scope.durable >= 0) close(scope.durable);
 if (scope.control >= 0) close(scope.control);
 if (scope.writer_control >= 0) close(scope.writer_control);
 if (scope.deployment_image >= 0) close(scope.deployment_image);
 /* Preserve mounted views and durable records on every ambiguous failure. */
 return 7;
}

#undef APFS_REFUSE
