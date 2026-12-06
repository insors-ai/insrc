/* Copyright (c) Procix Software India. Licensed under the MIT License. */

/* Darwin telldir values index a stream-local libc table. Track the kernel
 * readdir buffer base and a bounded entry index instead. getattrlistbulk keeps
 * a separate per-open offset and cannot restore a nonzero lseek position.
 * Generation and next-name checks reject changed or nonportable continuations. */
struct apfs_listing {
 DIR *stream;
 int failed, first;
 uint64_t skip, mark_base, mark_index;
 char name[DISCOVERY_NAME_BYTES + 1];
};

static const char *apfs_listing_next(struct apfs_listing *listing) {
 for (;;) {
  int fd = dirfd(listing->stream);
  off_t before = lseek(fd, 0, SEEK_CUR);
  errno = 0;
  struct dirent *entry = before < 0 ? NULL : readdir(listing->stream);
  if (!entry) { listing->failed = before < 0 || errno != 0 || listing->skip != 0; return NULL; }
  off_t after = lseek(fd, 0, SEEK_CUR);
  if (after < 0) { listing->failed = 1; return NULL; }
  if (listing->first || after != before) {
   listing->mark_base = (uint64_t)before;
   listing->mark_index = 0;
   listing->first = 0;
  } else if (++listing->mark_index >= 4096) { listing->failed = 1; return NULL; }
  if (listing->skip) { --listing->skip; continue; }
  if (!strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..")) continue;
  size_t length = strlen(entry->d_name);
  if (!length || length > DISCOVERY_NAME_BYTES) { listing->failed = 1; return NULL; }
  memcpy(listing->name, entry->d_name, length + 1);
  return listing->name;
 }
}

static int discover_scope(int argc, char **argv) {
 uint64_t device, page_size = DISCOVERY_PAGE;
 if (argv[2][0] != '/' || !parse_id(argv[3], &device) || !parse_id(argv[4], &expected_mount)) return 2;
 if (argc == 9 && (!parse_id(argv[8], &page_size) || !page_size || page_size > DISCOVERY_PAGE)) return 2;
 int fd = open(argv[2], O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_DIRECTORY);
 char generation[DISCOVERY_GENERATION], checked[DISCOVERY_GENERATION], continuation[DISCOVERY_GENERATION];
 int retirement = !strcmp(argv[1], "retirement-page") || !strcmp(argv[1], "root-identity");
 int seekable = 0;
 if (fd < 0) return 4;
 if (!directory_generation(fd, device, generation, &seekable)) { close(fd); return 4; }
 if (retirement) discovery_identity(generation, continuation);
 else strcpy(continuation, generation);
 if (argc == 5) {
  int ok = still_named(fd, -1, argv[2]);
  close(fd);
  return ok && puts(continuation) >= 0 ? 0 : 4;
 }
 struct apfs_listing *listing = calloc(1, sizeof(*listing));
 if (!listing) { close(fd); return 3; }
 listing->first = 1;
 int resumed = strcmp(argv[5], "-") != 0;
 if (resumed) {
  uint64_t base, index;
  char extra;
  if (!seekable || strcmp(argv[5], continuation)
   || sscanf(argv[6], "apfs:%" SCNu64 ":%" SCNu64 "%c", &base, &index, &extra) != 2
   || base > INT64_MAX || index >= 4096 || lseek(fd, (off_t)base, SEEK_SET) != (off_t)base) {
   free(listing); close(fd); return DISCOVERY_STALE;
  }
  listing->skip = index;
 }
 listing->stream = fdopendir(fd);
 if (!listing->stream) { free(listing); close(fd); return 4; }
 const char *entry = apfs_listing_next(listing);
 char encoded[DISCOVERY_ENCODED];
 if (resumed && (!entry || !discovery_name(entry, encoded) || strcmp(encoded, argv[7]))) {
  closedir(listing->stream); free(listing); return DISCOVERY_STALE;
 }
 int ok = puts(continuation) >= 0;
 for (uint64_t count = 0; ok && entry && count < page_size; ++count) {
  ok = discovery_name(entry, encoded) && puts(encoded) >= 0;
  entry = apfs_listing_next(listing);
 }
 ok = ok && !listing->failed && directory_generation(fd, device, checked, NULL)
  && !strcmp(generation, checked) && still_named(fd, -1, argv[2]);
 if (ok) {
  if (!entry) ok = puts("END") >= 0;
  else if (!seekable) ok = puts("LIMIT") >= 0;
  else ok = discovery_name(entry, encoded) && printf("NEXT apfs:%" PRIu64 ":%" PRIu64 " %s\n",
   listing->mark_base, listing->mark_index, encoded) > 0;
 }
 closedir(listing->stream);
 free(listing);
 return ok ? 0 : 4;
}
