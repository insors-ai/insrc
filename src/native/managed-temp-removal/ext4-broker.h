/* Copyright (c) Procix Software India. Licensed under the MIT License. */

#define BROKER_DIRECTORY "/run/insrc-managed-temp"
#define BROKER_STATE "/var/lib/insrc-managed-temp"
enum { BROKER_MESSAGE = 4 * MAX_REL + 512 };

struct ext4_scope {
 const char *writer_path, *state;
 uid_t uid;
 gid_t gid;
 int actor, writer, control, batch_control;
 char actor_path[MAX_REL], uuid[33], batch_marker[80];
 uint64_t actor_mount, writer_mount, device, inode;
};

static int exact_hex(const char *s, size_t length) {
 return strlen(s) == length && strspn(s, "0123456789abcdef") == length;
}

static int exact_uuid(const char *uuid) {
 if (strlen(uuid) != 36) return 0;
 for (size_t i = 0; i < 36; ++i) {
  if (i == 8 || i == 13 || i == 18 || i == 23) {
   if (uuid[i] != '-') return 0;
  } else if (hex_digit(uuid[i]) < 0) return 0;
 }
 return 1;
}

static int scope_key(const char *key) {
 return exact_hex(key, 64) || (!strncmp(key, "daemon-", 7) && exact_uuid(key + 7));
}

static const char *path_key(const char *path) {
 const char *slash = strrchr(path, '/');
 return slash && scope_key(slash + 1) ? slash + 1 : NULL;
}

static int secure_directory(const char *path, mode_t mode) {
 struct stat info;
 return lstat(path, &info) == 0 && S_ISDIR(info.st_mode) && info.st_uid == 0
  && (info.st_mode & 0777) == mode;
}

static int booted_without_user_namespaces(void) {
 FILE *command = fopen("/proc/cmdline", "re");
 if (!command) return 0;
 char parameter[4096];
 int settings = 0;
 int enabled = 0;
 const char prefix[] = "sysctl.user.max_user_namespaces=";
 while (fscanf(command, "%4095s", parameter) == 1) {
  for (char *part = parameter; *part && *part != '='; ++part) if (*part == '/') *part = '.';
  if (!strncmp(parameter, prefix, sizeof(prefix) - 1)) {
   settings++;
   enabled = !strcmp(parameter + sizeof(prefix) - 1, "0");
  }
 }
 fclose(command);
 return settings == 1 && enabled;
}

static int appliance_boundary(void) {
 /* The broker is provisioned in the appliance's initial user and mount
  * context before starting any writer. The writer cannot change this limit. */
 struct stat own, init;
 struct utsname kernel;
 if (uname(&kernel) < 0 || strcmp(kernel.machine, "x86_64") || strcmp(kernel.release, "7.0.0-44-generic")) return 0;
 FILE *limit = fopen("/proc/sys/user/max_user_namespaces", "re");
 if (!limit) return 0;
 unsigned long value;
 int disabled = fscanf(limit, "%lu", &value) == 1 && value == 0;
 fclose(limit);
 return disabled && booted_without_user_namespaces()
  && stat("/proc/self/ns/user", &own) == 0 && stat("/proc/1/ns/user", &init) == 0
  && own.st_dev == init.st_dev && own.st_ino == init.st_ino
  && stat("/proc/self/ns/mnt", &own) == 0 && stat("/proc/1/ns/mnt", &init) == 0
  && own.st_dev == init.st_dev && own.st_ino == init.st_ino;
}

static int get_mount_id(int fd, uint64_t *mount) {
 struct statx info = {0};
 if (statx(fd, "", AT_EMPTY_PATH, STATX_MNT_ID, &info) < 0 || !(info.stx_mask & STATX_MNT_ID)) return 0;
 *mount = info.stx_mnt_id;
 return *mount != 0;
}

