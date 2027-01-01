package app.ladaniwa.kadr;

import java.util.function.BooleanSupplier;

/** Treat every cellular path as costly, even when Android reports NOT_METERED. */
final class KadrRemoteNetworkPolicy {
    private KadrRemoteNetworkPolicy() {}
    static void requireActive(BooleanSupplier leaseActive)throws KadrRemoteFailure {
        boolean active;
        try{active=leaseActive.getAsBoolean();}catch(RuntimeException denied){active=false;}
        if(!active)throw new KadrRemoteFailure("closed");
    }
    static boolean costly(boolean cellular,boolean hasNotMetered,boolean reportedMetered) {
        return cellular || !hasNotMetered || reportedMetered;
    }
}
