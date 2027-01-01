package app.ladaniwa.kadr;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import okhttp3.Call;

/** OkHttp's dispatcher forgets a call after delivering headers; hold it until the body is closed. */
final class KadrRemoteCalls {
    private final Set<Call> active=new HashSet<>();
    private boolean closed;
    Call track(Call call){
        synchronized(this){
            if(!closed){active.add(call);return call;}
        }
        call.cancel();
        return call;
    }
    synchronized void forget(Call call){active.remove(call);}
    void cancelAll(){cancel(false);}
    void close(){cancel(true);}
    private void cancel(boolean finalClose){
        List<Call> pending;
        synchronized(this){
            if(finalClose)closed=true;
            pending=new ArrayList<>(active);
            active.clear();
        }
        // Do not hold the registry monitor while invoking transport code.
        for(Call call:pending)call.cancel();
    }
}
