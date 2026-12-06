/* Copyright (c) Procix Software India. Licensed under the MIT License. */

enum { APFS_PROOF_ENTRIES = 4096 };
struct apfs_proof_row {
 char path[MAX_REL];
 uint64_t device, inode, size, mode, links;
 int64_t change, modified;
 int seen;
};
struct apfs_proof { size_t count; struct apfs_proof_row rows[]; };
struct apfs_proof_seal {
 char digest[65], manifest[65], claim[37], target[MAX_REL];
 uint64_t inode, mode;
 int64_t change;
};

static int apfs_hex_digest(const char *value) {
 return strlen(value) == 64 && strspn(value, "0123456789abcdef") == 64;
}

static int apfs_proof_path(const char *path, int root) {
 if (!*path) return root;
 if (path[0] == '/' || strlen(path) >= MAX_REL || strchr(path, '\\')) return 0;
 const char *part = path;
 unsigned depth = 0;
 for (;;) {
  const char *end = strchr(part, '/');
  size_t length = end ? (size_t)(end - part) : strlen(part);
  if (!length || (length == 1 && part[0] == '.') || (length == 2 && !strncmp(part, "..", 2)) || ++depth > 33) return 0;
  if (!end) return 1;
  part = end + 1;
 }
}

static int apfs_parse_proof_seal(const struct apfs_scope *scope, const char *text, struct apfs_proof_seal *seal) {
 char volume[37], encoded[2 * MAX_REL], extra;
 return sscanf(text, "APFSPROOF1 %36s %64s %64s %36s %" SCNu64 " %" SCNd64 " %" SCNu64 " %8191s %c",
  volume, seal->digest, seal->manifest, seal->claim, &seal->inode, &seal->change, &seal->mode, encoded, &extra) == 8
  && !strcmp(volume, scope->uuid) && apfs_hex_digest(seal->digest) && apfs_hex_digest(seal->manifest)
  && apfs_exact_uuid(seal->claim) && seal->inode && seal->mode <= UINT32_MAX && (S_ISDIR(seal->mode) || S_ISREG(seal->mode))
  && apfs_unhex(seal->target, sizeof(seal->target), encoded) && apfs_proof_path(seal->target, 0)
  && strcmp(seal->target, ".fseventsd") && strncmp(seal->target, ".fseventsd/", 11)
  && strncmp(seal->target, ".insrc-quarantine-", 18);
}

static int apfs_valid_proof_seal(const struct apfs_scope *scope, const char *contents) {
 struct apfs_proof_seal seal;
 return apfs_parse_proof_seal(scope, contents, &seal);
}

/* Same manifest columns as the Linux actor. Parse once, then check the entire
 * member set before staging; deletion can only visit those exact members. */
static struct apfs_proof *apfs_load_proof(const struct apfs_scope *scope, const char *name, const char *digest) {
 char *data = malloc(APFS_RECORD_LIMIT + 1);
 if (!data) return NULL;
 int ok = apfs_user_record(scope, name, data, APFS_RECORD_LIMIT + 1) == 1 && apfs_digest_matches(data, digest);
 FILE *file = ok ? fmemopen(data, strlen(data), "r") : NULL;
 struct apfs_proof *proof = file ? calloc(1, sizeof(*proof) + APFS_PROOF_ENTRIES * sizeof(*proof->rows)) : NULL;
 if (!proof) ok = 0;
 char line[2 * MAX_REL + 256];
 while (ok && fgets(line, sizeof(line), file)) {
  if (proof->count == APFS_PROOF_ENTRIES || !strchr(line, '\n')) { ok = 0; break; }
  struct apfs_proof_row *row = &proof->rows[proof->count];
  char *newline = strchr(line, '\n');
  *newline = 0;
  char *next = line, *fields[8];
  for (size_t i = 0; i < 8; ++i) { fields[i] = strsep(&next, " "); if (!fields[i] || !*fields[i]) ok = 0; }
  if (!ok || next || !parse_id(fields[0], &row->device) || !parse_id(fields[1], &row->inode)
   || !parse_change(fields[2], &row->change) || !parse_change(fields[3], &row->modified)
   || !parse_id(fields[4], &row->size) || !parse_id(fields[5], &row->mode) || !parse_id(fields[6], &row->links)
   || !row->inode || row->mode > UINT32_MAX || (!S_ISDIR(row->mode) && !S_ISREG(row->mode))
   || !row->links || (S_ISREG(row->mode) && row->links != 1)) { ok = 0; break; }
  if (!strcmp(fields[7], "-")) row->path[0] = 0;
  else if (!apfs_unhex(row->path, sizeof(row->path), fields[7])) { ok = 0; break; }
  if (!apfs_proof_path(row->path, 1) || (proof->count == 0) != (row->path[0] == 0)) { ok = 0; break; }
  proof->count++;
 }
 ok = ok && proof->count && !ferror(file);
 if (file) fclose(file);
 free(data);
 if (!ok) { free(proof); return NULL; }
 return proof;
}

