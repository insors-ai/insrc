/* Copyright (c) Procix Software India. Licensed under the MIT License. */

#include <CoreFoundation/CoreFoundation.h>
#include <CommonCrypto/CommonDigest.h>
#include <mach-o/dyld.h>
#include <sys/sysctl.h>
#include <sys/utsname.h>
#include <pwd.h>
#include <grp.h>

/* Qualification is deliberately an exact deployment, not all Darwin hosts.
 * Root provisions a fresh private sparse image and a copy of this helper under
 * APFS_STATE, then publishes the recorded qualification for that exact pair.
 * A rebuild, missing record, different OS or ordinary user's image cannot opt in. */
#define APFS_DEPLOYMENT_PROFILE "macos-24H241-x86_64-apfs-v1"

static int apfs_qualified_host(void) {
 struct utsname host;
 char build[64];
 size_t length = sizeof(build);
 int known = uname(&host) == 0 && !strcmp(host.sysname, "Darwin") && !strcmp(host.machine, "x86_64")
  && !strcmp(host.release, "24.6.0") && sysctlbyname("kern.osversion", build, &length, NULL, 0) == 0
  && length > 0 && length <= sizeof(build) && build[length - 1] == 0 && !strcmp(build, "24H241");
 if (!known) return 0;
 int translated = 0;
 length = sizeof(translated);
 if (sysctlbyname("sysctl.proc_translated", &translated, &length, NULL, 0) < 0) return errno == ENOENT;
 return length == sizeof(translated) && translated == 0;
}

static int apfs_deployment_user(const struct apfs_scope *scope) {
 /* An operator-group writer could retain a raw disk handle before the root
  * provisioner restricts its device nodes. That deployment is not qualified. */
 struct passwd *user = getpwuid(scope->uid);
 struct group *operators = getgrnam("operator");
 int groups[128];
 int count = 128;
 if (!user || !operators || scope->gid > INT_MAX || operators->gr_gid > INT_MAX || user->pw_gid != scope->gid) return 0;
 int operator_gid = (int)operators->gr_gid;
 if (getgrouplist(user->pw_name, (int)scope->gid, groups, &count) < 0
  || count < 1 || count > 128) return 0;
 for (int i = 0; i < count; ++i) if (groups[i] == operator_gid) return 0;
 return 1;
}

static int apfs_deployment_node(const char *path) {
 if (strncmp(path, "/dev/disk", 9)) return 0;
 const char *next = path + 9;
 size_t digits = strspn(next, "0123456789");
 if (!digits) return 0;
 next += digits;
 if (*next == 's') { ++next; digits = strspn(next, "0123456789"); if (!digits) return 0; next += digits; }
 if (*next) return 0;
 struct stat block, raw;
 char raw_path[MAX_REL];
 snprintf(raw_path, sizeof(raw_path), "/dev/r%s", path + 5);
 return lstat(path, &block) == 0 && S_ISBLK(block.st_mode) && block.st_uid == 0 && !(block.st_mode & 077)
  && lstat(raw_path, &raw) == 0 && S_ISCHR(raw.st_mode) && raw.st_uid == 0 && !(raw.st_mode & 077);
}

/* Read only the bounded system image catalog. No shell, ambient utilities or
 * caller-provided arguments run with the broker's root authority. */
