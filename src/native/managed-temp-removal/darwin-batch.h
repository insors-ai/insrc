/* Copyright (c) Procix Software India. Licensed under the MIT License. */

#include <CommonCrypto/CommonDigest.h>

enum { APFS_BATCH_LIMIT = 128, APFS_RECORD_LIMIT = 8 * 1024 * 1024 };
struct apfs_batch_item { char path[MAX_REL]; struct stat identity; };
struct apfs_batch_page { size_t length; struct apfs_batch_item items[APFS_BATCH_LIMIT]; };
struct apfs_batch_seal { char digest[65], target[37], claim[37]; uint64_t inode; int64_t change; };

/* Available only in the separately compiled disposable fixture. The guardian
 * retains the server PID and kills/drains that exact process at this barrier. */
static void apfs_batch_pause(struct apfs_scope *scope, unsigned stage) {
 if (INSRC_MANAGED_TEMP_APFS_FIXTURE && scope->pause == stage) {
  scope->pause = 0;
  raise(SIGSTOP);
 }
}

static int apfs_exact_uuid(const char *text) {
 uuid_t uuid;
 char canonical[37];
 if (uuid_parse(text, uuid) < 0 || uuid_is_null(uuid)) return 0;
 uuid_unparse_lower(uuid, canonical);
 return !strcmp(text, canonical);
}

static int apfs_parse_batch_seal(const struct apfs_scope *scope, const char *text, struct apfs_batch_seal *seal) {
 char volume[37], extra;
 return sscanf(text, "APFSBATCH1 %36s %64s %36s %36s %" SCNu64 " %" SCNd64 " %c",
  volume, seal->digest, seal->target, seal->claim, &seal->inode, &seal->change, &extra) == 6
  && !strcmp(volume, scope->uuid) && strlen(seal->digest) == 64 && strspn(seal->digest, "0123456789abcdef") == 64
  && apfs_exact_uuid(seal->target) && apfs_exact_uuid(seal->claim) && seal->inode;
}

static int apfs_valid_batch_seal(const struct apfs_scope *scope, const char *contents) {
 struct apfs_batch_seal seal;
 return apfs_parse_batch_seal(scope, contents, &seal);
}