static int private_mount_parent(const char *path, uint64_t *identity) {
 if (*path != '/' || strlen(path) >= MAX_REL) return 0;
 char parent[MAX_REL];
 strcpy(parent, path);
 char *slash = strrchr(parent, '/');
 if (slash == parent) slash[1] = 0;
 else *slash = 0;
 int fd = open(parent, O_PATH | O_CLOEXEC | O_DIRECTORY | O_NOFOLLOW);
 uint64_t mount;
 if (fd < 0) return 0;
 int ok = get_mount_id(fd, &mount);
 close(fd);
 if (!ok) return 0;
 FILE *mounts = fopen("/proc/self/mountinfo", "re");
 if (!mounts) return 0;
 ok = 0;
 char *line = NULL;
 size_t capacity = 0;
 while (getline(&line, &capacity, mounts) >= 0) {
  uint64_t id;
  if (sscanf(line, "%" SCNu64, &id) != 1 || id != mount) continue;
  char *separator = strstr(line, " - ");
  if (separator) {
   *separator = 0;
   ok = !strstr(line, " shared:") && !strstr(line, " master:");
  }
  break;
 }
 free(line);
 fclose(mounts);
 if (ok && identity) *identity = mount;
 return ok;
}

static int unused_writer_directory(const char *path, uid_t uid, uint64_t parent_mount) {
 int fd = open(path, O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW);
 if (fd < 0) return 0;
 struct stat info;
 uint64_t mount;
 DIR *directory = fdopendir(fd);
 if (!directory) {
  close(fd);
  return 0;
 }
 int ok = fstat(fd, &info) == 0 && info.st_uid == uid && !(info.st_mode & 077)
  && get_mount_id(fd, &mount) && mount == parent_mount;
 while (ok) {
  errno = 0;
  struct dirent *entry = readdir(directory);
  if (!entry) {
   ok = errno == 0;
   break;
  }
  ok = !strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..");
 }
 closedir(directory);
 return ok;
}

static int scope_live(const struct ext4_scope *scope) {
 struct stat control, named;
 if (fstat(scope->control, &control) < 0 || lstat(scope->state, &named) < 0
  || !S_ISDIR(named.st_mode) || named.st_uid != scope->uid || (named.st_mode & 077)
  || named.st_dev != control.st_dev || named.st_ino != control.st_ino) return 0;
 expected_mount = scope->actor_mount;
 if (!appliance_boundary() || !still_named(scope->actor, -1, scope->actor_path)) return 0;
 expected_mount = scope->writer_mount;
 char uuid[33];
 const char *filesystem = supported_mount(scope->writer_path);
 return filesystem && !strcmp(filesystem, "ext4") && still_named(scope->writer, -1, scope->writer_path)
  && private_scope_views((dev_t)scope->device, scope->actor_mount, scope->writer_mount)
  && ext4_uuid(scope->actor, uuid) && !strcmp(uuid, scope->uuid);
}

static int socket_address(struct sockaddr_un *address, const char *key) {
 address->sun_family = AF_UNIX;
 int length = snprintf(address->sun_path, sizeof(address->sun_path), BROKER_DIRECTORY "/%s.sock", key);
 return length > 0 && (size_t)length < sizeof(address->sun_path);
}

static int socket_timeout(int fd, unsigned seconds) {
 struct timeval timeout = { .tv_sec = seconds };
 return setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout)) == 0
  && setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout)) == 0;
}

static int socket_peer(int fd, uid_t uid) {
 struct ucred peer;
 socklen_t length = sizeof(peer);
 return getsockopt(fd, SOL_SOCKET, SO_PEERCRED, &peer, &length) == 0 && length == sizeof(peer)
  && peer.uid == uid && peer.pid > 0;
}

static int write_packet(int fd, const char *message) {
 uint32_t length = (uint32_t)strlen(message);
 if (!length || length >= BROKER_MESSAGE || send(fd, &length, sizeof(length), MSG_NOSIGNAL) != sizeof(length)) return 0;
 return send(fd, message, length, MSG_NOSIGNAL) == length;
}

static int read_packet(int fd, char *message) {
 uint32_t length;
 if (recv(fd, &length, sizeof(length), MSG_WAITALL) != sizeof(length) || !length || length >= BROKER_MESSAGE
  || recv(fd, message, length, MSG_WAITALL) != length || memchr(message, '\0', length)) return 0;
 message[length] = 0;
 return 1;
}