static CFPropertyListRef apfs_image_catalog(void) {
 int output[2];
 if (pipe(output) < 0) return NULL;
 fcntl(output[0], F_SETFD, FD_CLOEXEC); fcntl(output[1], F_SETFD, FD_CLOEXEC);
 pid_t child = fork();
 if (child == 0) {
  char *const args[] = { "/usr/bin/hdiutil", "info", "-plist", NULL };
  char *const env[] = { "PATH=/usr/bin:/bin:/usr/sbin:/sbin", "LC_ALL=C", NULL };
  int null = open("/dev/null", O_RDWR);
  if (null < 0 || dup2(null, 0) < 0 || dup2(output[1], 1) < 0 || dup2(null, 2) < 0) _exit(127);
  close(output[0]); close(output[1]); if (null > 2) close(null);
  execve(args[0], args, env); _exit(127);
 }
 close(output[1]);
 if (child < 0) { close(output[0]); return NULL; }
 enum { LIMIT = 1024 * 1024 };
 unsigned char *data = malloc(LIMIT);
 size_t size = 0;
 int ok = data != NULL, ended = 0, status = 0;
 int64_t deadline = apfs_millis() + 5000;
 while (ok && !ended) {
  int64_t now = apfs_millis();
  struct pollfd event = { .fd = output[0], .events = POLLIN };
  if (now < 0 || now >= deadline || poll(&event, 1, (int)(deadline - now)) <= 0 || size == LIMIT) { ok = 0; break; }
  ssize_t got = read(output[0], data + size, LIMIT - size);
  if (got < 0 && errno == EINTR) continue;
  if (got < 0) ok = 0;
  else if (!got) ended = 1;
  else size += (size_t)got;
 }
 close(output[0]);
 int waited = 0;
 while (ok && !waited) {
  pid_t done = waitpid(child, &status, WNOHANG);
  if (done == child) { waited = 1; break; }
  int64_t now = apfs_millis();
  if ((done < 0 && errno != EINTR) || now < 0 || now >= deadline) { ok = 0; break; }
  poll(NULL, 0, 10);
 }
 if (!waited) { kill(child, SIGKILL); while (waitpid(child, &status, 0) < 0 && errno == EINTR) {} }
 ok = ok && waited && WIFEXITED(status) && !WEXITSTATUS(status) && size;
 CFDataRef bytes = ok ? CFDataCreate(kCFAllocatorDefault, data, (CFIndex)size) : NULL;
 CFPropertyListRef catalog = bytes ? CFPropertyListCreateWithData(kCFAllocatorDefault, bytes, kCFPropertyListImmutable, NULL, NULL) : NULL;
 if (bytes) CFRelease(bytes);
 free(data);
 return catalog;
}

static CFTypeRef apfs_property(CFTypeRef object, CFStringRef key, CFTypeID type) {
 if (!object || CFGetTypeID(object) != CFDictionaryGetTypeID()) return NULL;
 CFTypeRef value = CFDictionaryGetValue(object, key);
 return value && CFGetTypeID(value) == type ? value : NULL;
}

static int apfs_cf_string(CFTypeRef value, const char *text) {
 CFStringRef expected = CFStringCreateWithCString(kCFAllocatorDefault, text, kCFStringEncodingUTF8);
 int equal = expected && value && CFGetTypeID(value) == CFStringGetTypeID() && CFEqual(value, expected);
 if (expected) CFRelease(expected);
 return equal;
}

static int apfs_private_image(const struct apfs_scope *scope, const char *image) {
 CFPropertyListRef catalog = apfs_image_catalog();
 CFArrayRef images = apfs_property(catalog, CFSTR("images"), CFArrayGetTypeID());
 int matching = 0, valid = images && CFArrayGetCount(images) <= 128;
 for (CFIndex i = 0; valid && i < CFArrayGetCount(images); ++i) {
  CFTypeRef entry = CFArrayGetValueAtIndex(images, i);
  if (!apfs_cf_string(apfs_property(entry, CFSTR("image-path"), CFStringGetTypeID()), image)) continue;
  ++matching;
  CFNumberRef owner = apfs_property(entry, CFSTR("owner-uid"), CFNumberGetTypeID());
  int64_t uid = -1;
  CFArrayRef entities = apfs_property(entry, CFSTR("system-entities"), CFArrayGetTypeID());
  valid = owner && CFNumberGetValue(owner, kCFNumberSInt64Type, &uid) && uid == 0
   && entities && CFArrayGetCount(entities) > 0 && CFArrayGetCount(entities) <= 128;
  int found = 0;
  for (CFIndex n = 0; valid && n < CFArrayGetCount(entities); ++n) {
   CFTypeRef entity = CFArrayGetValueAtIndex(entities, n);
   CFStringRef device = apfs_property(entity, CFSTR("dev-entry"), CFStringGetTypeID());
   char path[MAX_REL];
   valid = device && CFStringGetCString(device, path, sizeof(path), kCFStringEncodingUTF8) && apfs_deployment_node(path);
   if (valid && !strcmp(path, scope->source)) ++found;
  }
  valid = valid && found == 1;
 }
 if (catalog) CFRelease(catalog);
 return valid && matching == 1;
}