static int apfs_user_record(const struct apfs_scope *scope, const char *name, char *data, size_t capacity) {
 int fd = openat(scope->control, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 if (fd < 0) return errno == ENOENT ? 0 : -1;
 struct stat before, after, named;
 int ok = fstat(fd, &before) == 0 && S_ISREG(before.st_mode) && before.st_uid == scope->uid && !(before.st_mode & 077)
  && before.st_nlink == 1 && before.st_size > 0 && (uint64_t)before.st_size < capacity;
 size_t size = 0;
 while (ok && size < (size_t)before.st_size) {
  ssize_t count = read(fd, data + size, (size_t)before.st_size - size);
  if (count < 0 && errno == EINTR) continue;
  if (count <= 0) { ok = 0; break; }
  size += (size_t)count;
 }
 ok = ok && !memchr(data, 0, size) && fstat(fd, &after) == 0 && control_unchanged(&before, &after)
  && fstatat(scope->control, name, &named, AT_SYMLINK_NOFOLLOW) == 0 && control_unchanged(&before, &named);
 close(fd);
 if (!ok) return -1;
 data[size] = 0;
 return 1;
}

static int apfs_digest_matches(const char *data, const char *digest) {
 int ok;
 unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  /* CommonCrypto supplies the system SHA-256 implementation on our Darwin
   * target; its legacy C declaration is deprecated but remains available. */
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  ok = CC_SHA256(data, (CC_LONG)strlen(data), hash) != NULL;
#pragma clang diagnostic pop
 char encoded[65];
 for (size_t i = 0; ok && i < sizeof(hash); ++i) snprintf(encoded + i * 2, 3, "%02x", hash[i]);
 return ok && !strcmp(encoded, digest);
}

static int apfs_journal_matches(const struct apfs_scope *scope, const char *name, const char *digest) {
 char *data = malloc(APFS_RECORD_LIMIT + 1);
 if (!data) return 0;
 int ok = apfs_user_record(scope, name, data, APFS_RECORD_LIMIT + 1) == 1 && apfs_digest_matches(data, digest);
 free(data);
 return ok;
}

static int apfs_batch_publish(const struct apfs_scope *scope, int directory, const char *name,
 const char *header, const struct apfs_batch_page *page, int replace, int user) {
 uuid_t uuid;
 char unique[37], temporary[64];
 uuid_generate_random(uuid); uuid_unparse_lower(uuid, unique);
 snprintf(temporary, sizeof(temporary), ".apfs-%s", unique);
 int fd = openat(directory, temporary, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
 if (fd < 0) return 0;
 FILE *stream = fdopen(fd, "w");
 if (!stream) { close(fd); unlinkat(directory, temporary, 0); return 0; }
 int ok = fprintf(stream, "%s", header) > 0;
 for (size_t i = 0; ok && page && i < page->length; ++i) {
  const struct apfs_batch_item *item = &page->items[i];
  char encoded[MAX_REL * 2];
  ok = apfs_hex(encoded, sizeof(encoded), item->path) && fprintf(stream, "%" PRIu64 " %" PRIu64 " %" PRId64 " %u %s\n",
   (uint64_t)item->identity.st_dev, (uint64_t)item->identity.st_ino,
   (int64_t)control_nanos(item->identity.st_ctimespec), (unsigned)item->identity.st_mode, encoded) > 0;
 }
 ok = ok && fflush(stream) == 0 && (!user || fchown(fd, scope->uid, scope->gid) == 0)
  && fsync(fd) == 0 && fcntl(fd, F_FULLFSYNC) == 0;
 if (fclose(stream) < 0) ok = 0;
 if (ok) ok = replace ? renameat(directory, temporary, directory, name) == 0 : linkat(directory, temporary, directory, name, 0) == 0;
 if (!replace || !ok) { if (unlinkat(directory, temporary, 0) < 0) ok = 0; }
 return ok && fsync(directory) == 0;
}

static int apfs_batch_absent(int root, const char *name) {
 struct stat info;
 return fstatat(root, name, &info, AT_SYMLINK_NOFOLLOW) < 0 && errno == ENOENT;
}

static int apfs_batch_target(int root, const char *name, uint64_t inode, const int64_t *change) {
 struct stat info;
 return fstatat(root, name, &info, AT_SYMLINK_NOFOLLOW) == 0 && S_ISDIR(info.st_mode)
  && target_regular(&info) && (uint64_t)info.st_ino == inode
  && (!change || control_nanos(info.st_ctimespec) == *change);
}

static int apfs_batch_select(int parent, const char *name, const char *relative, unsigned depth, struct apfs_batch_page *page) {
 if (depth > APFS_TARGET_DEPTH || page->length >= APFS_BATCH_LIMIT) return 0;
 struct stat before, held;
 if (fstatat(parent, name, &before, AT_SYMLINK_NOFOLLOW) < 0 || !target_regular(&before)) return 0;
 int fd = openat(parent, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC | (S_ISDIR(before.st_mode) ? O_DIRECTORY : 0));
 if (fd < 0) return 0;
 int ok = fstat(fd, &held) == 0 && control_unchanged(&before, &held) && same_mount(fd);
 if (ok && S_ISDIR(held.st_mode)) {
  int copy = dup(fd);
  DIR *directory = copy < 0 ? NULL : fdopendir(copy);
  if (!directory) { if (copy >= 0) close(copy); ok = 0; }
  while (directory && ok && page->length < APFS_BATCH_LIMIT) {
   errno = 0;
   struct dirent *child = readdir(directory);
   if (!child) { ok = errno == 0; break; }
   if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
   char path[MAX_REL];
   int size = snprintf(path, sizeof(path), "%s/%s", relative, child->d_name);
   ok = size > 0 && size < MAX_REL && !strchr(child->d_name, '\\')
    && apfs_batch_select(fd, child->d_name, path, depth + 1, page);
  }
  if (directory) closedir(directory);
 }
 close(fd);
 if (ok && page->length < APFS_BATCH_LIMIT) {
  struct apfs_batch_item *item = &page->items[page->length++];
  strcpy(item->path, relative); item->identity = held;
 }
 return ok;
}

static int apfs_batch_permitted(const struct apfs_scope *scope, int client, int root) {
 char byte;
 ssize_t count = recv(client, &byte, 1, MSG_PEEK | MSG_DONTWAIT);
 if (count >= 0 || (errno != EAGAIN && errno != EWOULDBLOCK)) return 0;
 struct stat info;
 return scope->sealed && apfs_scope_live(scope) && fstat(root, &info) == 0
  && (uint64_t)info.st_ino == scope->inode && same_mount(root) && apfs_seal_state((struct apfs_scope *)scope) >= 2;
}

static int apfs_batch_unlink(const struct apfs_scope *scope, int client, const struct apfs_batch_item *item) {
 struct stat root;
 int directory = S_ISDIR(item->identity.st_mode);
 struct apfs_target target = {0};
 int ok = stat(scope->actor, &root) == 0 && target_open(&target, scope->actor, (uint64_t)root.st_dev, scope->inode, item->path)
  && !target.missing && target.count > 1 && target_unchanged(&target, scope->actor);
 if (ok) {
  const struct stat *info = &target.before[target.count - 1];
  ok = info->st_dev == item->identity.st_dev && info->st_ino == item->identity.st_ino && info->st_mode == item->identity.st_mode
   && (directory || control_unchanged(info, &item->identity)) && apfs_batch_permitted(scope, client, target.fds[0])
   && unlinkat(target.fds[target.count - 2], target.names[target.count - 2], directory ? AT_REMOVEDIR : 0) == 0;
 }
 target_close(&target);
 return ok;
}

static int apfs_run_batch(struct apfs_scope *scope, char **argv, int client) {
 if ((!INSRC_MANAGED_TEMP_APFS_FIXTURE && !scope->qualified) || strcmp(argv[3], scope->uuid)) return MUTATION_DISABLED;
 uint64_t device, inode, mount, target_inode;
 int64_t change;
 const char *target = argv[7], *quarantine = argv[8], *digest = argv[9];
 if (!parse_id(argv[4], &device) || !parse_id(argv[5], &inode) || inode != scope->inode || !parse_id(argv[6], &mount)
  || !parse_id(argv[10], &target_inode) || !target_inode || !parse_change(argv[11], &change)
  || !apfs_exact_uuid(target) || strlen(quarantine) != 54 || strncmp(quarantine, ".insrc-quarantine-", 18)
  || !apfs_exact_uuid(quarantine + 18) || strlen(digest) != 64 || strspn(digest, "0123456789abcdef") != 64) return 7;
 const char *claim = quarantine + 18;
 char journal[160], progress[160], external[160], receipt[160], marker[512], saved[512];
 snprintf(journal, sizeof(journal), "sweep-removal-%s.%s.json", scope->key, claim);
 snprintf(external, sizeof(external), "sweep-removal-%s.%s.progress", scope->key, claim);
 snprintf(receipt, sizeof(receipt), "sweep-removal-%s.%s.receipt", scope->key, claim);
 snprintf(progress, sizeof(progress), "%u-%s.%s.progress", (unsigned)scope->uid, scope->key, claim);
 snprintf(marker, sizeof(marker), "APFSBATCH1 %s %s %s %s %" PRIu64 " %" PRId64 "\n", scope->uuid, digest, target, claim, target_inode, change);
 if (!apfs_journal_matches(scope, journal, digest)) return 7;
 const char *active = scope->sealed ? scope->actor : scope->writer;
 int root = open(active, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 struct statfs view;
 int ok = root >= 0 && fstat(root, &info) == 0 && (uint64_t)info.st_dev == device && (uint64_t)info.st_ino == inode
  && fstatfs(root, &view) == 0 && mount_id(&view) == mount;
 if (root >= 0) close(root);
 if (!ok) return 7;
 int held = apfs_root_record(scope->durable, scope->seal, saved, sizeof(saved));
 if (held < 0 || (held && strcmp(saved, marker))) return 8;
 if (!held && !apfs_publish(scope->durable, scope->seal, marker)) return 7;
 if (!scope->sealed) {
  if (!apfs_move(scope, 1)) return 8;
  scope->sealed = 1;
 }
 root = open(scope->actor, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 if (root < 0 || fstatfs(root, &view) < 0) { if (root >= 0) close(root); return 7; }
 expected_mount = mount_id(&view);
 int result = 4;
 char ready[96], intent[128], removed[96];
 snprintf(ready, sizeof(ready), "READY %s\n", digest);
 snprintf(removed, sizeof(removed), "REMOVED %s\n", digest);
 int published = apfs_user_record(scope, receipt, saved, sizeof(saved));
 if (published != 0) {
  result = published == 1 && !strcmp(saved, removed) && apfs_batch_absent(root, target) && apfs_batch_absent(root, quarantine) ? 0 : 4;
  goto done;
 }
 int phase = apfs_root_record(scope->durable, progress, saved, sizeof(saved));
 if (!phase) {
  if (!apfs_batch_target(root, target, target_inode, &change) || !apfs_batch_absent(root, quarantine)) goto done;
  snprintf(intent, sizeof(intent), "INTENT stage %s\n", digest);
  if (!apfs_batch_publish(scope, scope->durable, progress, intent, NULL, 1, 0)) goto done;
  apfs_batch_pause(scope, 1);
  if (!apfs_batch_permitted(scope, client, root) || renameatx_np(root, target, root, quarantine, RENAME_EXCL) < 0
   || fsync(root) < 0 || fcntl(root, F_FULLFSYNC) < 0) goto done;
  apfs_batch_pause(scope, 2);
  if (!apfs_batch_publish(scope, scope->durable, progress, ready, NULL, 1, 0)) goto done;
  apfs_batch_pause(scope, 3);
 } else if (phase != 1 || strcmp(saved, ready)) goto done;
 if (!apfs_batch_absent(root, target) || !apfs_batch_target(root, quarantine, target_inode, NULL)) goto done;
 struct apfs_batch_page *page = calloc(1, sizeof(*page));
 if (!page) goto done;
 snprintf(intent, sizeof(intent), "INTENT unlink %s\n", digest);
 ok = apfs_batch_select(root, quarantine, quarantine, 0, page) && page->length
  && apfs_batch_publish(scope, scope->durable, progress, intent, page, 1, 0);
 if (ok) apfs_batch_pause(scope, 4);
 /* The daemon-visible intent is immutable publication evidence. Recovery
  * advances only the canonical progress in the independent root-owned store. */
 int external_state = apfs_user_record(scope, external, saved, sizeof(saved));
 if (!external_state) ok = ok && apfs_batch_publish(scope, scope->control, external, intent, NULL, 0, 1);
 else ok = ok && external_state == 1 && !strcmp(saved, intent);
 for (size_t i = 0; ok && i < page->length; ++i) {
  ok = apfs_batch_unlink(scope, client, &page->items[i]);
  if (ok && i == 0) apfs_batch_pause(scope, 5);
 }
 int final = page->length && !strcmp(page->items[page->length - 1].path, quarantine);
 free(page);
 if (!ok || fsync(root) < 0 || fcntl(root, F_FULLFSYNC) < 0 || !apfs_batch_permitted(scope, client, root)
  || !apfs_batch_absent(root, target)) goto done;
 if (final) {
  apfs_batch_pause(scope, 6);
  if (apfs_batch_absent(root, quarantine) && apfs_batch_publish(scope, scope->control, receipt, removed, NULL, 0, 1)) {
   apfs_batch_pause(scope, 7);
   result = 0;
  }
 } else if (apfs_batch_target(root, quarantine, target_inode, NULL)
  && apfs_batch_publish(scope, scope->durable, progress, ready, NULL, 1, 0)) result = 9;
done:
 close(root);
 return result;
}

static int apfs_settle_batch(struct apfs_scope *scope, const char *digest) {
 if ((!INSRC_MANAGED_TEMP_APFS_FIXTURE && !scope->qualified) || strlen(digest) != 64 || strspn(digest, "0123456789abcdef") != 64) return 7;
 char contents[APFS_SEAL_LIMIT], quarantine[64], progress[160], receipt[160], saved[128], removed[96];
 int prior = apfs_root_record(scope->durable, scope->seal, contents, sizeof(contents));
 if (!prior) return 0;
 if (prior == 1 && apfs_valid_proof_seal(scope, contents)) return apfs_settle_proof(scope, contents, digest);
 struct apfs_batch_seal seal;
 if (prior < 0 || !apfs_parse_batch_seal(scope, contents, &seal) || strcmp(digest, seal.digest)) return 7;
 snprintf(quarantine, sizeof(quarantine), ".insrc-quarantine-%s", seal.claim);
 snprintf(progress, sizeof(progress), "%u-%s.%s.progress", (unsigned)scope->uid, scope->key, seal.claim);
 snprintf(receipt, sizeof(receipt), "sweep-removal-%s.%s.receipt", scope->key, seal.claim);
 snprintf(removed, sizeof(removed), "REMOVED %s\n", digest);
 const char *active = scope->sealed ? scope->actor : scope->writer;
 int root = open(active, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 int ok = root >= 0 && apfs_batch_absent(root, quarantine) && (apfs_batch_target(root, seal.target, seal.inode, &seal.change)
  || (apfs_batch_absent(root, seal.target) && apfs_user_record(scope, receipt, saved, sizeof(saved)) == 1 && !strcmp(saved, removed)));
 if (root >= 0) close(root);
 if (!ok || (unlinkat(scope->durable, progress, 0) < 0 && errno != ENOENT) || fsync(scope->durable) < 0) return 7;
 if (scope->sealed && !apfs_move(scope, 0)) return 7;
 if (unlinkat(scope->durable, scope->seal, 0) < 0 || fsync(scope->durable) < 0) return 7;
 scope->sealed = 0;
 return 0;
}
