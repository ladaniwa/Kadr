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
    synchronized List<Call> detach(boolean finalClose){
        if(finalClose)closed=true;
        List<Call> pending=new ArrayList<>(active);
        active.clear();
        return pending;
    }
}
