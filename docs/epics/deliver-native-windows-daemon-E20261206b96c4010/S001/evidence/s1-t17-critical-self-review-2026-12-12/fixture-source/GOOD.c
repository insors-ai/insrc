#include <node_api.h>
#include <stdio.h>
napi_value init(napi_env env,napi_value exports){FILE* f=fopen("/home/subho/work/dev/insors/insrc/.insrc/tmp/worktrees/wsl-s1/.insrc/tmp/test-harness/runs/60e1d437-d848-428a-97ea-22323272195c/review-fixtures/case/initializer.txt","w");if(f){fputs("GOOD",f);fclose(f);}napi_value x;napi_create_int32(env,42,&x);napi_set_named_property(env,exports,"value",x);return exports;}
NAPI_MODULE(NODE_GYP_MODULE_NAME,init)