static int broker_client(int argc, char **argv) {
 if (argc != 4) {
  const char *parent = getenv("INSRC_MANAGED_TEMP_PARENT");
  uint64_t pid;
  if (!parent || !parse_id(parent, &pid) || pid <= 1 || (uint64_t)getppid() != pid
   || prctl(PR_SET_PDEATHSIG, SIGKILL) < 0 || (uint64_t)getppid() != pid) return MUTATION_DISABLED;
 }
 const char *key = path_key(argv[2]);
 struct sockaddr_un address = {0};
 if (!key || !secure_directory(BROKER_DIRECTORY, 0755) || !socket_address(&address, key)) return MUTATION_DISABLED;
 char message[BROKER_MESSAGE];
 char *next = message;
 size_t remaining = sizeof(message);
 for (int i = 1; i < argc; ++i) {
  if (strpbrk(argv[i], "\t\r\n")) return MUTATION_DISABLED;
  int used = snprintf(next, remaining, "%s%s", i == 1 ? "" : "\t", argv[i]);
  if (used < 0 || (size_t)used >= remaining) return MUTATION_DISABLED;
  next += used;
  remaining -= (size_t)used;
 }
 int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
 if (fd < 0) return MUTATION_DISABLED;
 int ok = socket_timeout(fd, 25) && connect(fd, (struct sockaddr *)&address, sizeof(address)) == 0
  && socket_peer(fd, 0) && write_packet(fd, message) && read_packet(fd, message);
 close(fd);
 if (!ok) return MUTATION_DISABLED;
 char *response = message;
 char *status = strsep(&response, "\n");
 uint64_t result;
 if (!parse_id(status, &result) || result > BATCH_REFUSED) return MUTATION_DISABLED;
 if (response && *response && fputs(response, stdout) < 0) return MUTATION_DISABLED;
 return (int)result;
}

static int actor_status(pid_t child, int client) {
 int pidfd = (int)syscall(SYS_pidfd_open, child, 0);
 struct pollfd events[] = { { .fd = pidfd, .events = POLLIN }, { .fd = client, .events = POLLIN } };
 int ready;
 do { ready = pidfd < 0 ? -1 : poll(events, 2, 23000); } while (ready < 0 && errno == EINTR && pidfd >= 0);
 int done = ready > 0 && (events[0].revents & POLLIN) && !events[1].revents;
 if (!done) kill(child, SIGKILL);
 if (pidfd >= 0) close(pidfd);
 int status;
 pid_t waited;
 do { waited = waitpid(child, &status, 0); } while (waited < 0 && errno == EINTR);
 return done && waited == child && WIFEXITED(status) ? WEXITSTATUS(status) : MUTATION_DISABLED;
}

static int writer_readonly(int fd) {
 struct statvfs current;
 return fstatvfs(fd, &current) == 0 && (current.f_flag & ST_RDONLY);
}

static int apply_seal(int fd, int seal) {
 struct mount_attr attributes = {
  .attr_set = seal ? MOUNT_ATTR_RDONLY : 0,
  .attr_clr = seal ? 0 : MOUNT_ATTR_RDONLY,
 };
 return syscall(SYS_mount_setattr, fd, "", AT_EMPTY_PATH, &attributes, sizeof(attributes)) == 0;
}

