package app.ladaniwa.kadr;

import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** One parser for the browser hand-off and every remote Media3 resource. Never resolves a name. */
final class KadrRemoteUrls {
    private KadrRemoteUrls() {}
    private static final Pattern LABEL=Pattern.compile("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?");
    private static final Pattern TLD=Pattern.compile("(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})");
    private static final Pattern CONTROL=Pattern.compile("%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)",Pattern.CASE_INSENSITIVE);
    private static final Pattern RANGE=Pattern.compile("bytes ([0-9]{1,19})-([0-9]{1,19})/([0-9]{1,19}|\\*)",Pattern.CASE_INSENSITIVE);
    private static final String[] LOCAL_SUFFIXES={".localhost",".local",".internal",".lan",".arpa",".home",".corp",".onion",".test",".invalid",".example",".localdomain"};

    static URI page(String raw) {
        if (raw==null || raw.length()>8192 || CONTROL.matcher(raw).find()) return null;
        for(int i=0;i<raw.length();i++) if(raw.charAt(i)<=0x20 || raw.charAt(i)>=0x7f || raw.charAt(i)=='\\') return null;
        final URI u;
        try { u=new URI(raw); } catch(URISyntaxException e){return null;}
        if(!"https".equalsIgnoreCase(u.getScheme()) || u.isOpaque() || u.getRawUserInfo()!=null || u.getRawFragment()!=null
                || u.getHost()==null || (u.getPort()!=-1 && u.getPort()!=443)) return null;
        String h=u.getHost().toLowerCase(Locale.ROOT);
        if(h.length()>253 || !u.getRawAuthority().equalsIgnoreCase(h+(u.getPort()==443?":443":"")))return null;
        String[] labels=h.split("\\.",-1);
        if(labels.length<2 || !TLD.matcher(labels[labels.length-1]).matches())return null;
        for(String label:labels) if(!LABEL.matcher(label).matches()) return null;
        for(String suffix:LOCAL_SUFFIXES) if(h.endsWith(suffix)) return null;
        if(h.equals("appassets.androidplatform.net")||h.endsWith(".appassets.androidplatform.net")) return null;
        return u;
    }

    static String origin(String raw) {
        URI uri=page(raw);
        return uri==null?null:"https://"+uri.getHost().toLowerCase(Locale.ROOT);
    }

    static URI resource(String page, String asset) {
        URI a=page(page), b=page(asset);
        return a!=null && b!=null && a.getHost().equalsIgnoreCase(b.getHost()) ? b : null;
    }

    static URI candidate(String page,String media) {
        return resource(page,media)==null ? null : mediaCandidate(media);
    }

    static final String HLS="application/vnd.apple.mpegurl", MP4="video/mp4";
    private static final Pattern CLEAN_PATH=Pattern.compile("/[a-z0-9_-]+(?:/[a-z0-9_-]+)*",Pattern.CASE_INSENSITIVE);
    private static final Pattern PRIVATE_SEGMENT=Pattern.compile(
        "(?:^|[/_-])(?:account|auth|oauth2?|login|password|session|private|signed|signature|secret|bearer|token|credentials?|key)(?:[/_-]|$)",
        Pattern.CASE_INSENSITIVE);

    /** A declaration selects a parser, never an origin or a network grant. */
    static final class Source {
        final URI uri;
        final String mime;
        final boolean extensionless;
        private Source(URI uri,String mime,boolean extensionless){
            this.uri=uri;this.mime=mime;this.extensionless=extensionless;
        }
    }

    static String canonicalMime(String raw) {
        if(raw==null || raw.length()>256)return null;
        for(int i=0;i<raw.length();i++)if(raw.charAt(i)<0x20 || raw.charAt(i)>=0x7f)return null;
        int semicolon=raw.indexOf(';');
        String value=(semicolon<0?raw:raw.substring(0,semicolon)).trim().toLowerCase(Locale.ROOT);
        if(HLS.equals(value) || "application/x-mpegurl".equals(value))return HLS;
        return MP4.equals(value)?MP4:null;
    }

