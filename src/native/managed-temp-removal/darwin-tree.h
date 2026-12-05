/* Copyright (c) Procix Software India. Licensed under the MIT License. */

enum { APFS_TARGET_DEPTH = 33 };

/* Retain every ancestor while observing. A path recheck is evidence for this
 * observation only; it never authorizes a payload mutation. */
struct apfs_target {
 int fds[APFS_TARGET_DEPTH + 1], count, missing;
 struct stat before[APFS_TARGET_DEPTH + 1];
 struct statfs volume;
 uuid_t uuid;
 char path[MAX_REL], *names[APFS_TARGET_DEPTH];
};

static void target_close(struct apfs_target *target) {
 while (target->count) close(target->fds[--target->count]);
}

static int target_regular(const struct stat *info) {
 if ((!S_ISREG(info->st_mode) && !S_ISDIR(info->st_mode)) || info->st_uid != observation_uid
  || (S_ISREG(info->st_mode) && info->st_nlink != 1) || info->st_size < 0 || info->st_blocks < 0
  || !control_time_valid(info->st_ctimespec) || !control_time_valid(info->st_mtimespec)) return 0;
#ifdef SF_FIRMLINK
 if (info->st_flags & SF_FIRMLINK) return 0;
#endif
 return 1;
}

static int target_open(struct apfs_target *target, const char *root, uint64_t device, uint64_t inode, const char *relative) {
 size_t length = strlen(relative);
 if (!length || length >= sizeof(target->path) || strchr(relative, '\\')) return 0;
 memcpy(target->path, relative, length + 1);
 size_t parts = 0;
 char *part = target->path;
 for (;;) {
  char *end = strchr(part, '/');
  if (end) *end = 0;
  if (!*part || !strcmp(part, ".") || !strcmp(part, "..") || parts >= APFS_TARGET_DEPTH) return 0;
  target->names[parts++] = part;
  if (!end) break;
  part = end + 1;
 }
 char canonical[PATH_MAX];
 if (!realpath(root, canonical) || strcmp(root, canonical)) return 0;
 int fd = open(root, O_RDONLY | O_DIRECTORY | O_CLOEXEC | O_NOFOLLOW);
 if (fd < 0) return 0;
 target->fds[target->count++] = fd;
 struct stat *info = &target->before[0];
 int sensitive = 0;
 if (fstat(fd, info) < 0 || !S_ISDIR(info->st_mode) || !target_regular(info) || (info->st_mode & 077)
  || (uint64_t)info->st_dev != device || (uint64_t)info->st_ino != inode
  || fstatfs(fd, &target->volume) < 0 || strcmp(target->volume.f_fstypename, "apfs")
  || !(target->volume.f_flags & MNT_LOCAL) || (target->volume.f_flags & MNT_IGNORE_OWNERSHIP)
  || !volume_case_sensitive(fd, &sensitive) || !sensitive || !volume_uuid(fd, target->uuid)
  || !scope_layout(root, &target->volume, 0)) return 0;
 expected_mount = mount_id(&target->volume);
 for (size_t i = 0; i < parts; ++i) {
  struct stat before;
  if (fstatat(fd, target->names[i], &before, AT_SYMLINK_NOFOLLOW) < 0) {
   if (errno != ENOENT) return 0;
   target->missing = 1;
   return 1;
  }
  if (!target_regular(&before) || (uint64_t)before.st_dev != device || (i + 1 < parts && !S_ISDIR(before.st_mode))) return 0;
  int child = openat(fd, target->names[i], O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK
   | (S_ISDIR(before.st_mode) ? O_DIRECTORY : 0));
  if (child < 0) return 0;
  target->fds[target->count] = child;
  info = &target->before[target->count++];
  if (fstat(child, info) < 0 || !control_unchanged(&before, info) || !same_mount(child)) return 0;
  fd = child;
 }
 return 1;
}