static int broker_apply(const struct ext4_scope *scope, int client, char *const fields[], int listener, int batch) {
 char *uuid = fields[2], *device = fields[3], *inode = fields[4], *writer = fields[5];
 char *target = fields[6], *quarantine = fields[7], *digest = fields[8];
 uint64_t dev, ino, mount;
 const char *key = path_key(scope->writer_path);
 if (strcmp(uuid, scope->uuid) || !parse_id(device, &dev) || dev != scope->device
  || !parse_id(inode, &ino) || ino != scope->inode || !parse_id(writer, &mount) || mount != scope->writer_mount
  || !relative_path(target) || strlen(quarantine) != 54 || strncmp(quarantine, ".insrc-quarantine-", 18)
  || !relative_path(quarantine) || strchr(quarantine, '/') || !exact_hex(digest, 64)
  || !strcmp(target, "lost+found") || !strncmp(target, "lost+found/", 11)) return MUTATION_DISABLED;
 const char *claim = quarantine + 18;
 if (!exact_uuid(claim)) return MUTATION_DISABLED;
 uint64_t target_inode = 0;
 int64_t changed = 0;
 char extra;
 if (batch && (!exact_uuid(target) || !parse_id(fields[9], &target_inode)
  || sscanf(fields[10], "%" SCNd64 "%c", &changed, &extra) != 1)) return MUTATION_DISABLED;
 char manifest[MAX_REL], receipt[MAX_REL], actor_id[32];
 int m = snprintf(manifest, sizeof(manifest), "%s/sweep-removal-%s.%s.manifest", scope->state, key, claim);
 int r = snprintf(receipt, sizeof(receipt), "%s/sweep-removal-%s.%s.receipt", scope->state, key, claim);
 if (m < 0 || r < 0 || m >= MAX_REL || r >= MAX_REL) return MUTATION_DISABLED;
 snprintf(actor_id, sizeof(actor_id), "%" PRIu64, scope->actor_mount);
 char saved[256], marker[256], checkpoint[160];
 if (batch) {
  snprintf(marker, sizeof(marker), "%s %s %s %s %" PRIu64 " %" PRId64 "\n",
   scope->uuid, digest, target, claim, target_inode, changed);
 }
 snprintf(checkpoint, sizeof(checkpoint), "sweep-removal-%s.%s.progress", key, claim);
 int held = read_batch_record(scope->batch_control, scope->batch_marker, saved, sizeof(saved));
 if (held < 0 || (held && (!batch || strcmp(saved, marker) || !writer_readonly(scope->writer)))) return WRITER_BUSY;
 if (!apply_seal(scope->writer, 1)) return errno == EBUSY ? WRITER_BUSY : MUTATION_DISABLED;
 if (batch && !held && !write_batch_record(scope->batch_control, scope->batch_marker, marker, NULL))
  return MUTATION_DISABLED;
 int result = MUTATION_DISABLED;
 struct statvfs view;
 if (scope_live(scope) && fstatvfs(scope->writer, &view) == 0 && (view.f_flag & ST_RDONLY)) {
  pid_t parent = getpid();
  pid_t child = fork();
  if (child == 0) {
   close(listener);
   if (setgroups(0, NULL) < 0 || setresgid(scope->gid, scope->gid, scope->gid) < 0
    || setresuid(scope->uid, scope->uid, scope->uid) < 0 || prctl(PR_SET_DUMPABLE, 0) < 0
    || prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) < 0
    || prctl(PR_SET_PDEATHSIG, SIGKILL) < 0 || getppid() != parent) _exit(MUTATION_DISABLED);
   int lock = lock_actor(scope->state);
   if (lock < 0) _exit(6);
   production_actor = 1;
   actor_connection = client;
   sealed_writer = scope->writer;
   actor_mount_pin = scope->actor;
   if (batch) {
    expected_mount = scope->actor_mount;
    _exit(run_registered_batch(scope->actor, scope->state, checkpoint, target, quarantine,
     receipt, digest, target_inode, changed));
   }
   char *arguments[] = { NULL, "remove-guarded", (char *)scope->actor_path, device, inode, actor_id,
    target, quarantine, manifest, receipt, digest, NULL, NULL, NULL };
   _exit(run_actor(13, arguments));
  }
  if (child > 0) result = actor_status(child, client);
 }
 /* An unverified topology stays sealed. Otherwise resume writers only once
  * the child has exited, including when the client disconnects. */
 if (!scope_live(scope)) return MUTATION_DISABLED;
 if (batch) {
  if (result != 0 && (result != BATCH_REFUSED || held)) return result;
  if (unlinkat(scope->batch_control, scope->batch_marker, 0) < 0 || fsync(scope->batch_control) < 0)
   return MUTATION_DISABLED;
 }
 if (!apply_seal(scope->writer, 0)) return MUTATION_DISABLED;
 return result;
}

