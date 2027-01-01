package app.ladaniwa.kadr;
import org.junit.Test;
import static org.junit.Assert.*;
public final class KadrRemoteNetworkPolicyTest {
    @Test public void onlyExplicitlyUnmeteredNonCellularNetworkIsFree() {
        for (boolean mobile: new boolean[]{false,true})
            for (boolean capability: new boolean[]{false,true})
                for (boolean reportedMetered: new boolean[]{false,true})
                    assertEquals("cellular="+mobile+" notMetered="+capability+" reported="+reportedMetered,
                        mobile || !capability || reportedMetered,
                        KadrRemoteNetworkPolicy.costly(mobile,capability,reportedMetered));
    }
}