static int apfs_helper_digest(const struct apfs_scope *scope, char digest[65]) {
 char path[MAX_REL], canonical[MAX_REL], expected[MAX_REL];
 uint32_t length = sizeof(path);
 snprintf(expected, sizeof(expected), APFS_STATE "/%u-%s.broker", (unsigned)scope->uid, scope->key);
 if (_NSGetExecutablePath(path, &length) != 0 || !realpath(path, canonical) || strcmp(expected, canonical)) return 0;
 int fd = open(canonical, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
 struct stat before, after;
 int ok = fd >= 0 && fstat(fd, &before) == 0 && S_ISREG(before.st_mode) && before.st_uid == 0
  && before.st_nlink == 1 && (before.st_mode & 0777) == 0555 && before.st_size > 0 && before.st_size <= 64 * 1024 * 1024;
 CC_SHA256_CTX context;
 unsigned char hash[CC_SHA256_DIGEST_LENGTH], buffer[16384];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
 if (ok) ok = CC_SHA256_Init(&context) == 1;
 while (ok) {
  ssize_t got = read(fd, buffer, sizeof(buffer));
  if (got < 0 && errno == EINTR) continue;
  if (got < 0) ok = 0;
  else if (!got) break;
  else ok = CC_SHA256_Update(&context, buffer, (CC_LONG)got) == 1;
 }
 if (ok) ok = CC_SHA256_Final(hash, &context) == 1;
#pragma clang diagnostic pop
 ok = ok && fstat(fd, &after) == 0 && control_unchanged(&before, &after);
 if (fd >= 0) close(fd);
 for (size_t i = 0; ok && i < sizeof(hash); ++i) snprintf(digest + 2*i, 3, "%02x", hash[i]);
 return ok;
}

static int apfs_deployment_live(const struct apfs_scope *scope) {
 if (INSRC_MANAGED_TEMP_APFS_FIXTURE) return 1;
 if (!scope->qualified || !apfs_qualified_host() || scope->deployment_image < 0) return 0;
 char image[128], record[128], contents[256], expected[256], digest[65];
 snprintf(image, sizeof(image), "%u-%s.sparseimage", (unsigned)scope->uid, scope->key);
 snprintf(record, sizeof(record), "%u-%s.deployment", (unsigned)scope->uid, scope->key);
 struct stat held, named;
 if (fstat(scope->deployment_image, &held) < 0 || fstatat(scope->durable, image, &named, AT_SYMLINK_NOFOLLOW) < 0
  || !S_ISREG(named.st_mode) || named.st_uid != 0 || (named.st_mode & 0777) != 0600 || named.st_nlink != 1
  || held.st_dev != named.st_dev || held.st_ino != named.st_ino || !apfs_helper_digest(scope, digest)) return 0;
 snprintf(expected, sizeof(expected), "APFSDEPLOY1 %s %s %" PRIu64 " %s\n", APFS_DEPLOYMENT_PROFILE, scope->uuid, (uint64_t)held.st_ino, digest);
 return apfs_root_record(scope->durable, record, contents, sizeof(contents)) == 1 && !strcmp(contents, expected);
}

static int apfs_admit_deployment(struct apfs_scope *scope) {
 if (!apfs_qualified_host() || !apfs_deployment_user(scope)) return 0;
 char name[128], path[MAX_REL];
 snprintf(name, sizeof(name), "%u-%s.sparseimage", (unsigned)scope->uid, scope->key);
 snprintf(path, sizeof(path), APFS_STATE "/%s", name);
 scope->deployment_image = openat(scope->durable, name, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
 scope->qualified = 1;
 return apfs_deployment_live(scope) && apfs_private_image(scope, path);
}

#undef APFS_DEPLOYMENT_PROFILE