static void handle_client(const struct ext4_scope *scope, int client, int listener) {
 char message[BROKER_MESSAGE], response[256];
 if (!socket_timeout(client, 2) || !socket_peer(client, scope->uid) || !read_packet(client, message)) return;
 char *next = message;
 char *fields[11];
 size_t count = 0;
 while (next && count < sizeof(fields) / sizeof(fields[0])) fields[count++] = strsep(&next, "\t");
 if (count < 2 || next || strcmp(fields[1], scope->writer_path) || !scope_live(scope)) {
  write_packet(client, "7\n");
  return;
 }
 if (count == 3 && (!strcmp(fields[0], "probe-ext4") || !strcmp(fields[0], "probe-ext4-batch"))
  && !strcmp(fields[2], scope->state)) {
  snprintf(response, sizeof(response), "0\n%s %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",
   scope->uuid, scope->device, scope->inode, scope->writer_mount);
 } else {
  int result = MUTATION_DISABLED;
  if (count == 9 && !strcmp(fields[0], "remove-ext4")) result = broker_apply(scope, client, fields, listener, 0);
  if (count == 11 && !strcmp(fields[0], "batch-ext4")) result = broker_apply(scope, client, fields, listener, 1);
  snprintf(response, sizeof(response), "%d\n", result);
 }
 write_packet(client, response);
}