    static Source source(String media,String hint) {
        URI u=page(media);
        if(u==null)return null;
        String path=u.getRawPath().toLowerCase(Locale.ROOT);
        String fromPath=path.endsWith(".mp4")?MP4:path.endsWith(".m3u8")?HLS:null;
        boolean declared=hint!=null && !hint.isEmpty();
        String type=declared?canonicalMime(hint):null;
        if(declared && type==null)return null;
        if(fromPath!=null)
            return !declared || fromPath.equals(type)?new Source(u,fromPath,false):null;
        // No inference from an address-box URL, navigation link, query or guessed suffix.
        // A new extensionless entry must be an unambiguous public media path selected by
        // the document and must subsequently match the HTTP response's actual media type.
        if(type==null || u.getRawQuery()!=null || path.length()>512 ||
                !CLEAN_PATH.matcher(path).matches() || PRIVATE_SEGMENT.matcher(path).find())return null;
        return new Source(u,type,true);
    }

    /** Eligibility only, NOT permission; a cross-origin direct source needs a separate user grant. */
    static URI mediaCandidate(String media) {return mediaCandidate(media,null);}
    static URI mediaCandidate(String media,String hint) {
        Source source=source(media,hint);
        return source==null?null:source.uri;
    }

    /** These exact checked answers are returned to the socket connector, avoiding a second resolve. */
    static boolean publicAnswers(List<InetAddress> answers) {
        if(answers==null || answers.isEmpty()) return false;
        for(InetAddress address:answers) {
            if(address==null || address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isSiteLocalAddress()
                    || address.isLinkLocalAddress() || address.isMulticastAddress())return false;
            byte[] b=address.getAddress();
            int a=b[0]&255,c=b[1]&255,d=b[2]&255;
            if(b.length==4) {
                if(!publicV4(b,0))return false;
            } else if(standardNat64(b)) {
                // DNS64 on IPv6-only mobile networks. Apply the very same IPv4 policy to the tail.
                if(!publicV4(b,12))return false;
            } else if(b.length==16) {
                // Global unicast only. Exclude 6to4, benchmarking, docs and all special-use 2001::/23.
                if((a&0xe0)!=0x20 || (a==0x20 && c==1 && (d<2 || (d==0x0d && (b[3]&255)==0xb8)))
                    || (a==0x20 && c==2) || (a==0x3f && c==0xff && (d&0xf0)==0)) return false;
            } else return false;
        }
        return true;
    }

    static boolean standardNat64(byte[] b) {
        if(b.length!=16 || b[0]!=0 || b[1]!=0x64 || (b[2]&255)!=0xff || (b[3]&255)!=0x9b)return false;
        for(int i=4;i<12;i++)if(b[i]!=0)return false;
        return true;
    }

    private static boolean publicV4(byte[] b,int off) {
        int a=b[off]&255,c=b[off+1]&255,d=b[off+2]&255;
        return !(a==0||a==10||a==127||a>=224||(a==100 && c>=64 && c<=127)
            ||(a==169 && c==254)||(a==172 && c>=16 && c<=31)
            ||(a==192 && ((c==0 && (d==0||d==2))||(c==88 && d==99)||c==168))
            ||(a==198 && (c==18||c==19||(c==51 && d==100)))||(a==203&&c==0&&d==113));
    }

    static boolean validResponse(long start,int code,String contentRange) {
        return validResponse(start,Long.MAX_VALUE,code,contentRange);
    }
    static boolean validResponse(long start,long maxEnd,int code,String contentRange) {
        if(start<0)return false;
        if(code==200)return start==0;
        if(code!=206||contentRange==null)return false;
        Matcher m=RANGE.matcher(contentRange);
        if(!m.matches())return false;
        try {
            long first=Long.parseLong(m.group(1)),last=Long.parseLong(m.group(2));
            return first==start && last>=first && last<=maxEnd && ("*".equals(m.group(3)) || Long.parseLong(m.group(3))>last);
        } catch(NumberFormatException ex) {return false;}
    }
}
