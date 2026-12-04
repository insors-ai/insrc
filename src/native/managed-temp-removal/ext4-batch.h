/* Copyright (c) Procix Software India. Licensed under the MIT License. */

enum { BATCH_LIMIT = 128 };
struct batch_entry { char name[MAX_REL]; struct stat identity; };
struct batch_page { size_t length; struct batch_entry entries[BATCH_LIMIT]; };

/* Select a postorder prefix. Directories enter the page only if all their
 * current children were visited. A sealed tree can restart at its first leaf
 * after every acknowledged page without depending on readdir cookies. */
static int select_batch(int parent, const char *name, const char *relative, unsigned depth, struct batch_page *page) {
 if (depth > MAX_DEPTH || page->length >= BATCH_LIMIT) return 0;
 int fd = open_beneath(parent, name, O_PATH);
 struct stat info;
 if (fd < 0) return 0;
 int ok = same_mount(fd) && fstat(fd, &info) == 0
  && (S_ISDIR(info.st_mode) || (S_ISREG(info.st_mode) && info.st_nlink == 1));
 close(fd);
 if (!ok) return 0;
 if (S_ISDIR(info.st_mode)) {
  fd = open_beneath(parent, name, O_RDONLY | O_DIRECTORY);
  if (fd < 0) return 0;
  DIR *directory = fdopendir(fd);
  if (!directory) { close(fd); return 0; }
  while (page->length < BATCH_LIMIT) {
   errno = 0;
   struct dirent *child = readdir(directory);
   if (!child) { ok = errno == 0; break; }
   if (!strcmp(child->d_name, ".") || !strcmp(child->d_name, "..")) continue;
   char path[MAX_REL];
   int size = snprintf(path, sizeof(path), "%s/%s", relative, child->d_name);
   if (size < 0 || size >= MAX_REL || !select_batch(fd, child->d_name, path, depth + 1, page)) {
    ok = 0;
    break;
   }
  }
  closedir(directory);
 }
 if (ok && page->length < BATCH_LIMIT) {
  struct batch_entry *item = &page->entries[page->length++];
  strcpy(item->name, relative);
  item->identity = info;
 }
 return ok;
}

static int unlink_batch_entry(int root, const struct batch_entry *item) {
 char path[MAX_REL];
 strcpy(path, item->name);
 char *name = strrchr(path, '/');
 int parent = root;
 if (name) {
  *name++ = 0;
  parent = open_beneath(root, path, O_RDONLY | O_DIRECTORY);
  if (parent < 0) return 0;
 } else name = path;
 int fd = open_beneath(parent, name, O_PATH);
 struct stat info, named;
 int directory = S_ISDIR(item->identity.st_mode);
 int ok = fd >= 0 && same_mount(fd) && fstat(fd, &info) == 0
  && info.st_dev == item->identity.st_dev && info.st_ino == item->identity.st_ino
  && info.st_mode == item->identity.st_mode
  && (directory || (info.st_nlink == 1 && nanos(info.st_ctim) == nanos(item->identity.st_ctim)))
  && fstatat(parent, name, &named, AT_SYMLINK_NOFOLLOW) == 0
  && named.st_dev == info.st_dev && named.st_ino == info.st_ino
  && mutation_permitted() && unlinkat(parent, name, directory ? AT_REMOVEDIR : 0) == 0;
 if (fd >= 0) close(fd);
 if (parent != root) close(parent);
 return ok;
}

