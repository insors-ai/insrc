/* Copyright (c) Procix Software India. Licensed under the MIT License. */

#ifndef STATX_MNT_ID_UNIQUE
#define STATX_MNT_ID_UNIQUE 0x00004000U
#endif

enum { DISCOVERY_PAGE = 4096, DISCOVERY_GENERATION = 320, DISCOVERY_STALE = 22 };
#if defined(__APPLE__)
enum { DISCOVERY_NAME_BYTES = 1023 };
#else
enum { DISCOVERY_NAME_BYTES = 255 };
#endif
enum { DISCOVERY_ENCODED = DISCOVERY_NAME_BYTES * 2 + 1 };

static int directory_generation(int fd, uint64_t device, char out[DISCOVERY_GENERATION], int *seekable) {
 struct stat info;
 if (!same_mount(fd) || fstat(fd, &info) < 0 || !S_ISDIR(info.st_mode)
  || info.st_uid !=
#ifdef __APPLE__
    observation_uid
#else
    getuid()
#endif
  || (info.st_mode & 077) || (uint64_t)info.st_dev != device) return 0;
 uint64_t unique = 0;
#if defined(__APPLE__)
 struct statfs volume;
 if (fstatfs(fd, &volume) < 0) return 0;
 if (!strcmp(volume.f_fstypename, "apfs") && !(volume.f_flags & MNT_IGNORE_OWNERSHIP)) unique = expected_mount;
 if (seekable) *seekable = unique != 0;
#else
 struct statx identity = {0};
 if (statx(fd, "", AT_EMPTY_PATH, STATX_MNT_ID_UNIQUE, &identity) == 0 && (identity.stx_mask & STATX_MNT_ID_UNIQUE))
  unique = identity.stx_mnt_id;
 if (seekable) *seekable = unique != 0 && supported_mount(NULL) != NULL;
#endif
 int size = snprintf(out, DISCOVERY_GENERATION,
  "%" PRIu64 ":%" PRIu64 ":%" PRIu64 ":%" PRIu64 ":%" PRId64 ":%ld:%" PRId64 ":%ld:%" PRIu64 ":%" PRIu64,
  device, (uint64_t)info.st_ino, expected_mount, unique,
  (int64_t)info.st_ctim.tv_sec, info.st_ctim.tv_nsec, (int64_t)info.st_mtim.tv_sec, info.st_mtim.tv_nsec,
  (uint64_t)info.st_size, (uint64_t)info.st_nlink);
 return size >= 0 && size < DISCOVERY_GENERATION;
}

static int discovery_name(const char *name, char encoded[DISCOVERY_ENCODED]) {
 const char hex[] = "0123456789abcdef";
 size_t length = strlen(name);
 if (!length || length > DISCOVERY_NAME_BYTES) return 0;
 for (size_t i = 0; i < length; ++i) {
  unsigned char byte = (unsigned char)name[i];
  encoded[i * 2] = hex[byte >> 4];
  encoded[i * 2 + 1] = hex[byte & 15];
 }
 encoded[length * 2] = 0;
 return 1;
}

#if !defined(__APPLE__)
static struct dirent *next_discovery_entry(DIR *stream) {
 for (;;) {
  errno = 0;
  struct dirent *entry = readdir(stream);
  if (!entry || (strcmp(entry->d_name, ".") && strcmp(entry->d_name, ".."))) return entry;
 }
}
#endif

/* Recovery-record discovery visits mutable control files. Its continuation
 * still requires the same directory and next-name witness, but a change to
 * another record does not invalidate the entire page sequence. */
static void discovery_identity(const char *generation, char out[DISCOVERY_GENERATION]) {
 const char *end = generation;
 for (int i = 0; i < 4; ++i) end = strchr(end, ':') + 1;
 snprintf(out, DISCOVERY_GENERATION, "%.*s0:0:0:0:0:0", (int)(end - generation), generation);
}

#if defined(__APPLE__)
#include "darwin-discovery.h"
#else
static int discover_scope(int argc, char **argv) {
 uint64_t device;
 if (argv[2][0] != '/' || !parse_id(argv[3], &device) || !parse_id(argv[4], &expected_mount)) return 2;
 uint64_t page_size = DISCOVERY_PAGE;
 if (argc == 9 && (!parse_id(argv[8], &page_size) || !page_size || page_size > DISCOVERY_PAGE)) return 2;
 int fd = open(argv[2], O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY);
 char generation[DISCOVERY_GENERATION], checked[DISCOVERY_GENERATION];
 char continuation[DISCOVERY_GENERATION];
 int retirement = !strcmp(argv[1], "retirement-page") || !strcmp(argv[1], "root-identity");
 int seekable = 0;
 if (fd < 0) return 4;
 if (!directory_generation(fd, device, generation, argc == 5 ? NULL : &seekable)) { close(fd); return 4; }
 if (retirement) discovery_identity(generation, continuation);
 else strcpy(continuation, generation);
 if (argc == 5) {
  int ok = still_named(fd, -1, argv[2]);
  close(fd);
  return ok && puts(continuation) >= 0 ? 0 : 4;
 }
 DIR *stream = fdopendir(fd);
 if (!stream) { close(fd); return 4; }
 char encoded[DISCOVERY_ENCODED];
 struct dirent *entry;
 if (strcmp(argv[5], "-")) {
  uint64_t position;
  if (!seekable || strcmp(argv[5], continuation) || !parse_id(argv[6], &position) || !position || position > LONG_MAX) {
   closedir(stream);
   return DISCOVERY_STALE;
  }
  seekdir(stream, (long)position);
  entry = next_discovery_entry(stream);
  if (!entry || !discovery_name(entry->d_name, encoded) || strcmp(encoded, argv[7])) {
   closedir(stream);
   return DISCOVERY_STALE;
  }
 } else entry = next_discovery_entry(stream);

 int ok = puts(continuation) >= 0;
 long position = 0;
 for (uint64_t count = 0; ok && entry && count < page_size; ++count) {
  ok = discovery_name(entry->d_name, encoded) && puts(encoded) >= 0;
  if (seekable && count == page_size - 1) position = telldir(stream);
  entry = next_discovery_entry(stream);
 }
 ok = ok && (entry || errno == 0);
 ok = ok && directory_generation(fd, device, checked, NULL) && !strcmp(generation, checked) && still_named(fd, -1, argv[2]);
 if (ok) {
  if (!entry) ok = puts("END") >= 0;
  else if (!seekable) ok = puts("LIMIT") >= 0;
  else ok = position > 0 && discovery_name(entry->d_name, encoded) && printf("NEXT %ld %s\n", position, encoded) > 0;
 }
 closedir(stream);
 return ok ? 0 : 4;
}
#endif
