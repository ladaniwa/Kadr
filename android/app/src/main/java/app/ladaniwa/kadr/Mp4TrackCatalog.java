package app.ladaniwa.kadr;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * An optional, short-lived lookup for already selected SAF documents. Media3 1.5.1's
 * MP4 BoxParser.parseTrak/parseAudioSampleEntry preserves tkhd.track_ID as Format.id;
 * the renderer group index, language and order are deliberately not fallback identities.
 * Walk only box headers/selected track metadata via positional reads; never read mdat,
 * decode samples, spool a pipe, trust a filename, or copy a movie-global title.
 */
final class Mp4TrackCatalog {
    interface Reader { void readFully(long position, byte[] destination) throws IOException; }
    static final Mp4TrackCatalog EMPTY = new Mp4TrackCatalog(Collections.emptyMap(),Collections.emptySet());
    private final Map<Integer,String> audio;
    private final Set<Integer> chapters;
    private Mp4TrackCatalog(Map<Integer,String> audio,Set<Integer> chapters) {
        this.audio=audio; this.chapters=chapters;
    }
    private static int id(String value,int occurrences) {
        if(occurrences!=1 || value==null || value.length()>10 || value.isEmpty() || value.charAt(0)=='0') return -1;
        int n=0;
        for(int i=0;i<value.length();i++) {
            int d=value.charAt(i)-'0';
            if(d<0 || d>9 || n>(Integer.MAX_VALUE-d)/10) return -1;
            n=n*10+d;
        }
        return n;
    }
    String audioTitle(String formatId,int occurrences) { return audio.get(id(formatId,occurrences)); }
    boolean isChapter(String formatId,int occurrences) { return chapters.contains(id(formatId,occurrences)); }
    static Mp4TrackCatalog read(long length,Reader input) {
        try { return new Parser(input).read(length); }
        catch(IOException | IllegalArgumentException ignored) { return EMPTY; }
    }

    private static final class Box {
        final String type; final long start,end;
        Box(String type,long start,long end){ this.type=type; this.start=start; this.end=end; }
        long size(){ return end-start; }
    }
    private static void check(boolean ok) throws IOException { if(!ok) throw new IOException(); }
    private static final class Parser {
        final Reader input;
        int boxBudget=512, byteBudget=64*1024;
        Parser(Reader input){ this.input=input; }
        byte[] get(long at,int n) throws IOException {
            check(n>=0 && n<=byteBudget);
            byteBudget-=n;
            byte[] b=new byte[n]; input.readFully(at,b); return b;
        }
        List<Box> boxes(long p,long end) throws IOException {
            ArrayList<Box> result=new ArrayList<>();
            while(p<end) {
                check(end-p>=8 && --boxBudget>=0);
                byte[] header=get(p,8);
                long n=Integer.toUnsignedLong(ByteBuffer.wrap(header).getInt());
                String type=new String(header,4,4,StandardCharsets.ISO_8859_1);
                int skip=8;
                if(n==1) {
                    check(end-p>=16); n=ByteBuffer.wrap(get(p+8,8)).getLong(); skip=16;
                } else if(n==0) n=end-p;
                check(n>=skip && n<=end-p);
                result.add(new Box(type,p+skip,p+n)); p+=n;
            }
            return result;
        }
        List<Box> boxes(Box b) throws IOException { return b==null?Collections.emptyList():boxes(b.start,b.end); }
        Box one(List<Box> all,String type) throws IOException {
            Box found=null;
            for(Box b:all) if(type.equals(b.type)) { check(found==null); found=b; }
            return found;
        }
        byte[] field(Box b,int at,int n) throws IOException {
            check(b!=null && at>=0 && n>=0 && b.size()-at>=n);
            return get(b.start+at,n);
        }
        Mp4TrackCatalog read(long size) throws IOException {
            if(size<8) return EMPTY;
            Box moov=one(boxes(0,size),"moov");
            if(moov==null) return EMPTY;
            HashSet<Integer> seen=new HashSet<>(), text=new HashSet<>(), refs=new HashSet<>();
            HashMap<Integer,String> titles=new HashMap<>();
            for(Box trak:boxes(moov)) if(trak.type.equals("trak")) {
                check(seen.size()<64);
                List<Box> fields=boxes(trak); Box tkhd=one(fields,"tkhd");
                int version=field(tkhd,0,1)[0];
                check(version==0 || version==1);
                int id=ByteBuffer.wrap(field(tkhd,version==1?20:12,4)).getInt();
                check(id>0 && seen.add(id));
                Box hdlr=one(boxes(one(fields,"mdia")),"hdlr");
                byte[] prefix=field(hdlr,0,24);
                String kind=new String(prefix,8,4,StandardCharsets.ISO_8859_1);
                if(kind.equals("soun")) {
                    String name=audioName(fields,hdlr,prefix);
                    if(name!=null) titles.put(id,name);
                } else if(kind.equals("text") || kind.equals("sbtl") || kind.equals("subt") || kind.equals("clcp")) {
                    text.add(id);
                }
                Box chap=one(boxes(one(fields,"tref")),"chap");
                if(chap!=null) {
                    check(chap.size()>0 && chap.size()<=64*4 && chap.size()%4==0);
                    ByteBuffer ids=ByteBuffer.wrap(field(chap,0,(int)chap.size()));
                    while(ids.hasRemaining()) { int chapter=ids.getInt(); if(chapter>0) refs.add(chapter); }
                }
            }
            refs.retainAll(text);
            return new Mp4TrackCatalog(titles,refs);
        }