static int batch_private_control(const char *state) {
 int fd = open(state, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
 struct stat info;
 if (fd >= 0 && fstat(fd, &info) == 0 && info.st_uid == getuid() && !(info.st_mode & 077)) return fd;
 if (fd >= 0) close(fd);
 return -1;
}

static int read_batch_record(int control, const char *name, char *data, size_t capacity) {
 int fd = openat(control, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 if (fd < 0) return errno == ENOENT ? 0 : -1;
 struct stat info;
 ssize_t size = -1;
 if (fstat(fd, &info) == 0 && S_ISREG(info.st_mode) && info.st_uid == getuid()
  && !(info.st_mode & 077) && info.st_nlink == 1 && info.st_size > 0 && (uint64_t)info.st_size < capacity) {
  size = read(fd, data, capacity - 1);
  if (size != info.st_size || (size >= 0 && memchr(data, 0, (size_t)size))) size = -1;
 }
 close(fd);
 if (size < 0) return -1;
 data[size] = 0;
 return 1;
}

/* Publish intent or completion as an atomic, directory-synced transition.
 * An INTENT left by an interrupted actor always requires reconciliation. */
static int write_batch_record(int control, const char *name, const char *header, const struct batch_page *page) {
 char temp[64];
 snprintf(temp, sizeof(temp), ".batch-%ld.tmp", (long)getpid());
 int fd = openat(control, temp, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
 if (fd < 0) return 0;
 int ok = dprintf(fd, "%s", header) > 0;
 for (size_t i = 0; ok && page && i < page->length; ++i) {
  const struct batch_entry *item = &page->entries[i];
  const char hex[] = "0123456789abcdef";
  char encoded[MAX_REL * 2];
  size_t length = 0;
  for (const unsigned char *part = (const unsigned char *)item->name; *part; ++part) {
   encoded[length++] = hex[*part >> 4];
   encoded[length++] = hex[*part & 15];
  }
  encoded[length] = 0;
  ok = dprintf(fd, "%" PRIu64 " %" PRIu64 " %" PRId64 " %u %s\n",
   (uint64_t)item->identity.st_dev, (uint64_t)item->identity.st_ino,
   (int64_t)nanos(item->identity.st_ctim), (unsigned)item->identity.st_mode, encoded) > 0;
 }
 ok = ok && fsync(fd) == 0;
 if (close(fd) < 0) ok = 0;
 if (ok) ok = renameat(control, temp, control, name) == 0 && fsync(control) == 0;
 if (!ok) unlinkat(control, temp, 0);
 return ok;
}

static int verified_batch_target(int root, const char *name, uint64_t inode, const int64_t *change) {
 int fd = open_beneath(root, name, O_PATH | O_DIRECTORY);
 struct stat info;
 int ok = fd >= 0 && same_mount(fd) && fstat(fd, &info) == 0 && (uint64_t)info.st_ino == inode
  && (!change || nanos(info.st_ctim) == *change);
 if (fd >= 0) close(fd);
 return ok;
}

static int run_registered_batch(int root, const char *state, const char *checkpoint, const char *target,
 const char *quarantine, const char *receipt, const char *digest, uint64_t inode, int64_t change) {
 if (!mutation_permitted()) return MUTATION_DISABLED;
 int control = batch_private_control(state);
 if (control < 0) return MUTATION_DISABLED;
 char saved[192], ready[96], intent[128], published[96];
 snprintf(ready, sizeof(ready), "READY %s\n", digest);
 snprintf(published, sizeof(published), "REMOVED %s\n", digest);
 const char *receipt_name = strrchr(receipt, '/') + 1;
 int published_state = read_batch_record(control, receipt_name, saved, sizeof(saved));
 if (published_state != 0)
  return published_state == 1 && !strcmp(saved, published) && absent(root, target) && absent(root, quarantine) ? 0 : 4;

 int phase = read_batch_record(control, checkpoint, saved, sizeof(saved));
 if (phase == 0) {
  if (!verified_batch_target(root, target, inode, &change) || !absent(root, quarantine)) return BATCH_REFUSED;
  snprintf(intent, sizeof(intent), "INTENT stage %s\n", digest);
  if (!write_batch_record(control, checkpoint, intent, NULL)
   || !mutation_permitted() || syscall(SYS_renameat2, root, target, root, quarantine, RENAME_NOREPLACE) < 0
   || fsync(root) < 0 || !write_batch_record(control, checkpoint, ready, NULL)) return 4;
 } else if (phase != 1 || strcmp(saved, ready)) return 4;

 if (!absent(root, target) || !verified_batch_target(root, quarantine, inode, NULL)) return 4;
 struct batch_page *page = calloc(1, sizeof(*page));
 if (!page) return 3;
 snprintf(intent, sizeof(intent), "INTENT unlink %s\n", digest);
 if (!select_batch(root, quarantine, quarantine, 0, page) || !page->length
  || !write_batch_record(control, checkpoint, intent, page)) { free(page); return 4; }
 int ok = 1;
 for (size_t i = 0; ok && i < page->length; ++i) ok = unlink_batch_entry(root, &page->entries[i]);
 int final = !strcmp(page->entries[page->length - 1].name, quarantine);
 free(page);
 if (!ok || syncfs(root) < 0 || !mutation_permitted() || !absent(root, target)) return 4;
 if (final) return absent(root, quarantine) && publish_receipt(receipt, digest) ? 0 : 5;
 if (!verified_batch_target(root, quarantine, inode, NULL) || !write_batch_record(control, checkpoint, ready, NULL)) return 4;
 return BATCH_PENDING;
}