static int apfs_proof_match(int fd, const struct apfs_proof_row *row, int moved) {
 struct stat info;
 return fstat(fd, &info) == 0 && target_regular(&info) && same_mount(fd)
  && (uint64_t)info.st_dev == row->device && (uint64_t)info.st_ino == row->inode && (uint64_t)info.st_mode == row->mode
  && (uint64_t)info.st_nlink == row->links && (uint64_t)info.st_size == row->size
  && control_nanos(info.st_mtimespec) == row->modified && (moved || control_nanos(info.st_ctimespec) == row->change);
}

static int apfs_proof_walk(struct apfs_scope *scope, int client, int root, int parent, const char *name, const char *path,
 unsigned depth, int removing, int moved, struct apfs_proof *proof) {
 struct apfs_proof_row *row = NULL;
 for (size_t i = 0; i < proof->count; ++i) if (!strcmp(proof->rows[i].path, path)) { row = &proof->rows[i]; break; }
 if (!row || row->seen || depth > 32) return 0;
 int directory = S_ISDIR(row->mode);
 int fd = openat(parent, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC | (directory ? O_DIRECTORY : 0));
 if (fd < 0) return 0;
 int ok = apfs_proof_match(fd, row, moved && depth == 0);
 row->seen = 1;
 if (ok && directory) {
  int copy = dup(fd);
  DIR *entries = copy < 0 ? NULL : fdopendir(copy);
  if (!entries) { if (copy >= 0) close(copy); ok = 0; }
  while (entries && ok) {
   errno = 0;
   struct dirent *child = readdir(entries);
   if (!child) { ok = errno == 0; break; }
   if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
   char relative[MAX_REL];
   int length = snprintf(relative, sizeof(relative), "%s%s%s", path, *path ? "/" : "", child->d_name);
   ok = length > 0 && length < MAX_REL && apfs_proof_walk(scope, client, root, fd, child->d_name, relative, depth + 1, removing, moved, proof);
  }
  if (entries) closedir(entries);
 }
 struct stat held, named;
 ok = ok && fstat(fd, &held) == 0 && fstatat(parent, name, &named, AT_SYMLINK_NOFOLLOW) == 0
  && held.st_dev == named.st_dev && held.st_ino == named.st_ino;
 if (ok && removing) {
  ok = (directory || apfs_proof_match(fd, row, moved && depth == 0)) && (!directory || fsync(fd) == 0)
   && apfs_batch_permitted(scope, client, root) && unlinkat(parent, name, directory ? AT_REMOVEDIR : 0) == 0;
  if (ok) apfs_batch_pause(scope, 5);
 }
 close(fd);
 return ok;
}

static int apfs_proof_seen(struct apfs_proof *proof, int reset) {
 int all = 1;
 for (size_t i = 0; i < proof->count; ++i) { if (!proof->rows[i].seen) all = 0; if (reset) proof->rows[i].seen = 0; }
 return all;
}

static int apfs_proof_absent(const struct apfs_scope *scope, const char *name) {
 struct stat root;
 struct apfs_target target = {0};
 const char *active = scope->sealed ? scope->actor : scope->writer;
 int ok = stat(active, &root) == 0 && target_open(&target, active, (uint64_t)root.st_dev, scope->inode, name)
  && target.missing && target_unchanged(&target, active);
 target_close(&target);
 return ok;
}