static int target_unchanged(const struct apfs_target *target, const char *root) {
 struct stat current;
 uuid_t uuid;
 int sensitive = 0;
 for (int i = 0; i < target->count; ++i) {
  if (fstat(target->fds[i], &current) < 0 || !control_unchanged(&target->before[i], &current)
   || !same_mount(target->fds[i])) return 0;
  if (i > 0 && (fstatat(target->fds[i - 1], target->names[i - 1], &current, AT_SYMLINK_NOFOLLOW) < 0
   || !control_unchanged(&target->before[i], &current))) return 0;
 }
 if (target->missing && (fstatat(target->fds[target->count - 1], target->names[target->count - 1],
  &current, AT_SYMLINK_NOFOLLOW) == 0 || errno != ENOENT)) return 0;
 return still_named(target->fds[0], -1, root) && scope_layout(root, &target->volume, 0)
  && volume_uuid(target->fds[0], uuid) && !uuid_compare(uuid, target->uuid)
  && volume_case_sensitive(target->fds[0], &sensitive) && sensitive;
}

static int inspect_target(const char *root, const char *device, const char *inode, const char *relative) {
 uint64_t dev, ino;
 if (!parse_id(device, &dev) || !parse_id(inode, &ino)) return 2;
 struct apfs_target target = {0};
 int ok = target_open(&target, root, dev, ino, relative) && target_unchanged(&target, root);
 if (ok) {
  if (target.missing) ok = puts("ABSENT") >= 0;
  else {
   const struct stat *info = &target.before[target.count - 1];
   ok = printf("TARGET %" PRIu64 " %" PRIu64 " %" PRId64 " %s\n", (uint64_t)info->st_dev,
    (uint64_t)info->st_ino, control_nanos(info->st_ctimespec), S_ISDIR(info->st_mode) ? "directory" : "file") > 0;
  }
 }
 target_close(&target);
 return ok ? 0 : 3;
}

struct apfs_tree_row { char path[MAX_REL]; struct stat info; };
struct apfs_tree {
 size_t count, budget, wire;
 int bounded;
 char hint[MAX_REL];
 struct apfs_tree_row rows[];
};

static void tree_bound(struct apfs_tree *tree, const char *hint) {
 tree->bounded = 1;
 snprintf(tree->hint, sizeof(tree->hint), "%s", hint);
}

static int tree_walk(int fd, const char *path, unsigned depth, struct apfs_tree *tree) {
 if (tree->count >= tree->budget || depth > 32 || tree->wire + strlen(path) * 2 + 256 > 8 * 1024 * 1024) {
  tree_bound(tree, path);
  return 1;
 }
 struct stat before, after;
 if (fstat(fd, &before) < 0 || !target_regular(&before) || !same_mount(fd)) return 0;
 struct apfs_tree_row *row = &tree->rows[tree->count++];
 strcpy(row->path, path);
 row->info = before;
 tree->wire += strlen(path) * 2 + 256;
 int ok = 1;
 if (S_ISDIR(before.st_mode)) {
  int copy = dup(fd);
  DIR *directory = copy < 0 ? NULL : fdopendir(copy);
  if (!directory) { if (copy >= 0) close(copy); return 0; }
  while (ok && !tree->bounded) {
   errno = 0;
   struct dirent *child = readdir(directory);
   if (!child) { ok = errno == 0; break; }
   if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
   if (strchr(child->d_name, '\\')) { ok = 0; break; }
   char relative[MAX_REL];
   int size = snprintf(relative, sizeof(relative), "%s%s%s", path, *path ? "/" : "", child->d_name);
   if (size < 0 || size >= MAX_REL) { tree_bound(tree, path); break; }
   struct stat named, checked;
   if (fstatat(fd, child->d_name, &named, AT_SYMLINK_NOFOLLOW) < 0 || !target_regular(&named)) { ok = 0; break; }
   int opened = openat(fd, child->d_name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC
    | (S_ISDIR(named.st_mode) ? O_DIRECTORY : 0));
   if (opened < 0) { ok = 0; break; }
   ok = fstat(opened, &checked) == 0 && control_unchanged(&named, &checked)
    && tree_walk(opened, relative, depth + 1, tree)
    && fstatat(fd, child->d_name, &checked, AT_SYMLINK_NOFOLLOW) == 0 && control_unchanged(&named, &checked);
   close(opened);
  }
  closedir(directory);
 }
 return ok && fstat(fd, &after) == 0 && control_unchanged(&before, &after) && same_mount(fd);
}

static int tree_name(const char *path) {
 if (!*path) return putchar('-') != EOF;
 const char hex[] = "0123456789abcdef";
 for (const unsigned char *byte = (const unsigned char *)path; *byte; ++byte) {
  if (putchar(hex[*byte >> 4]) == EOF || putchar(hex[*byte & 15]) == EOF) return 0;
 }
 return 1;
}

