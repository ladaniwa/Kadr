package app.ladaniwa.kadr;
import org.junit.Test;
import java.util.concurrent.atomic.AtomicBoolean;
import static org.junit.Assert.*;
public final class KadrRemoteNetworkPolicyTest {
    @Test public void revokedWifiLeaseIsTerminalEvenWithoutMeteredPermission() throws Exception {
        AtomicBoolean lease=new AtomicBoolean(true);
        KadrRemoteNetworkPolicy.requireActive(lease::get);
        lease.set(false);
        try{KadrRemoteNetworkPolicy.requireActive(lease::get);fail();}
        catch(KadrRemoteFailure error){assertEquals("closed",error.getMessage());assertFalse(KadrRemoteFailure.mayRetry(error,1));}
    }
    @Test public void onlyExplicitlyUnmeteredNonCellularNetworkIsFree() {
        for (boolean mobile: new boolean[]{false,true})
            for (boolean capability: new boolean[]{false,true})
                for (boolean reportedMetered: new boolean[]{false,true})
                    assertEquals("cellular="+mobile+" notMetered="+capability+" reported="+reportedMetered,
                        mobile || !capability || reportedMetered,
                        KadrRemoteNetworkPolicy.costly(mobile,capability,reportedMetered));
    }
}
