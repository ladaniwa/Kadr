package app.ladaniwa.kadr;

import java.net.URI;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Immutable exact-origin authority for one explicitly selected, clear media session. */
final class KadrRemoteOrigins {
    private static final int MAX_ORIGINS=4;
    private final Set<String> origins;

    private KadrRemoteOrigins(Set<String> values){origins=Collections.unmodifiableSet(new HashSet<>(values));}

    static KadrRemoteOrigins single(String page){
        String origin=KadrRemoteUrls.origin(page);
        if(origin==null)throw new IllegalArgumentException("unsupported_source");
        return new KadrRemoteOrigins(Collections.singleton(origin));
    }

    static KadrRemoteOrigins approved(String page,String media,Set<String> supplied){
        String pageOrigin=KadrRemoteUrls.origin(page), mediaOrigin=KadrRemoteUrls.origin(media);
        if(pageOrigin==null || mediaOrigin==null || KadrRemoteUrls.mediaCandidate(media)==null ||
                supplied==null || supplied.isEmpty() || supplied.size()>MAX_ORIGINS)
            throw new IllegalArgumentException("unsupported_source");
        Set<String> exact=new HashSet<>();
        for(String value:supplied){
            if(value==null || !value.equals(KadrRemoteUrls.origin(value)))throw new IllegalArgumentException("unsupported_source");
            exact.add(value);
            if(exact.size()>MAX_ORIGINS)throw new IllegalArgumentException("unsupported_source");
        }
        if(!exact.contains(pageOrigin) || !exact.contains(mediaOrigin))throw new IllegalArgumentException("unsupported_source");
        return new KadrRemoteOrigins(exact);
    }

    boolean permitsHost(String host){
        return host!=null && origins.contains("https://"+host.toLowerCase(Locale.ROOT));
    }

    URI requireResource(String raw)throws KadrRemoteFailure {
        URI uri=KadrRemoteUrls.page(raw);
        if(uri==null)throw new KadrRemoteFailure("source");
        if(!permitsHost(uri.getHost()))throw new KadrRemoteFailure("origin_consent_required");
        return uri;
    }
}
