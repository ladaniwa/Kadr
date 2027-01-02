package app.ladaniwa.kadr;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import okhttp3.Interceptor;
import okhttp3.Request;
import okhttp3.Response;

/** Application interceptor runs before the first byte of an HTTP request. No caller metadata escapes. */
final class KadrRemoteBoundary implements Interceptor {
    interface Check { void run() throws IOException; }
    private static final Pattern RANGE=Pattern.compile("bytes=([0-9]{1,19})-([0-9]{0,19})");
    private final KadrRemoteOrigins origins;
    private final Check permitted;
    KadrRemoteBoundary(String origin,Check permitted){this(KadrRemoteOrigins.single(origin),permitted);}
    KadrRemoteBoundary(KadrRemoteOrigins origins,Check permitted){this.origins=origins;this.permitted=permitted;}

    @Override public Response intercept(Chain chain) throws IOException {
        Request input=chain.request();
        permitted.run();
        URI requested=origins.requireResource(input.url().toString());
        if(!"GET".equals(input.method()) || input.body()!=null)throw new KadrRemoteFailure("source");
        Request.Builder clean=new Request.Builder().url(input.url()).get().header("Accept-Encoding","identity").header("User-Agent","Kadr");
        String range=input.header("Range");
        long start=0, maxEnd=Long.MAX_VALUE;
        if(range!=null) {
            Matcher match=RANGE.matcher(range);
            if(!match.matches())throw new KadrRemoteFailure("range");
            try {
                start=Long.parseLong(match.group(1));
                if(!match.group(2).isEmpty())maxEnd=Long.parseLong(match.group(2));
                if(maxEnd<start)throw new KadrRemoteFailure("range");
            }catch(NumberFormatException ex){throw new KadrRemoteFailure("range");}
            clean.header("Range",range);
        }
        Response response=chain.proceed(clean.build());
        try {
            permitted.run(); // Consent/route could change during connect/headers.
            int code=response.code();
            if(code>=300&&code<400)throw new KadrRemoteFailure("redirect");
            // Media3 treats a Range beginning exactly at EOF as an empty successful read.
            if(code==416 && range!=null && ("bytes */"+start).equalsIgnoreCase(response.header("Content-Range")))return response;
            if(code>=400) {
                if(code==408||code==429||code>=500)throw new IOException("temporary_http");
                throw new KadrRemoteFailure("http_"+code);
            }
            if(!KadrRemoteUrls.validResponse(start,maxEnd,code,response.header("Content-Range")))throw new KadrRemoteFailure("range");
            String encoding=response.header("Content-Encoding");
            if(encoding!=null && !encoding.equalsIgnoreCase("identity"))throw new KadrRemoteFailure("encoding");
            origins.checkContentType(requested,response.headers("Content-Type"));
            return response;
        }catch(IOException failure){response.close();throw failure;}
    }

    static byte[] readBounded(InputStream src,int max,Check permitted)throws IOException {
        byte[] buffer=new byte[8192];
        ByteArrayOutputStream out=new ByteArrayOutputStream(Math.min(max,8192));
        while(true){
            permitted.run();
            int count=src.read(buffer,0,Math.min(buffer.length,max-out.size()+1));
            if(count<0)return out.toByteArray();
            if(out.size()+count>max)throw new KadrRemoteFailure("too_large");
            out.write(buffer,0,count);
        }
    }

    interface Decoder<T> { T parse(byte[] bytes)throws IOException; }
    static <T> T decoded(byte[] data,Decoder<T> parser)throws IOException {
        clearPlaylist(data);
        // Media3 parse errors can include the original line, a signed URI or a malformed number.
        try{return parser.parse(data);}
        catch(IOException | RuntimeException invalid){throw new KadrRemoteFailure("manifest");}
    }

    /** Reject protected playlists before any optional key/decryption/DRM path can be contacted. */
    static void clearPlaylist(byte[] data)throws IOException {
        String manifest=new String(data,StandardCharsets.UTF_8);
        for(String raw:manifest.split("[\\r\\n]+")){
            String line=raw.trim();
            if(line.startsWith("#EXT-X-SESSION-KEY:") || (line.startsWith("#EXT-X-KEY:") && !line.equals("#EXT-X-KEY:METHOD=NONE")))
                throw new KadrRemoteFailure("protected_media");
        }
    }
}
