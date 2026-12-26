// Both endpoints use Bridge.def. Payload validation stays with the native handler.
typedef enum {
    KadrUnknown,
#define KADR_COMMAND(name, scope) KadrOp_##name,
#include "Bridge.def"
#undef KADR_COMMAND
} KadrCommand;

#include "SessionState.h"

static KadrCommand panelCommand(NSString *op, KadrPhase phase) {
#define KADR_COMMAND(name, scope) if (kadrAccepts(Scope##scope,phase) && [op isEqualToString:@#name]) return KadrOp_##name;
#include "Bridge.def"
#undef KADR_COMMAND
    return KadrUnknown;
}
