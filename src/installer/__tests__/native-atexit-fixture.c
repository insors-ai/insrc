#include <node_api.h>
#include <stdio.h>
#include <stdlib.h>

static void record_exit(void) {
  const char *marker = getenv("INSRC_FIXTURE_ATEXIT_MARKER");
  if (!marker) return;
  FILE *file = fopen(marker, "w");
  if (file) { fputs("atexit", file); fclose(file); }
}

static napi_value init(napi_env env, napi_value exports) {
  if (atexit(record_exit) != 0) {
    napi_throw_error(env, "atexit-failed", "Could not register the fixture's C exit hook");
    return NULL;
  }
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
