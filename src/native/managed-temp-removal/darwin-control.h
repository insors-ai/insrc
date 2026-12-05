/* Copyright (c) Procix Software India. Licensed under the MIT License. */

static int control_name(const char *name) {
 return *name && strlen(name) <= 255 && strcmp(name, ".") && strcmp(name, "..")
  && !strchr(name, '/') && !strchr(name, '\\');
}

static int control_parent(struct stat *parent) {
 return fstat(3, parent) == 0 && S_ISDIR(parent->st_mode) && parent->st_uid == getuid() && !(parent->st_mode & 077);
}

static int64_t control_nanos(struct timespec value) {
 return (int64_t)((__int128)value.tv_sec * INT64_C(1000000000) + value.tv_nsec);
}

static int control_time_valid(struct timespec value) {
 __int128 nanos = (__int128)value.tv_sec * INT64_C(1000000000) + value.tv_nsec;
 return value.tv_nsec >= 0 && value.tv_nsec < 1000000000L && nanos >= INT64_MIN && nanos <= INT64_MAX;
}

static int control_member(const struct stat *parent, const struct stat *file, size_t limit) {
 return S_ISREG(file->st_mode) && file->st_uid == getuid() && !(file->st_mode & 077)
  && file->st_dev == parent->st_dev && file->st_nlink == 1 && file->st_size >= 0 && (uint64_t)file->st_size <= limit
  && control_time_valid(file->st_ctimespec) && control_time_valid(file->st_mtimespec);
}

static int control_unchanged(const struct stat *before, const struct stat *after) {
 return before->st_dev == after->st_dev && before->st_ino == after->st_ino
  && before->st_mode == after->st_mode && before->st_uid == after->st_uid && before->st_nlink == after->st_nlink
  && before->st_size == after->st_size && before->st_ctimespec.tv_sec == after->st_ctimespec.tv_sec
  && before->st_ctimespec.tv_nsec == after->st_ctimespec.tv_nsec
  && before->st_mtimespec.tv_sec == after->st_mtimespec.tv_sec && before->st_mtimespec.tv_nsec == after->st_mtimespec.tv_nsec;
}

static int control_read(const char *name, const char *maximum) {
 struct stat parent, before, after, named;
 char *end = NULL;
 unsigned long limit = strtoul(maximum, &end, 10);
 if (!control_name(name) || !*maximum || *end || limit > 8 * 1024 * 1024 || !control_parent(&parent)) return 3;
 int fd = openat(3, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 if (fd < 0) return errno == ENOENT ? puts("ABSENT") < 0 ? 3 : 0 : 3;
 if (fstat(fd, &before) < 0 || !control_member(&parent, &before, limit)) { close(fd); return 3; }
 size_t size = (size_t)before.st_size, position = 0;
 char *contents = malloc(size + 1);
 if (!contents) { close(fd); return 3; }
 while (position < size) {
  ssize_t count = read(fd, contents + position, size - position);
  if (count < 0 && errno == EINTR) continue;
  if (count <= 0) break;
  position += (size_t)count;
 }
 int ok = position == size && fstat(fd, &after) == 0 && control_unchanged(&before, &after)
  && fstatat(3, name, &named, AT_SYMLINK_NOFOLLOW) == 0 && control_unchanged(&before, &named);
 close(fd);
 if (ok) ok = printf("CONTROL %" PRIu64 " %" PRIu64 " %" PRId64 " %" PRId64 " %zu\n",
  (uint64_t)before.st_dev, (uint64_t)before.st_ino, control_nanos(before.st_ctimespec),
  control_nanos(before.st_mtimespec), size) > 0 && fwrite(contents, 1, size, stdout) == size;
 free(contents);
 return ok ? 0 : 3;
}

static int control_unlink(const char *name, const char *device, const char *inode, const char *changed) {
 struct stat parent, before, named;
 uint64_t dev, ino;
 int64_t change;
 char extra;
 if (!control_name(name) || !control_parent(&parent)
  || sscanf(device, "%" SCNu64 "%c", &dev, &extra) != 1 || sscanf(inode, "%" SCNu64 "%c", &ino, &extra) != 1
  || sscanf(changed, "%" SCNd64 "%c", &change, &extra) != 1) return 3;
 int fd = openat(3, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 if (fd < 0) return errno == ENOENT ? 0 : 3;
 int ok = fstat(fd, &before) == 0 && control_member(&parent, &before, 8 * 1024 * 1024)
  && (uint64_t)before.st_dev == dev && (uint64_t)before.st_ino == ino && control_nanos(before.st_ctimespec) == change
  && fstatat(3, name, &named, AT_SYMLINK_NOFOLLOW) == 0 && control_unchanged(&before, &named)
  && unlinkat(3, name, 0) == 0;
 close(fd);
 return ok ? 0 : 3;
}

static int control_publish(const char *name, const char *temporary) {
 struct stat parent, created = {0}, named;
 if (!control_name(name) || !control_name(temporary) || !strcmp(name, temporary) || !control_parent(&parent)) return 3;
 int fd = openat(3, temporary, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
 if (fd < 0) return 3;
 int ok = fstat(fd, &created) == 0 && control_member(&parent, &created, 0);
 char contents[32769];
 size_t size = fread(contents, 1, sizeof(contents), stdin);
 ok = ok && !ferror(stdin) && size < sizeof(contents);
 size_t position = 0;
 while (ok && position < size) {
  ssize_t count = write(fd, contents + position, size - position);
  if (count < 0 && errno == EINTR) continue;
  if (count <= 0) { ok = 0; break; }
  position += (size_t)count;
 }
 ok = ok && fsync(fd) == 0;
 close(fd);
 ok = ok && fstatat(3, temporary, &named, AT_SYMLINK_NOFOLLOW) == 0
  && named.st_dev == created.st_dev && named.st_ino == created.st_ino
  && linkat(3, temporary, 3, name, 0) == 0;
 if (fstatat(3, temporary, &named, AT_SYMLINK_NOFOLLOW) == 0 && named.st_dev == created.st_dev && named.st_ino == created.st_ino) {
  if (unlinkat(3, temporary, 0) < 0) ok = 0;
 }
 return ok && fsync(3) == 0 ? 0 : 3;
}

static int control_queue(void) {
 struct stat parent, child;
 if (!control_parent(&parent) || (mkdirat(3, "sweep-retirement", 0700) < 0 && errno != EEXIST)) return 3;
 int fd = openat(3, "sweep-retirement", O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 int ok = fd >= 0 && fstat(fd, &child) == 0 && S_ISDIR(child.st_mode) && child.st_uid == getuid()
  && !(child.st_mode & 077) && child.st_dev == parent.st_dev && fsync(3) == 0;
 if (fd >= 0) close(fd);
 return ok && printf("DIRECTORY %" PRIu64 " %" PRIu64 "\n", (uint64_t)child.st_dev, (uint64_t)child.st_ino) > 0 ? 0 : 3;
}
