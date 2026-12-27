#include "../App/SessionState.h"
#define CHECK(condition) do { if(!(condition))return __LINE__; } while(0)
#define KADR_COMMAND(name, scope) static const KadrScope op_##name=Scope##scope;
#include "../App/Bridge.def"
#undef KADR_COMMAND
int main(void) {
    CHECK(!kadrStartupExpired(0,0,43999,0,0));
    CHECK(kadrStartupExpired(0,0,45000,0,0));
    CHECK(!kadrStartupExpired(1,1,46000,0,44000));
    CHECK(kadrStartupExpired(1,1,89000,0,44000));
    CHECK(!kadrStartupExpired(1,0,90000,0,44000));
    CHECK(kadrPhase(0,0,0,0)==KadrIdle);
    CHECK(kadrPhase(0,0,0,1)==KadrPreparing);
    CHECK(kadrPhase(0,0,1,0)==KadrBrowsing);
    CHECK(kadrPhase(0,1,0,0)==KadrPlaying);
    CHECK(kadrPhase(1,1,1,1)==KadrClearing);
    CHECK(kadrAccepts(op_ready,KadrIdle));
    CHECK(kadrAccepts(op_ready,KadrClearing));
    CHECK(!kadrAccepts(op_save,KadrClearing));
    CHECK(!kadrAccepts(op_open,KadrClearing));
    CHECK(!kadrAccepts(op_counters,KadrPreparing));
    CHECK(kadrAccepts(op_counters,KadrBrowsing));
    CHECK(kadrAccepts(op_counters,KadrPlaying));
    CHECK(kadrAccepts(op_command,KadrBrowsing));
    CHECK(!kadrAccepts(op_command,KadrPlaying));
    CHECK(!kadrAccepts(op_lock,KadrBrowsing));
    CHECK(kadrAccepts(op_lock,KadrPlaying));
    for(int saved=0;saved<2;saved++){
        CHECK(kadrWriteResult(1,1,saved)==WriteDiscard);
        CHECK(kadrWriteResult(1,0,saved)==WriteDiscard);
        CHECK(kadrWriteResult(0,0,saved)==WriteNext);
    }
    CHECK(kadrWriteResult(0,1,0)==WriteRetryLater);
    CHECK(kadrWriteResult(0,1,1)==WriteComplete);
    return 0;
}
