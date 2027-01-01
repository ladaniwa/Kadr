package app.ladaniwa.kadr;

/** Treat every cellular path as costly, even when Android reports NOT_METERED. */
final class KadrRemoteNetworkPolicy {
    private KadrRemoteNetworkPolicy() {}
    static boolean costly(boolean cellular,boolean hasNotMetered,boolean reportedMetered) {
        return cellular || !hasNotMetered || reportedMetered;
    }
}
