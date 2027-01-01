package app.ladaniwa.kadr;

import java.io.IOException;
import javax.net.ssl.SSLException;

/** Fixed local status codes only. Never propagate the failing URL, headers, reason text or body. */
final class KadrRemoteFailure extends IOException {
    KadrRemoteFailure(String code){super(code);}
    static boolean mayRetry(IOException error,int count){return count<=2 && terminal(error)==null;}
    static KadrRemoteFailure terminal(Throwable error) {
        for(Throwable x=error; x!=null; x=x.getCause()){
            if(x instanceof KadrRemoteFailure) return (KadrRemoteFailure)x;
            if(x instanceof SSLException || x instanceof java.security.cert.CertificateException)return new KadrRemoteFailure("tls");
        }
        return null;
    }
    static IOException clean(IOException ex){
        KadrRemoteFailure failure=terminal(ex);
        return failure!=null ? failure : new IOException("network");
    }
}