        String audioName(List<Box> fields,Box handler,byte[] prefix) throws IOException {
            List<Box> udta=boxes(one(fields,"udta"));
            Set<String> named=new HashSet<>();
            for(Box tag:udta) {
                if(tag.type.equals("name")) add(named,label(tag,0,false));
                else if(tag.type.equals("titl") || tag.type.equals("tnam")) {
                    if(tag.size()>6 && ByteBuffer.wrap(field(tag,0,4)).getInt()==0) add(named,label(tag,6,true));
                } else if(tag.type.equals("©nam") && tag.size()>4 && tag.size()<=260) {
                    int n=Short.toUnsignedInt(ByteBuffer.wrap(field(tag,0,2)).getShort());
                    if(n==tag.size()-4) add(named,label(tag,4,false));
                }
            }
            for(Box meta:new Box[]{one(fields,"meta"),one(udta,"meta")}) if(meta!=null && meta.size()>=8) {
                long start=ByteBuffer.wrap(field(meta,0,4)).getInt()==0?meta.start+4:meta.start;
                Box list=one(boxes(start,meta.end),"ilst");
                Box name=one(boxes(list),"©nam");
                Box data=one(boxes(name),"data");
                if(data!=null && data.size()>8 && ByteBuffer.wrap(field(data,0,4)).getInt()==1)
                    add(named,label(data,8,false));
            }
            if(named.size()>1) return null; // competing track titles: use native metadata instead of guessing
            if(named.size()==1) return named.iterator().next();
            // Arbitrary extractor/backend labels such as "SoundHandler" are not studio names.
            if(prefix[0]!=0 || handler.size()<=24 || handler.size()>281) return null;
            String title=null;
            int component=ByteBuffer.wrap(prefix,4,4).getInt();
            if(component==0) title=label(handler,24,false);
            else if(component==0x6d686c72) { // QT media-handler Pascal string
                byte[] raw=field(handler,24,(int)handler.size()-24);
                int n=Byte.toUnsignedInt(raw[0]);
                if(n==0 || n>raw.length-1) return null;
                for(int i=n+1;i<raw.length;i++) if(raw[i]!=0) return null;
                title=string(Arrays.copyOfRange(raw,1,n+1),false);
            }
            if(title==null) return null;
            String generic=title.toLowerCase(Locale.ROOT).replaceAll("[\\s_-]+","").trim();
            if(generic.endsWith("handler") || generic.equals("audio") || generic.equals("sound") ||
                generic.equals("coremediaaudio") || generic.equals("audiohandler")) return null;
            return title;
        }
        void add(Set<String> titles,String value){ if(value!=null) titles.add(value); }
        String label(Box b,int prefix,boolean unicode) throws IOException {
            long n=b.size()-prefix;
            if(n<1 || n>256) return null;
            return string(field(b,prefix,(int)n),unicode);
        }
        String string(byte[] raw,boolean unicode) {
            Charset charset=StandardCharsets.UTF_8;
            boolean wide=unicode && raw.length>=2 && ((raw[0]==-2 && raw[1]==-1) || (raw[0]==-1 && raw[1]==-2));
            if(wide) charset=StandardCharsets.UTF_16;
            try {
                String s=charset.newDecoder().decode(ByteBuffer.wrap(raw)).toString();
                int e=s.length(); while(e>0 && s.charAt(e-1)==0) e--;
                s=s.substring(0,e).trim();
                return s.isEmpty() || s.indexOf(0)>=0 ? null : s;
            } catch(CharacterCodingException malformed){ return null; }
        }
    }
}