static int apfs_run_proof(struct apfs_scope *scope, char **argv, int client) {
 if ((!INSRC_MANAGED_TEMP_APFS_FIXTURE && !scope->qualified) || strcmp(argv[3], scope->uuid)) return 7;
 uint64_t device, inode, mount, target_inode;
 int64_t change;
 const char *name = argv[7], *quarantine = argv[8], *digest = argv[9], *manifest_digest = argv[12];
 if (!parse_id(argv[4], &device) || !parse_id(argv[5], &inode) || inode != scope->inode || !parse_id(argv[6], &mount)
  || !parse_id(argv[10], &target_inode) || !target_inode || !parse_change(argv[11], &change)
  || !apfs_proof_path(name, 0) || !strcmp(name, ".fseventsd") || !strncmp(name, ".fseventsd/", 11)
  || !strncmp(name, ".insrc-quarantine-", 18) || strlen(quarantine) != 54 || strncmp(quarantine, ".insrc-quarantine-", 18)
  || !apfs_exact_uuid(quarantine + 18) || !apfs_hex_digest(digest) || !apfs_hex_digest(manifest_digest)) return 7;
 const char *claim = quarantine + 18;
 char journal[160], manifest[160], progress[160], receipt[160], marker[APFS_SEAL_LIMIT], saved[APFS_SEAL_LIMIT], encoded[2 * MAX_REL];
 snprintf(journal, sizeof(journal), "sweep-removal-%s.%s.json", scope->key, claim);
 snprintf(manifest, sizeof(manifest), "sweep-removal-%s.%s.manifest", scope->key, claim);
 snprintf(receipt, sizeof(receipt), "sweep-removal-%s.%s.receipt", scope->key, claim);
 snprintf(progress, sizeof(progress), "%u-%s.%s.progress", (unsigned)scope->uid, scope->key, claim);
 if (!apfs_journal_matches(scope, journal, digest)) return 7;
 struct apfs_proof *proof = apfs_load_proof(scope, manifest, manifest_digest);
 if (!proof) return 4;
 int result = 4, root = -1;
 struct apfs_target target = {0};
 const struct apfs_proof_row *first = &proof->rows[0];
 if (first->device != device || first->inode != target_inode || first->change != change || !apfs_hex(encoded, sizeof(encoded), name)) goto done;
 int size = snprintf(marker, sizeof(marker), "APFSPROOF1 %s %s %s %s %" PRIu64 " %" PRId64 " %" PRIu64 " %s\n",
  scope->uuid, digest, manifest_digest, claim, target_inode, change, first->mode, encoded);
 if (size <= 0 || (size_t)size >= sizeof(marker)) goto done;
 const char *active = scope->sealed ? scope->actor : scope->writer;
 root = open(active, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 struct statfs view;
 if (root < 0 || fstat(root, &info) < 0 || (uint64_t)info.st_dev != device || fstatfs(root, &view) < 0 || mount_id(&view) != mount) goto done;
 close(root); root = -1;
 int held = apfs_root_record(scope->durable, scope->seal, saved, sizeof(saved));
 if (held < 0 || (held && strcmp(saved, marker))) { result = 8; goto done; }
 if (!held && !apfs_publish(scope->durable, scope->seal, marker)) goto done;
 if (!scope->sealed) { if (!apfs_move(scope, 1)) { result = 8; goto done; } scope->sealed = 1; }
 root = open(scope->actor, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 if (root < 0 || fstatfs(root, &view) < 0) goto done;
 expected_mount = mount_id(&view);
 char ready[96], intent[160], removed[96];
 snprintf(ready, sizeof(ready), "READY %s\n", digest);
 snprintf(removed, sizeof(removed), "REMOVED %s\n", digest);
 int published = apfs_user_record(scope, receipt, saved, sizeof(saved));
 if (published) { result = published == 1 && !strcmp(saved, removed) && apfs_proof_absent(scope, name) && apfs_batch_absent(root, quarantine) ? 0 : 4; goto done; }
 int phase = apfs_root_record(scope->durable, progress, saved, sizeof(saved));
 if (!phase) {
  if (!target_open(&target, scope->actor, device, inode, name) || target.missing || target.count < 2 || !target_unchanged(&target, scope->actor)
   || !apfs_batch_absent(root, quarantine)) { result = 10; goto done; }
  int parent = target.fds[target.count - 2];
  const char *leaf = target.names[target.count - 2];
  if (!apfs_proof_walk(scope, client, root, parent, leaf, "", 0, 0, 0, proof) || !apfs_proof_seen(proof, 1)
   || !target_unchanged(&target, scope->actor)) { result = 10; goto done; }
  snprintf(intent, sizeof(intent), "INTENT stage %s %s\n", digest, manifest_digest);
  if (!apfs_batch_publish(scope, scope->durable, progress, intent, NULL, 1, 0)) goto done;
  apfs_batch_pause(scope, 1);
  if (!apfs_batch_permitted(scope, client, root) || renameatx_np(parent, leaf, root, quarantine, RENAME_EXCL) < 0
   || fsync(parent) < 0 || fsync(root) < 0 || fcntl(root, F_FULLFSYNC) < 0) goto done;
  apfs_batch_pause(scope, 2);
  if (!apfs_batch_publish(scope, scope->durable, progress, ready, NULL, 1, 0)) goto done;
  apfs_batch_pause(scope, 3);
 } else if (phase != 1 || strcmp(saved, ready)) goto done;
 if (!apfs_proof_absent(scope, name) || !apfs_proof_walk(scope, client, root, root, quarantine, "", 0, 0, 1, proof)
  || !apfs_proof_seen(proof, 1)) goto done;
 snprintf(intent, sizeof(intent), "INTENT unlink %s %s\n", digest, manifest_digest);
 if (!apfs_batch_publish(scope, scope->durable, progress, intent, NULL, 1, 0)) goto done;
 apfs_batch_pause(scope, 4);
 if (!apfs_proof_walk(scope, client, root, root, quarantine, "", 0, 1, 1, proof) || !apfs_proof_seen(proof, 0)
  || fsync(root) < 0 || fcntl(root, F_FULLFSYNC) < 0 || !apfs_batch_permitted(scope, client, root)
  || !apfs_proof_absent(scope, name) || !apfs_batch_absent(root, quarantine)) goto done;
 apfs_batch_pause(scope, 6);
 if (apfs_batch_publish(scope, scope->control, receipt, removed, NULL, 0, 1)) { apfs_batch_pause(scope, 7); result = 0; }
done:
 target_close(&target);
 if (root >= 0) close(root);
 free(proof);
 return result;
}

static int apfs_settle_proof(struct apfs_scope *scope, const char *contents, const char *digest) {
 struct apfs_proof_seal seal;
 if (!apfs_parse_proof_seal(scope, contents, &seal) || strcmp(seal.digest, digest)) return 7;
 char quarantine[64], progress[160], receipt[160], saved[128], removed[96];
 snprintf(quarantine, sizeof(quarantine), ".insrc-quarantine-%s", seal.claim);
 snprintf(progress, sizeof(progress), "%u-%s.%s.progress", (unsigned)scope->uid, scope->key, seal.claim);
 snprintf(receipt, sizeof(receipt), "sweep-removal-%s.%s.receipt", scope->key, seal.claim);
 snprintf(removed, sizeof(removed), "REMOVED %s\n", digest);
 const char *active = scope->sealed ? scope->actor : scope->writer;
 struct stat root;
 struct apfs_target target = {0};
 int unchanged = stat(active, &root) == 0 && target_open(&target, active, (uint64_t)root.st_dev, scope->inode, seal.target)
  && !target.missing && target_unchanged(&target, active);
 if (unchanged) {
  const struct stat *info = &target.before[target.count - 1];
  unchanged = (uint64_t)info->st_ino == seal.inode && (uint64_t)info->st_mode == seal.mode && control_nanos(info->st_ctimespec) == seal.change;
 }
 target_close(&target);
 if (!apfs_proof_absent(scope, quarantine) || (!unchanged && !(apfs_proof_absent(scope, seal.target)
  && apfs_user_record(scope, receipt, saved, sizeof(saved)) == 1 && !strcmp(saved, removed)))) return 7;
 if ((unlinkat(scope->durable, progress, 0) < 0 && errno != ENOENT) || fsync(scope->durable) < 0) return 7;
 if (scope->sealed && !apfs_move(scope, 0)) return 7;
 if (unlinkat(scope->durable, scope->seal, 0) < 0 || fsync(scope->durable) < 0) return 7;
 scope->sealed = 0;
 return 0;
}
