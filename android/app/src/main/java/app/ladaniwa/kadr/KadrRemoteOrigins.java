package app.ladaniwa.kadr;

import java.net.URI;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import okhttp3.MediaType;

/** Immutable exact-origin authority for one explicitly selected, clear media session. */
final class KadrRemoteOrigins {
    private static final int MAX_ORIGINS=4;
    private final Set<String> origins;

    // Retained only for an explicitly typed extensionless root; never exported or logged.
    private final KadrRemoteUrls.Source typedRoot;

    private KadrRemoteOrigins(Set<String> values,KadrRemoteUrls.Source source){
        origins=Collections.unmodifiableSet(new HashSet<>(values));
        typedRoot=source!=null && source.extensionless?source:null;
    }

    static KadrRemoteOrigins single(String page){
        String origin=KadrRemoteUrls.origin(page);
        if(origin==null)throw new IllegalArgumentException("unsupported_source");
        return new KadrRemoteOrigins(Collections.singleton(origin),null);
    }

    static KadrRemoteOrigins approved(String page,String media,Set<String> supplied){
        return approved(page,media,null,supplied);
    }

    static KadrRemoteOrigins approved(String page,String media,String hint,Set<String> supplied){
        return approved(page,KadrRemoteUrls.source(media,hint),supplied);
    }

    static KadrRemoteOrigins approved(String page,KadrRemoteUrls.Source source,Set<String> supplied){
        String pageOrigin=KadrRemoteUrls.origin(page);
        if(pageOrigin==null || source==null ||
                supplied==null || supplied.isEmpty() || supplied.size()>MAX_ORIGINS)
            throw new IllegalArgumentException("unsupported_source");
        Set<String> exact=new HashSet<>();
        for(String value:supplied){
            if(value==null || !value.equals(KadrRemoteUrls.origin(value)))throw new IllegalArgumentException("unsupported_source");
            exact.add(value);
            if(exact.size()>MAX_ORIGINS)throw new IllegalArgumentException("unsupported_source");
        }
        if(!exact.contains(pageOrigin) || !exact.contains(KadrRemoteUrls.origin(source.uri.toASCIIString())))throw new IllegalArgumentException("unsupported_source");
        return new KadrRemoteOrigins(exact,source);
    }

    void checkContentType(URI requested,List<String> types)throws KadrRemoteFailure {
        if(typedRoot==null || !typedRoot.uri.getHost().equalsIgnoreCase(requested.getHost()) ||
                !typedRoot.uri.getRawPath().equals(requested.getRawPath()))return;
        // Do not treat missing metadata, an HTML challenge, or conflicting headers as video.
        String raw=types.size()==1?types.get(0):null;
        MediaType parsed=raw!=null && raw.length()<=256?MediaType.parse(raw):null;
        if(parsed==null || !typedRoot.mime.equals(KadrRemoteUrls.canonicalMime(parsed.type()+"/"+parsed.subtype())))
            throw new KadrRemoteFailure("unsupported_type");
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