static int inspect_tree(const char *root, const char *device, const char *inode, const char *mount,
 const char *relative, const char *maximum) {
 uint64_t dev, ino, mnt, budget;
 if (!parse_id(device, &dev) || !parse_id(inode, &ino) || !parse_id(mount, &mnt)
  || !parse_id(maximum, &budget) || !budget || budget > 4096) return 2;
 struct apfs_target target = {0};
 struct apfs_tree *tree = calloc(1, sizeof(*tree) + (size_t)budget * sizeof(*tree->rows));
 if (!tree) return 3;
 tree->budget = (size_t)budget;
 int ok = target_open(&target, root, dev, ino, relative) && expected_mount == mnt && !target.missing
  && tree_walk(target.fds[target.count - 1], "", 0, tree) && target_unchanged(&target, root);
 if (ok) {
  ok = puts("TREE1") >= 0;
  for (size_t i = 0; ok && i < tree->count; ++i) {
   const struct apfs_tree_row *row = &tree->rows[i];
   ok = printf("%" PRIu64 " %" PRIu64 " %" PRId64 " %" PRId64 " %" PRIu64 " %" PRIu64 " %" PRIu64 " %" PRIu64 " %s ",
    (uint64_t)row->info.st_dev, (uint64_t)row->info.st_ino, control_nanos(row->info.st_ctimespec),
    control_nanos(row->info.st_mtimespec), (uint64_t)row->info.st_size, (uint64_t)row->info.st_blocks,
    (uint64_t)row->info.st_nlink, (uint64_t)row->info.st_mode, S_ISDIR(row->info.st_mode) ? "directory" : "file") > 0
    && tree_name(row->path) && putchar('\n') != EOF;
  }
  if (ok && tree->bounded) ok = printf("BOUND ") > 0 && tree_name(tree->hint) && putchar('\n') != EOF;
  else if (ok) ok = puts("END") >= 0;
 }
 free(tree);
 target_close(&target);
 return ok ? 0 : 3;
}

static int inspect_children(const char *root, const char *device, const char *inode, const char *mount,
 const char *relative, const char *offset_text, const char *maximum) {
 uint64_t dev, ino, mnt, offset, budget;
 if (!parse_id(device, &dev) || !parse_id(inode, &ino) || !parse_id(mount, &mnt)
  || !parse_id(offset_text, &offset) || offset > 4096 || !parse_id(maximum, &budget) || !budget || budget > 256) return 2;
 struct apfs_target target = {0};
 char (*names)[DISCOVERY_NAME_BYTES + 1] = calloc((size_t)budget, sizeof(*names));
 if (!names) return 3;
 int ok = target_open(&target, root, dev, ino, relative) && expected_mount == mnt && !target.missing;
 uint64_t examined = 0, count = 0;
 int more = 0;
 const struct stat *info = ok ? &target.before[target.count - 1] : NULL;
 if (ok && !S_ISDIR(info->st_mode)) ok = 0;
 int fd = ok ? dup(target.fds[target.count - 1]) : -1;
 DIR *directory = fd < 0 ? NULL : fdopendir(fd);
 if (!directory) { if (fd >= 0) close(fd); ok = 0; }
 while (ok) {
  errno = 0;
  struct dirent *child = readdir(directory);
  if (!child) { ok = errno == 0; break; }
  if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
  if (examined >= 4096 || count >= budget) { more = 1; break; }
  if (examined++ < offset) continue;
  size_t length = strlen(child->d_name);
  if (!length || length > DISCOVERY_NAME_BYTES || strchr(child->d_name, '\\')) { ok = 0; break; }
  memcpy(names[count++], child->d_name, length + 1);
 }
 if (directory) closedir(directory);
 ok = ok && target_unchanged(&target, root);
 if (ok) {
  ok = printf("CHILDREN1 %" PRIu64 " %" PRIu64 " %" PRId64 "\n", (uint64_t)info->st_dev,
   (uint64_t)info->st_ino, control_nanos(info->st_ctimespec)) > 0;
  for (uint64_t i = 0; ok && i < count; ++i) ok = tree_name(names[i]) && putchar('\n') != EOF;
  if (ok) ok = printf("%s %" PRIu64 "\n", !more ? "END" : examined >= 4096 ? "LIMIT" : "MORE", examined) > 0;
 }
 free(names);
 target_close(&target);
 return ok ? 0 : 3;
}