static int serve_ext4(const char *source, const char *writer_path, const char *state,
 const char *uid_text, const char *gid_text) {
 uint64_t uid, gid;
 const char *key = path_key(writer_path);
 if (geteuid() != 0 || !key || *writer_path != '/' || *source != '/' || *state != '/'
  || !parse_id(uid_text, &uid) || !uid || uid >= UINT32_MAX || !parse_id(gid_text, &gid) || !gid || gid >= UINT32_MAX
  || !appliance_boundary()) return MUTATION_DISABLED;
 struct ext4_scope scope = { .writer_path = writer_path, .state = state, .uid = (uid_t)uid, .gid = (gid_t)gid };
 scope.control = open(state, O_PATH | O_CLOEXEC | O_DIRECTORY | O_NOFOLLOW);
 struct stat control;
 if (scope.control < 0 || fstat(scope.control, &control) < 0 || control.st_uid != scope.uid
  || (control.st_mode & 077)) return MUTATION_DISABLED;
 umask(0);
 if ((mkdir(BROKER_STATE, 0700) < 0 && errno != EEXIST) || !secure_directory(BROKER_STATE, 0700)) return MUTATION_DISABLED;
 int state_parent = open("/var/lib", O_RDONLY | O_CLOEXEC | O_DIRECTORY | O_NOFOLLOW);
 if (state_parent < 0) return MUTATION_DISABLED;
 int state_durable = fsync(state_parent) == 0;
 close(state_parent);
 if (!state_durable) return MUTATION_DISABLED;
 scope.batch_control = open(BROKER_STATE, O_RDONLY | O_CLOEXEC | O_DIRECTORY | O_NOFOLLOW);
 if (scope.batch_control < 0) return MUTATION_DISABLED;
 snprintf(scope.batch_marker, sizeof(scope.batch_marker), "%s.batch", key);
 if (mkdir(BROKER_DIRECTORY, 0755) < 0 && errno != EEXIST) return MUTATION_DISABLED;
 if (mkdir(BROKER_DIRECTORY "/private", 0700) < 0 && errno != EEXIST) return MUTATION_DISABLED;
 if (!secure_directory(BROKER_DIRECTORY, 0755) || !secure_directory(BROKER_DIRECTORY "/private", 0700)) return MUTATION_DISABLED;
 int path_size = snprintf(scope.actor_path, sizeof(scope.actor_path), BROKER_DIRECTORY "/private/%s", key);
 char lock_path[MAX_REL];
 int lock_size = snprintf(lock_path, sizeof(lock_path), BROKER_DIRECTORY "/private/%s.lock", key);
 if (lock_size < 0 || (size_t)lock_size >= sizeof(lock_path)) return MUTATION_DISABLED;
 int lock = open(lock_path, O_RDWR | O_CREAT | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC, 0600);
 struct stat lock_info;
 if (lock < 0 || fstat(lock, &lock_info) < 0 || !S_ISREG(lock_info.st_mode) || lock_info.st_uid != 0
  || (lock_info.st_mode & 077) || lock_info.st_nlink != 1 || flock(lock, LOCK_EX | LOCK_NB) < 0) return MUTATION_DISABLED;
 char pending[256];
 int held = read_batch_record(scope.batch_control, scope.batch_marker, pending, sizeof(pending));
 if (held < 0) return MUTATION_DISABLED;
 if (path_size < 0 || (size_t)path_size >= sizeof(scope.actor_path)
  || (mkdir(scope.actor_path, 0700) < 0 && errno != EEXIST) || !secure_directory(scope.actor_path, 0700)) return MUTATION_DISABLED;
 struct stat block;
 int device = open(source, O_RDONLY | O_NOFOLLOW | O_EXCL | O_CLOEXEC);
 if (device < 0) return MUTATION_DISABLED;
 int standalone = fstat(device, &block) == 0 && S_ISBLK(block.st_mode) && block.st_uid == 0 && !(block.st_mode & 077);
 close(device);
 uint64_t writer_parent;
 if (!standalone || !private_mount_parent(scope.actor_path, NULL) || !private_mount_parent(writer_path, &writer_parent)
  || !unused_writer_directory(writer_path, scope.uid, writer_parent)) return MUTATION_DISABLED;
 if (mount(source, scope.actor_path, "ext4", MS_NOSUID | MS_NODEV, NULL) < 0) return MUTATION_DISABLED;
 int result = MUTATION_DISABLED;
 scope.actor = open(scope.actor_path, O_RDONLY | O_NOFOLLOW | O_DIRECTORY | O_CLOEXEC);
 struct stat payload;
 if (scope.actor < 0 || fstat(scope.actor, &payload) < 0 || payload.st_dev != block.st_rdev
  || !dedicated_backing_device(scope.actor_path, (uint64_t)payload.st_dev)
  || !dedicated_backing_device(writer_path, (uint64_t)payload.st_dev)
  || !get_mount_id(scope.actor, &scope.actor_mount) || !ext4_uuid(scope.actor, scope.uuid)
  || !private_scope_views(payload.st_dev, scope.actor_mount, 0)) goto unmount_actor;
 if (held) {
  char uuid[33], digest[65], target[37], claim[37], extra;
  uint64_t inode;
  int64_t changed;
  if (sscanf(pending, "%32s %64s %36s %36s %" SCNu64 " %" SCNd64 " %c",
   uuid, digest, target, claim, &inode, &changed, &extra) != 6 || strcmp(uuid, scope.uuid)
   || !exact_hex(digest, 64) || !exact_uuid(target) || !exact_uuid(claim) || inode == 0) goto unmount_actor;
 }
 if (fchown(scope.actor, scope.uid, scope.gid) < 0 || fchmod(scope.actor, 0700) < 0
  || (held && !apply_seal(scope.actor, 1))) goto unmount_actor;
 if (mount(scope.actor_path, writer_path, NULL, MS_BIND, NULL) < 0) goto unmount_actor;
 scope.device = (uint64_t)payload.st_dev;
 scope.inode = (uint64_t)payload.st_ino;
 scope.writer = open(writer_path, O_PATH | O_NOFOLLOW | O_DIRECTORY | O_CLOEXEC);
 struct stat view;
 if (scope.writer < 0 || fstat(scope.writer, &view) < 0 || view.st_dev != payload.st_dev || view.st_ino != payload.st_ino
  || !get_mount_id(scope.writer, &scope.writer_mount) || !scope_live(&scope)) goto unmount_writer;
 if (held && (!writer_readonly(scope.writer) || !apply_seal(scope.actor, 0))) goto unmount_writer;
 struct sockaddr_un address = {0};
 int listener = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
 if (listener < 0) goto unmount_writer;
 umask(077);
 if (socket_address(&address, key) && bind(listener, (struct sockaddr *)&address, sizeof(address)) == 0) {
  if (chown(address.sun_path, scope.uid, scope.gid) == 0 && chmod(address.sun_path, 0600) == 0 && listen(listener, 8) == 0) {
   for (;;) {
    int client = accept4(listener, NULL, NULL, SOCK_CLOEXEC);
    if (client < 0) {
     if (errno == EINTR) continue;
     break;
    }
    handle_client(&scope, client, listener);
    close(client);
   }
  }
  unlink(address.sun_path);
 }
 close(listener);
unmount_writer:
 if (scope.writer >= 0) close(scope.writer);
 umount(writer_path);
unmount_actor:
 if (scope.actor >= 0) close(scope.actor);
 umount(scope.actor_path);
 return result;
}
